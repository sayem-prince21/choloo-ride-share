/**
 * What the rest of the app uses to send an SMS. Code depends on this port, never on a
 * gateway. Throws SmsUnavailableError when no gateway could take the message.
 */
export interface SmsSender {
  send(phone: string, message: string): Promise<void>
}

/** Injection token. Inject with `@Inject(SMS_SENDER) private readonly sms: SmsSender`. */
export const SMS_SENDER = Symbol('SMS_SENDER')

/**
 * One SMS gateway (a Bangladeshi provider, or the console in development). Throws when the
 * gateway is down or refuses the message, so the next gateway can take over.
 */
export interface SmsGateway {
  readonly name: string
  send(phone: string, message: string): Promise<void>
}

export class SmsUnavailableError extends Error {}
