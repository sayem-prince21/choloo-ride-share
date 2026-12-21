import { z } from 'zod'
import { BdPhoneSchema } from './user.js'

/** At most this many trusted contacts per person. */
export const MAX_TRUSTED_CONTACTS = 5

/** Bangladesh's national emergency number (police, fire, ambulance). */
export const EMERGENCY_NUMBER = '999'

export const AddTrustedContactSchema = z.object({
  name: z.string().trim().min(1, 'Write a name').max(60),
  phone: BdPhoneSchema,
})
export type AddTrustedContactInput = z.infer<typeof AddTrustedContactSchema>

export interface TrustedContact {
  id: string
  name: string
  phone: string
  createdAt: string
}

/** Body of POST /trips/:id/share. */
export const ShareTripSchema = z.object({
  /** Also text the link to the user's trusted contacts. */
  notifyContacts: z.boolean().default(false),
})
export type ShareTripInput = z.infer<typeof ShareTripSchema>

export interface TripShareLink {
  url: string
  expiresAt: string
  /** How many trusted contacts were texted the link. */
  contactsNotified: number
}

/** Body of POST /trips/:id/sos. Location is optional: GPS may be off or slow indoors. */
export const RaiseSosSchema = z.object({
  lat: z.number().min(-90).max(90).optional(),
  lng: z.number().min(-180).max(180).optional(),
})
export type RaiseSosInput = z.infer<typeof RaiseSosSchema>

export const SOS_STATUSES = ['open', 'acknowledged', 'resolved'] as const
export type SosStatus = (typeof SOS_STATUSES)[number]

/** What the person who pressed SOS gets back. */
export interface SosReceipt {
  id: string
  status: SosStatus
  createdAt: string
  contactsNotified: number
}

/** One alert in the admin safety queue. */
export interface SosAlert {
  id: string
  status: SosStatus
  createdAt: string
  location: { lat: number; lng: number } | null
  raisedBy: { id: string; role: 'rider' | 'driver'; name: string | null; phone: string }
  /** The other person in the trip, so support can call them too. */
  otherParty: { role: 'rider' | 'driver'; name: string | null; phone: string } | null
  trip: { id: string; status: string; pickup: string; dropoff: string; vehiclePlate: string | null }
  acknowledgedAt: string | null
  acknowledgedBy: string | null
  resolvedAt: string | null
  resolvedBy: string | null
  resolutionNote: string | null
  /** The driver's latest position while they are online (support's queue refreshes every few seconds). */
  driverPosition: { lat: number; lng: number } | null
}

export const ListSosQuerySchema = z.object({
  status: z.enum(SOS_STATUSES).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
})
export type ListSosQuery = z.infer<typeof ListSosQuerySchema>

export const ResolveSosSchema = z.object({
  note: z.string().trim().min(3, 'Write what happened').max(1000),
})
export type ResolveSosInput = z.infer<typeof ResolveSosSchema>
