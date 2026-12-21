export interface PushMessage {
  token: string
  title: string
  body: string
  /** Delivered to the app with the notification, e.g. { tripId }. */
  data?: Record<string, string>
}

/** Expo's answer for one message: accepted (with an id to check later) or refused. */
export type PushTicket = { status: 'ok'; id: string } | { status: 'error'; error?: string }

/**
 * The port every push provider implements (Expo today; FCM/APNs directly later).
 * Throws `RetryablePushError` when trying again later may work (provider down, rate limit).
 */
export interface PushSender {
  /** At most 100 messages; returns one ticket per message, in order. */
  send(messages: PushMessage[]): Promise<PushTicket[]>
  /** Delivery results for earlier tickets: id → error code, for the ones that failed. */
  failedReceipts(ticketIds: string[]): Promise<Map<string, string>>
}

export class RetryablePushError extends Error {}

export const PUSH_SENDER = Symbol('PUSH_SENDER')
/** Expo accepts at most this many messages per request. */
export const PUSH_BATCH_SIZE = 100
