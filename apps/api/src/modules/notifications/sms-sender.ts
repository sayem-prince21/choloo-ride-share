/**
 * The port every SMS provider implements. Code that sends SMS depends on this
 * interface, never on a provider, so swapping gateways touches one file.
 */
export interface SmsSender {
  send(phone: string, message: string): Promise<void>
}

/** Injection token. Inject with `@Inject(SMS_SENDER) private readonly sms: SmsSender`. */
export const SMS_SENDER = Symbol('SMS_SENDER')
