import { Injectable, Logger } from '@nestjs/common'
import type { SmsSender } from './sms-sender.js'

/**
 * Development-only sender: writes the SMS to the log instead of sending it.
 * NotificationsModule refuses to use it in production.
 */
@Injectable()
export class ConsoleSmsSender implements SmsSender {
  private readonly logger = new Logger('SMS')

  async send(phone: string, message: string): Promise<void> {
    this.logger.log(`to ${phone}: ${message}`)
  }
}
