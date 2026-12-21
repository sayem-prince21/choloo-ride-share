import { Inject, Injectable, Logger } from '@nestjs/common'
import type { Queue } from 'bullmq'
import type { Language, RegisterDeviceInput } from '@choloo/types'
import { eq, inArray } from 'drizzle-orm'
import { DATABASE } from '../../infrastructure/database/database.module.js'
import type { Database } from '../../infrastructure/database/database.module.js'
import { deviceTokens } from '../../infrastructure/database/schema.js'
import { PUSH_JOB_OPTIONS, PUSH_QUEUE } from './push-queue.js'
import { PUSH_BATCH_SIZE } from './push-sender.js'
import type { Text } from './trip-messages.js'

/**
 * Pushes go into a Redis queue; the push worker sends them to Expo with retries. The
 * request that caused a push never waits for Expo, and an Expo outage loses nothing.
 */
@Injectable()
export class PushService {
  private readonly logger = new Logger('Push')

  constructor(
    @Inject(DATABASE) private readonly db: Database,
    @Inject(PUSH_QUEUE) private readonly queue: Queue,
  ) {}

  /** A token belongs to one phone; if another user signs in there, it moves to them. */
  async registerDevice(userId: string, input: RegisterDeviceInput): Promise<void> {
    await this.db
      .insert(deviceTokens)
      .values({ userId, ...input })
      .onConflictDoUpdate({
        target: deviceTokens.token,
        set: { userId, platform: input.platform, language: input.language, updatedAt: new Date() },
      })
  }

  async unregisterDevice(userId: string, token: string): Promise<void> {
    const [row] = await this.db
      .select({ userId: deviceTokens.userId })
      .from(deviceTokens)
      .where(eq(deviceTokens.token, token))
      .limit(1)
    if (row?.userId === userId)
      await this.db.delete(deviceTokens).where(eq(deviceTokens.token, token))
  }

  /** Pushes to every phone of the given users, in each phone's language. Never throws. */
  async notifyUsers(
    userIds: readonly string[],
    text: (language: Language) => Text | null,
    data: Record<string, string> = {},
  ): Promise<void> {
    if (userIds.length === 0) return
    try {
      const devices = await this.db
        .select()
        .from(deviceTokens)
        .where(inArray(deviceTokens.userId, [...userIds]))
      const messages = devices.flatMap((device) => {
        const content = text(device.language as Language)
        return content ? [{ token: device.token, ...content, data }] : []
      })
      for (let start = 0; start < messages.length; start += PUSH_BATCH_SIZE) {
        await this.queue.add(
          'send',
          { messages: messages.slice(start, start + PUSH_BATCH_SIZE) },
          PUSH_JOB_OPTIONS,
        )
      }
    } catch (error) {
      // A failed push must never fail the trip action that caused it.
      this.logger.warn(`Could not queue a push: ${error instanceof Error ? error.message : error}`)
    }
  }
}
