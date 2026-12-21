import { z } from 'zod'

export const TICKET_CATEGORIES = [
  'lost_item',
  'driver_behaviour',
  'rider_behaviour',
  'fare_issue',
  'payment_issue',
  'safety',
  'app_problem',
  'other',
] as const
export type TicketCategory = (typeof TICKET_CATEGORIES)[number]

/** Categories each side may pick. A rider reports a driver, a driver reports a rider. */
export const TICKET_CATEGORIES_FOR = {
  rider: [
    'lost_item',
    'driver_behaviour',
    'fare_issue',
    'payment_issue',
    'safety',
    'app_problem',
    'other',
  ],
  driver: ['rider_behaviour', 'fare_issue', 'payment_issue', 'safety', 'app_problem', 'other'],
} as const satisfies Record<'rider' | 'driver', readonly TicketCategory[]>

/** These need a trip; the rest may be about the account in general. */
export const TRIP_TICKET_CATEGORIES: readonly TicketCategory[] = [
  'lost_item',
  'driver_behaviour',
  'rider_behaviour',
  'fare_issue',
  'payment_issue',
  'safety',
]

export const TICKET_STATUSES = [
  'open',
  'in_progress',
  'waiting_on_user',
  'resolved',
  'closed',
] as const
export type TicketStatus = (typeof TICKET_STATUSES)[number]

export const TICKET_PRIORITIES = ['normal', 'high', 'urgent'] as const
export type TicketPriority = (typeof TICKET_PRIORITIES)[number]

/** A trip can be reported on for this long after it was requested. */
export const TICKET_TRIP_WINDOW_DAYS = 30
export const TICKET_TEXT_MAX = 2000

export const CreateTicketSchema = z
  .object({
    tripId: z.uuid().optional(),
    category: z.enum(TICKET_CATEGORIES),
    description: z
      .string()
      .trim()
      .min(10, 'Tell us a little more (at least 10 characters)')
      .max(TICKET_TEXT_MAX),
    /** Lost items only: what it is ("black wallet", "blue umbrella"). */
    itemDescription: z.string().trim().min(2).max(200).optional(),
  })
  .refine((input) => !TRIP_TICKET_CATEGORIES.includes(input.category) || input.tripId, {
    message: 'Choose the trip this is about',
    path: ['tripId'],
  })
  .refine((input) => input.category !== 'lost_item' || input.itemDescription, {
    message: 'Say what you lost',
    path: ['itemDescription'],
  })
export type CreateTicketInput = z.infer<typeof CreateTicketSchema>

export const TicketReplySchema = z.object({
  body: z.string().trim().min(1, 'Write a message').max(TICKET_TEXT_MAX),
})
export type TicketReplyInput = z.infer<typeof TicketReplySchema>

/** Support's reply; `internal` notes are never shown to the user. */
export const AdminTicketReplySchema = TicketReplySchema.extend({
  internal: z.boolean().default(false),
})
export type AdminTicketReplyInput = z.infer<typeof AdminTicketReplySchema>

export const SetTicketStatusSchema = z.object({ status: z.enum(TICKET_STATUSES) })
export type SetTicketStatusInput = z.infer<typeof SetTicketStatusSchema>

/** `adminId: null` unassigns. Leaving it out assigns the ticket to whoever calls. */
export const AssignTicketSchema = z.object({ adminId: z.uuid().nullable().optional() })
export type AssignTicketInput = z.infer<typeof AssignTicketSchema>

export const ListTicketsQuerySchema = z.object({
  status: z.enum(TICKET_STATUSES).optional(),
  category: z.enum(TICKET_CATEGORIES).optional(),
  assigned: z.enum(['me', 'unassigned']).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
})
export type ListTicketsQuery = z.infer<typeof ListTicketsQuerySchema>

export interface TicketMessage {
  id: string
  /** `system` lines record changes ("Status: resolved"). */
  author: 'user' | 'support' | 'system'
  authorName: string | null
  body: string
  /** Support-only note. Never sent to the app. */
  internal: boolean
  createdAt: string
}

/** A ticket as its owner sees it. */
export interface Ticket {
  id: string
  /** Short code to read out on the phone, e.g. "CH-1042". */
  code: string
  category: TicketCategory
  status: TicketStatus
  description: string
  itemDescription: string | null
  trip: { id: string; pickup: string; dropoff: string; requestedAt: string } | null
  createdAt: string
  updatedAt: string
  messages: TicketMessage[]
}

/** A ticket in support's queue, with who's who. */
export interface AdminTicket extends Ticket {
  priority: TicketPriority
  openedBy: { id: string; role: 'rider' | 'driver'; name: string | null; phone: string }
  /** The other person in the trip, if any. */
  otherParty: { role: 'rider' | 'driver'; name: string | null; phone: string } | null
  assignedTo: { id: string; name: string | null } | null
  firstResponseAt: string | null
}
