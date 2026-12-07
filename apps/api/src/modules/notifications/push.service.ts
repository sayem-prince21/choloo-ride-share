import { Inject, Injectable } from '@nestjs/common'
import type { Language, RegisterDeviceInput } from '@choloo/types'
import { eq, inArray } from 'drizzle-orm'
import { DATABASE } from '../../infrastructure/database/database.module.js'
import type { Database } from '../../infrastructure/database/database.module.js'
import { deviceTokens } from '../../infrastructure/database/schema.js'
import { PUSH_SENDER } from './push-sender.js'
import type { PushSender } from './push-sender.js'
import type { Text } from './trip-messages.js'

@Injectable()
export class PushService {
  constructor(
    @Inject(DATABASE) private readonly db: Database,
    @Inject(PUSH_SENDER) private readonly sender: PushSender,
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
      if (messages.length > 0) await this.sender.send(messages)
    } catch {
      // A failed push must never fail the trip action that caused it.
    }
  }
}
