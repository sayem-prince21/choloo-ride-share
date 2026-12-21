import type { OnModuleInit } from '@nestjs/common'
import {
  ConflictException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common'
import {
  REALTIME_EVENTS,
  TICKET_CATEGORIES_FOR,
  TICKET_TRIP_WINDOW_DAYS,
  adminCan,
} from '@choloo/types'
import type {
  AdminTicket,
  CreateTicketInput,
  ListTicketsQuery,
  Ticket,
  TicketCategory,
  TicketMessage,
  TicketPriority,
  TicketStatus,
} from '@choloo/types'
import { and, asc, desc, eq, inArray, isNull, sql } from 'drizzle-orm'
import { RateLimiter } from '../../common/rate-limit/rate-limiter.js'
import { DATABASE, READ_DATABASE } from '../../infrastructure/database/database.module.js'
import type { Database } from '../../infrastructure/database/database.module.js'
import {
  supportTickets,
  ticketMessages,
  trips,
  users,
} from '../../infrastructure/database/schema.js'
import { OutboxService } from '../../infrastructure/outbox/outbox.service.js'
import type { AuthUser } from '../auth/auth.types.js'
import { PushService } from '../notifications/push.service.js'
import { RealtimeService } from '../realtime/realtime.service.js'
import { lostItemText, ticketReplyText, ticketResolvedText } from './ticket-texts.js'

const LOST_ITEM_REPORTED = 'ticket.lost_item_reported'
const CREATE_LIMIT = { name: 'ticket-create', limit: 10, windowSeconds: 86_400 }
const REPLY_LIMIT = { name: 'ticket-reply', limit: 30, windowSeconds: 3600 }
const PRIORITY: Partial<Record<TicketCategory, TicketPriority>> = {
  safety: 'urgent',
  lost_item: 'high',
}

type TicketRow = typeof supportTickets.$inferSelect
type TripRow = typeof trips.$inferSelect
type MessageRow = typeof ticketMessages.$inferSelect

const code = (row: TicketRow) => `CH-${row.number}`

/** Help requests: riders and drivers open them, support answers them. */
@Injectable()
export class TicketsService implements OnModuleInit {
  private readonly logger = new Logger(TicketsService.name)

  constructor(
    @Inject(DATABASE) private readonly db: Database,
    /** Support's queue list may be a few seconds old; a ticket opened shows its live state. */
    @Inject(READ_DATABASE) private readonly reader: Database,
    private readonly outbox: OutboxService,
    private readonly push: PushService,
    private readonly realtime: RealtimeService,
    private readonly limiter: RateLimiter,
  ) {}

  onModuleInit(): void {
    this.outbox.register<{ ticketId: string }>(LOST_ITEM_REPORTED, ({ payload }) =>
      this.tellDriverAboutLostItem(payload.ticketId),
    )
  }

  // --- The rider's or driver's side

  async create(user: AuthUser, input: CreateTicketInput): Promise<Ticket> {
    const side = user.role === 'driver' ? 'driver' : 'rider'
    if (!(TICKET_CATEGORIES_FOR[side] as readonly string[]).includes(input.category)) {
      throw new UnprocessableEntityException('This kind of report is not available here')
    }
    let trip: TripRow | null = null
    if (input.tripId) {
      trip = await this.ownTrip(input.tripId, user)
      const ageDays = (Date.now() - trip.requestedAt.getTime()) / 86_400_000
      if (ageDays > TICKET_TRIP_WINDOW_DAYS) {
        throw new UnprocessableEntityException(
          `Trips older than ${TICKET_TRIP_WINDOW_DAYS} days can't be reported here`,
        )
      }
    }
    if (input.category === 'lost_item' && trip?.status !== 'completed') {
      throw new ConflictException('Lost items can be reported for finished rides')
    }
    await this.limiter.hit(CREATE_LIMIT, user.id)

    const { row, isNew } = await this.db.transaction(async (tx) => {
      const [created] = await tx
        .insert(supportTickets)
        .values({
          openedBy: user.id,
          tripId: input.tripId ?? null,
          category: input.category,
          priority: PRIORITY[input.category] ?? 'normal',
          description: input.description,
          itemDescription: input.category === 'lost_item' ? (input.itemDescription ?? null) : null,
        })
        .onConflictDoNothing()
        .returning()
      if (created) {
        if (input.category === 'lost_item') {
          await this.outbox.add(tx, LOST_ITEM_REPORTED, created.id, { ticketId: created.id })
        }
        return { row: created, isNew: true }
      }
      // Already an open lost-item report for this ride: add this as a message to it.
      const [existing] = await tx
        .select()
        .from(supportTickets)
        .where(
          and(
            eq(supportTickets.tripId, input.tripId!),
            eq(supportTickets.openedBy, user.id),
            eq(supportTickets.category, 'lost_item'),
            sql`${supportTickets.status} NOT IN ('resolved', 'closed')`,
          ),
        )
      await tx.insert(ticketMessages).values({
        ticketId: existing!.id,
        author: 'user',
        authorId: user.id,
        body: input.description,
      })
      await tx
        .update(supportTickets)
        .set({ updatedAt: new Date() })
        .where(eq(supportTickets.id, existing!.id))
      return { row: existing!, isNew: false }
    })
    if (isNew) {
      this.outbox.nudge()
      if (row.priority === 'urgent')
        this.logger.warn(
          `Urgent ticket ${code(row)} (${row.category}) from ${user.role} ${user.id}`,
        )
    }
    return this.ownView(row.id, user)
  }

  async listMine(user: AuthUser): Promise<Ticket[]> {
    const rows = await this.db
      .select()
      .from(supportTickets)
      .where(eq(supportTickets.openedBy, user.id))
      .orderBy(desc(supportTickets.updatedAt))
      .limit(50)
    const tripsById = await this.tripsFor(rows)
    return rows.map((row) => toTicket(row, tripsById.get(row.tripId ?? ''), []))
  }

  async getMine(id: string, user: AuthUser): Promise<Ticket> {
    return this.ownView(id, user)
  }

  /** The user writes back. A resolved ticket opens again; a closed one stays closed. */
  async reply(id: string, user: AuthUser, body: string): Promise<Ticket> {
    const ticket = await this.ownRow(id, user)
    if (ticket.status === 'closed')
      throw new ConflictException('This ticket is closed. Please open a new one.')
    await this.limiter.hit(REPLY_LIMIT, user.id)
    const reopen = ticket.status === 'resolved' || ticket.status === 'waiting_on_user'
    await this.db.transaction(async (tx) => {
      await tx
        .insert(ticketMessages)
        .values({ ticketId: id, author: 'user', authorId: user.id, body })
      if (ticket.status === 'resolved') {
        await tx
          .insert(ticketMessages)
          .values({ ticketId: id, author: 'system', body: 'Reopened by the user' })
      }
      await tx
        .update(supportTickets)
        .set({ updatedAt: new Date(), ...(reopen && { status: 'open', resolvedAt: null }) })
        .where(eq(supportTickets.id, id))
    })
    return this.ownView(id, user)
  }

  // --- Support's side

  async adminList(query: ListTicketsQuery, admin: AuthUser): Promise<AdminTicket[]> {
    const where = and(
      query.status ? eq(supportTickets.status, query.status) : undefined,
      query.category ? eq(supportTickets.category, query.category) : undefined,
      query.assigned === 'me' ? eq(supportTickets.assignedTo, admin.id) : undefined,
      query.assigned === 'unassigned' ? isNull(supportTickets.assignedTo) : undefined,
    )
    const rows = await this.reader
      .select()
      .from(supportTickets)
      .where(where)
      // Unfinished first; then urgent, then high; within a priority the longest-waiting first.
      .orderBy(
        sql`CASE WHEN ${supportTickets.status} IN ('resolved', 'closed') THEN 1 ELSE 0 END`,
        sql`CASE ${supportTickets.priority} WHEN 'urgent' THEN 0 WHEN 'high' THEN 1 ELSE 2 END`,
        asc(supportTickets.createdAt),
      )
      .limit(query.limit)
    return this.adminViews(rows, false)
  }

  async adminGet(id: string): Promise<AdminTicket> {
    const [view] = await this.adminViews([await this.row(id)], true)
    return view!
  }

  async adminReply(
    id: string,
    admin: AuthUser,
    body: string,
    internal: boolean,
  ): Promise<AdminTicket> {
    const ticket = await this.row(id)
    if (ticket.status === 'closed') throw new ConflictException('This ticket is closed')
    const now = new Date()
    await this.db.transaction(async (tx) => {
      await tx
        .insert(ticketMessages)
        .values({ ticketId: id, author: 'support', authorId: admin.id, body, internal })
      await tx
        .update(supportTickets)
        .set({
          updatedAt: now,
          ...(!internal && {
            firstResponseAt: ticket.firstResponseAt ?? now,
            // An answer to the user means the next move is theirs.
            ...(['open', 'in_progress'].includes(ticket.status) && {
              status: 'waiting_on_user' as const,
            }),
          }),
          ...(!ticket.assignedTo && { assignedTo: admin.id }),
        })
        .where(eq(supportTickets.id, id))
    })
    if (!internal)
      await this.tellUser(ticket, (language) => ticketReplyText(code(ticket), body, language))
    return this.adminGet(id)
  }

  async setStatus(id: string, admin: AuthUser, status: TicketStatus): Promise<AdminTicket> {
    const ticket = await this.row(id)
    if (ticket.status === 'closed') throw new ConflictException('A closed ticket stays closed')
    if (ticket.status === status) return this.adminGet(id)
    await this.db.transaction(async (tx) => {
      await tx
        .update(supportTickets)
        .set({
          status,
          updatedAt: new Date(),
          resolvedAt: status === 'resolved' ? new Date() : ticket.resolvedAt,
        })
        .where(eq(supportTickets.id, id))
      await tx.insert(ticketMessages).values({
        ticketId: id,
        author: 'system',
        authorId: admin.id,
        body: `Status: ${status.replaceAll('_', ' ')}`,
      })
    })
    if (status === 'resolved')
      await this.tellUser(ticket, (language) => ticketResolvedText(code(ticket), language))
    else this.realtime.toUser(ticket.openedBy, REALTIME_EVENTS.ticketUpdated, { ticketId: id })
    return this.adminGet(id)
  }

  async assign(
    id: string,
    admin: AuthUser,
    adminId: string | null | undefined,
  ): Promise<AdminTicket> {
    const ticket = await this.row(id)
    const target = adminId === undefined ? admin.id : adminId
    let targetName: string | null = null
    if (target) {
      const [person] = await this.db
        .select({
          role: users.role,
          adminRole: users.adminRole,
          name: users.name,
          phone: users.phone,
        })
        .from(users)
        .where(eq(users.id, target))
      if (!person || person.role !== 'admin' || !adminCan(person.adminRole, 'tickets.handle')) {
        throw new UnprocessableEntityException('Tickets can be given only to support team members')
      }
      targetName = person.name ?? person.phone
    }
    await this.db.transaction(async (tx) => {
      await tx
        .update(supportTickets)
        .set({
          assignedTo: target,
          updatedAt: new Date(),
          ...(target && ticket.status === 'open' && { status: 'in_progress' as const }),
        })
        .where(eq(supportTickets.id, id))
      await tx.insert(ticketMessages).values({
        ticketId: id,
        author: 'system',
        authorId: admin.id,
        body: target ? `Assigned to ${targetName}` : 'Unassigned',
        internal: true,
      })
    })
    return this.adminGet(id)
  }

  // --- Helpers

  private async tellDriverAboutLostItem(ticketId: string): Promise<void> {
    const [row] = await this.db
      .select({ ticket: supportTickets, driverId: trips.driverId })
      .from(supportTickets)
      .innerJoin(trips, eq(trips.id, supportTickets.tripId))
      .where(eq(supportTickets.id, ticketId))
    if (!row?.driverId || !row.ticket.itemDescription) return
    const item = row.ticket.itemDescription
    await this.push.notifyUsers(
      [row.driverId],
      (language) => lostItemText(item, code(row.ticket), language),
      {
        kind: 'lost_item',
        ticket: code(row.ticket),
      },
    )
  }

  private async tellUser(
    ticket: TicketRow,
    text: Parameters<PushService['notifyUsers']>[1],
  ): Promise<void> {
    this.realtime.toUser(ticket.openedBy, REALTIME_EVENTS.ticketUpdated, { ticketId: ticket.id })
    await this.push.notifyUsers([ticket.openedBy], text, { kind: 'ticket', ticketId: ticket.id })
  }

  private async ownTrip(tripId: string, user: AuthUser): Promise<TripRow> {
    const [trip] = await this.db.select().from(trips).where(eq(trips.id, tripId))
    const mine = trip && (trip.riderId === user.id || trip.driverId === user.id)
    if (!trip || !mine) throw new NotFoundException('Trip not found')
    return trip
  }

  private async row(id: string): Promise<TicketRow> {
    const [row] = await this.db.select().from(supportTickets).where(eq(supportTickets.id, id))
    if (!row) throw new NotFoundException('Ticket not found')
    return row
  }

  private async ownRow(id: string, user: AuthUser): Promise<TicketRow> {
    const row = await this.row(id)
    if (row.openedBy !== user.id) throw new NotFoundException('Ticket not found')
    return row
  }

  private async ownView(id: string, user: AuthUser): Promise<Ticket> {
    const row = await this.ownRow(id, user)
    const messages = await this.messagesOf([row.id], false)
    const tripsById = await this.tripsFor([row])
    return toTicket(row, tripsById.get(row.tripId ?? ''), messages.get(row.id) ?? [])
  }

  private async tripsFor(rows: TicketRow[]): Promise<Map<string, TripRow>> {
    const ids = [...new Set(rows.flatMap((row) => (row.tripId ? [row.tripId] : [])))]
    if (ids.length === 0) return new Map()
    const found = await this.db.select().from(trips).where(inArray(trips.id, ids))
    return new Map(found.map((trip) => [trip.id, trip]))
  }

  private async messagesOf(
    ticketIds: string[],
    includeInternal: boolean,
  ): Promise<Map<string, TicketMessage[]>> {
    const rows = await this.db
      .select({ message: ticketMessages, authorName: users.name })
      .from(ticketMessages)
      .leftJoin(users, eq(users.id, ticketMessages.authorId))
      .where(
        and(
          inArray(ticketMessages.ticketId, ticketIds),
          includeInternal ? undefined : eq(ticketMessages.internal, false),
        ),
      )
      .orderBy(asc(ticketMessages.createdAt))
    const byTicket = new Map<string, TicketMessage[]>()
    for (const { message, authorName } of rows) {
      const list = byTicket.get(message.ticketId) ?? []
      list.push(toMessage(message, authorName, includeInternal))
      byTicket.set(message.ticketId, list)
    }
    return byTicket
  }

  private async adminViews(rows: TicketRow[], withMessages: boolean): Promise<AdminTicket[]> {
    if (rows.length === 0) return []
    const tripsById = await this.tripsFor(rows)
    const people = new Set<string>()
    for (const row of rows) {
      people.add(row.openedBy)
      if (row.assignedTo) people.add(row.assignedTo)
      const trip = row.tripId ? tripsById.get(row.tripId) : undefined
      if (trip) {
        people.add(trip.riderId)
        if (trip.driverId) people.add(trip.driverId)
      }
    }
    const found = await this.db
      .select({ id: users.id, name: users.name, phone: users.phone, role: users.role })
      .from(users)
      .where(inArray(users.id, [...people]))
    const byId = new Map(found.map((person) => [person.id, person]))
    const messages = withMessages
      ? await this.messagesOf(
          rows.map((row) => row.id),
          true,
        )
      : new Map()

    return rows.map((row) => {
      const trip = row.tripId ? tripsById.get(row.tripId) : undefined
      const opener = byId.get(row.openedBy)!
      const openerSide = opener.role === 'driver' ? 'driver' : 'rider'
      const otherId = trip ? (openerSide === 'rider' ? trip.driverId : trip.riderId) : null
      const other = otherId ? byId.get(otherId) : undefined
      const assignee = row.assignedTo ? byId.get(row.assignedTo) : undefined
      return {
        ...toTicket(row, trip, messages.get(row.id) ?? []),
        priority: row.priority,
        openedBy: { id: opener.id, role: openerSide, name: opener.name, phone: opener.phone },
        otherParty: other
          ? {
              role: openerSide === 'rider' ? 'driver' : 'rider',
              name: other.name,
              phone: other.phone,
            }
          : null,
        assignedTo: assignee ? { id: assignee.id, name: assignee.name ?? assignee.phone } : null,
        firstResponseAt: row.firstResponseAt?.toISOString() ?? null,
      }
    })
  }
}

function toTicket(row: TicketRow, trip: TripRow | undefined, messages: TicketMessage[]): Ticket {
  return {
    id: row.id,
    code: code(row),
    category: row.category,
    status: row.status,
    description: row.description,
    itemDescription: row.itemDescription,
    trip: trip
      ? {
          id: trip.id,
          pickup: trip.pickupAddress,
          dropoff: trip.dropoffAddress,
          requestedAt: trip.requestedAt.toISOString(),
        }
      : null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    messages,
  }
}

function toMessage(row: MessageRow, authorName: string | null, forSupport: boolean): TicketMessage {
  return {
    id: row.id,
    author: row.author,
    // The user sees "Choloo support", not which agent: names stay inside the team.
    authorName: row.author === 'support' && !forSupport ? null : authorName,
    body: row.body,
    internal: row.internal,
    createdAt: row.createdAt.toISOString(),
  }
}
