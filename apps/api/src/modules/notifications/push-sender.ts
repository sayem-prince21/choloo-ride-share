export interface PushMessage {
  token: string
  title: string
  body: string
  /** Delivered to the app with the notification, e.g. { tripId }. */
  data?: Record<string, string>
}

/** The port every push provider implements (Expo today; FCM/APNs directly later). */
export interface PushSender {
  send(messages: PushMessage[]): Promise<void>
}

export const PUSH_SENDER = Symbol('PUSH_SENDER')
