import type { OnModuleInit } from '@nestjs/common'
import { ConflictException, Inject, Injectable, NotFoundException } from '@nestjs/common'
import { CHAT_OPEN_STATUSES, REALTIME_EVENTS } from '@choloo/types'
import type { MessagesRead, TripMessage } from '@choloo/types'
import { and, asc, eq, isNull, ne } from 'drizzle-orm'
import { DATABASE } from '../../infrastructure/database/database.module.js'
import type { Database } from '../../infrastructure/database/database.module.js'
import { tripMessages, trips } from '../../infrastructure/database/schema.js'
import { OutboxService } from '../../infrastructure/outbox/outbox.service.js'
import { RateLimiter } from '../../common/rate-limit/rate-limiter.js'
import { AuditService } from '../audit/audit.service.js'
import type { AuthUser } from '../auth/auth.types.js'
import { PushService } from '../notifications/push.service.js'
import { RealtimeService } from '../realtime/realtime.service.js'
import { newMessageText } from './chat-texts.js'

const MESSAGE_SENT = 'trip.message_sent'
/** Enough for quick back-and-forth at pickup; stops a phone (or a script) flooding the other side. */
const SEND_LIMIT = { name: 'chat-send', limit: 20, windowSeconds: 60 }
/** A trip's whole chat is small; this only guards against abuse. */
const MAX_MESSAGES_RETURNED = 300

type MessageRow = typeof tripMessages.$inferSelect

interface Participants {
  riderId: string
  driverId: string | null
  status: (typeof trips.$inferSelect)['status']
}

/**
 * Rider ↔ driver chat during a trip. Only the trip's rider and its assigned driver can
 * read or write it; writing is open from the moment a driver accepts until the ride ends.
 * Messages go out through the outbox, so a crash between saving and sending loses nothing.
 */
@Injectable()
export class ChatService implements OnModuleInit {
  constructor(
    @Inject(DATABASE) private readonly db: Database,
    private readonly outbox: OutboxService,
    private readonly realtime: RealtimeService,
    private readonly push: PushService,
    private readonly audit: AuditService,
    private readonly limiter: RateLimiter,
  ) {}

  onModuleInit(): void {
    this.outbox.register<{ messageId: string }>(MESSAGE_SENT, ({ payload }) =>
      this.deliver(payload.messageId),
    )
  }

  async list(tripId: string, user: AuthUser): Promise<TripMessage[]> {
    const trip = await this.participantTrip(tripId, user)
    return this.messagesOf(tripId, trip)
  }

  async send(tripId: string, user: AuthUser, body: string): Promise<TripMessage> {
    const trip = await this.participantTrip(tripId, user)
    if (!(CHAT_OPEN_STATUSES as readonly string[]).includes(trip.status)) {
      throw new ConflictException('Chat is open only while a driver is assigned and the ride is on')
    }
    await this.limiter.hit(SEND_LIMIT, user.id)

    const row = await this.db.transaction(async (tx) => {
      const [message] = await tx
        .insert(tripMessages)
        .values({ tripId, senderId: user.id, body })
        .returning()
      await this.outbox.add(tx, MESSAGE_SENT, tripId, { messageId: message!.id })
      return message!
    })
    this.outbox.nudge()
    return toMessage(row, trip)
  }

  /** The user opened the chat: everything the other person sent so far is now read. */
  async markRead(tripId: string, user: AuthUser): Promise<void> {
    const trip = await this.participantTrip(tripId, user)
    const readAt = new Date()
    const updated = await this.db
      .update(tripMessages)
      .set({ readAt })
      .where(
        and(
          eq(tripMessages.tripId, tripId),
          ne(tripMessages.senderId, user.id),
          isNull(tripMessages.readAt),
        ),
      )
      .returning({ id: tripMessages.id })
    const other = user.id === trip.riderId ? trip.driverId : trip.riderId
    if (updated.length > 0 && other) {
      const event: MessagesRead = { tripId, readAt: readAt.toISOString() }
      this.realtime.toUser(other, REALTIME_EVENTS.messagesRead, event)
    }
  }

  /** Support reads a trip's chat (complaint, lost item). Recorded in the audit log. */
  async adminList(tripId: string, admin: AuthUser): Promise<TripMessage[]> {
    const trip = await this.findTrip(tripId)
    await this.audit.record({
      actorId: admin.id,
      action: 'trip.messages_viewed',
      targetType: 'trip',
      targetId: tripId,
    })
    return this.messagesOf(tripId, trip)
  }

  private async deliver(messageId: string): Promise<void> {
    const [row] = await this.db.select().from(tripMessages).where(eq(tripMessages.id, messageId))
    if (!row) return
    const trip = await this.findTrip(row.tripId)
    const message = toMessage(row, trip)
    const recipient = message.senderRole === 'rider' ? trip.driverId : trip.riderId
    // The sender's own other phones (if any) stay in sync too.
    this.realtime.toUsers(
      [row.senderId, recipient].filter((id): id is string => id !== null),
      REALTIME_EVENTS.tripMessage,
      message,
    )
    if (recipient) {
      await this.push.notifyUsers(
        [recipient],
        (language) => newMessageText(message.senderRole, row.body, language),
        { tripId: row.tripId, kind: 'chat' },
      )
    }
  }

  private async messagesOf(tripId: string, trip: Participants): Promise<TripMessage[]> {
    const rows = await this.db
      .select()
      .from(tripMessages)
      .where(eq(tripMessages.tripId, tripId))
      .orderBy(asc(tripMessages.createdAt))
      .limit(MAX_MESSAGES_RETURNED)
    return rows.map((row) => toMessage(row, trip))
  }

  /** The trip, if `user` is its rider or its assigned driver; 404 otherwise (no hint it exists). */
  private async participantTrip(tripId: string, user: AuthUser): Promise<Participants> {
    const trip = await this.findTrip(tripId)
    const isRider = user.role === 'rider' && trip.riderId === user.id
    const isDriver = user.role === 'driver' && trip.driverId === user.id
    if (!isRider && !isDriver) throw new NotFoundException('Trip not found')
    return trip
  }

  private async findTrip(tripId: string): Promise<Participants> {
    const [trip] = await this.db
      .select({ riderId: trips.riderId, driverId: trips.driverId, status: trips.status })
      .from(trips)
      .where(eq(trips.id, tripId))
    if (!trip) throw new NotFoundException('Trip not found')
    return trip
  }
}

function toMessage(row: MessageRow, trip: Participants): TripMessage {
  return {
    id: row.id,
    tripId: row.tripId,
    senderId: row.senderId,
    senderRole: row.senderId === trip.riderId ? 'rider' : 'driver',
    body: row.body,
    createdAt: row.createdAt.toISOString(),
    readAt: row.readAt?.toISOString() ?? null,
  }
}
