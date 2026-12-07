import { Injectable, Logger } from '@nestjs/common'
import type { PushMessage, PushSender } from './push-sender.js'

const EXPO_PUSH_URL = 'https://exp.host/--/api/v2/push/send'
/** Expo accepts at most 100 messages per request. */
const BATCH_SIZE = 100

/** Sends through Expo's push service. A failed push is logged, never thrown. */
@Injectable()
export class ExpoPushSender implements PushSender {
  private readonly logger = new Logger('Push')

  async send(messages: PushMessage[]): Promise<void> {
    for (let start = 0; start < messages.length; start += BATCH_SIZE) {
      const batch = messages.slice(start, start + BATCH_SIZE).map((message) => ({
        to: message.token,
        title: message.title,
        body: message.body,
        data: message.data,
        sound: 'default',
        priority: 'high',
        channelId: 'trips',
      }))
      try {
        const response = await fetch(EXPO_PUSH_URL, {
          method: 'POST',
          headers: { 'content-type': 'application/json', accept: 'application/json' },
          body: JSON.stringify(batch),
          signal: AbortSignal.timeout(10_000),
        })
        if (!response.ok) this.logger.warn(`Expo push answered ${response.status}`)
      } catch (error) {
        this.logger.warn(`Expo push failed: ${error instanceof Error ? error.message : error}`)
      }
    }
  }
}
