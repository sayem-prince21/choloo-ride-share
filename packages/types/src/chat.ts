import { z } from 'zod'

/** Longest chat message. Enough for "I'm at the gate behind the mosque", short enough for SMS-like use. */
export const CHAT_MESSAGE_MAX = 500

/** Trip states in which rider and driver may message each other. */
export const CHAT_OPEN_STATUSES = ['accepted', 'driver_arrived', 'in_progress'] as const

/** Body of POST /trips/:id/messages. */
export const SendMessageSchema = z.object({
  body: z
    .string()
    .trim()
    .min(1, 'Write a message')
    .max(CHAT_MESSAGE_MAX, `At most ${CHAT_MESSAGE_MAX} characters`),
})
export type SendMessageInput = z.infer<typeof SendMessageSchema>

/** One chat message, as the API and the `trip:message` socket event send it. */
export interface TripMessage {
  id: string
  tripId: string
  senderId: string
  senderRole: 'rider' | 'driver'
  body: string
  createdAt: string
  /** When the other person opened the chat after this arrived; null until then. */
  readAt: string | null
}

/** Payload of the `trip:messages-read` socket event, sent to the person who wrote them. */
export interface MessagesRead {
  tripId: string
  readAt: string
}
