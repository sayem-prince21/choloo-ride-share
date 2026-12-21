import { z } from 'zod'
import { BdPhoneSchema } from './user.js'
import { PlaceSchema } from './location.js'
import type { FareBreakdown } from './trip.js'
import { VehicleTypeSchema } from './user.js'
import type { VehicleType } from './user.js'

/** Promo codes are upper-case letters and digits, e.g. "EID50". */
export const PromoCodeSchema = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-Z0-9]{4,20}$/, 'Promo codes are 4–20 letters or digits')

export const PROMO_PROBLEMS = [
  'not_found',
  'not_started',
  'expired',
  'vehicle',
  'min_fare',
  'first_ride_only',
  'used_up',
  'already_used',
] as const
export type PromoProblem = (typeof PROMO_PROBLEMS)[number]

/** POST /trips/quote: the fare before booking, with a promo code if the rider has one. */
export const QuoteTripSchema = z.object({
  pickup: PlaceSchema,
  stops: z.array(PlaceSchema).max(3).default([]),
  dropoff: PlaceSchema,
  vehicleType: VehicleTypeSchema,
  promoCode: PromoCodeSchema.optional(),
})
export type QuoteTripInput = z.infer<typeof QuoteTripSchema>

export interface TripQuote {
  fare: FareBreakdown
  /** Set when a promo code was sent. */
  promo: { code: string; discountPoisha: number } | { code: string; problem: PromoProblem } | null
  /** Rider credit that can pay for part of the ride (applied when the ride ends). */
  creditBalancePoisha: number
}

export const PROMO_DISCOUNT_TYPES = ['percent', 'flat'] as const

/** Body of POST /admin/promos. */
export const CreatePromoSchema = z
  .object({
    code: PromoCodeSchema,
    description: z.string().trim().min(3).max(200),
    discountType: z.enum(PROMO_DISCOUNT_TYPES),
    /** Percent promos: basis points (2000 = 20%). */
    percentBps: z.number().int().min(100).max(10_000).optional(),
    /** Flat promos: poisha off. Percent promos: the most a ride can get off. */
    amountPoisha: z.number().int().min(100).max(100_000),
    minFarePoisha: z.number().int().min(0).max(1_000_000).default(0),
    /** Empty = every vehicle type. */
    vehicleTypes: z.array(VehicleTypeSchema).max(3).default([]),
    startsAt: z.iso.datetime(),
    endsAt: z.iso.datetime(),
    /** Null = no total limit. */
    maxRedemptions: z.number().int().min(1).max(1_000_000).nullable().default(null),
    perRiderLimit: z.number().int().min(1).max(100).default(1),
    firstRideOnly: z.boolean().default(false),
  })
  .refine((input) => input.discountType === 'flat' || input.percentBps !== undefined, {
    message: 'Percent promos need a percentage',
    path: ['percentBps'],
  })
  .refine((input) => Date.parse(input.endsAt) > Date.parse(input.startsAt), {
    message: 'The end must be after the start',
    path: ['endsAt'],
  })
export type CreatePromoInput = z.infer<typeof CreatePromoSchema>

export interface Promo {
  id: string
  code: string
  description: string
  discountType: (typeof PROMO_DISCOUNT_TYPES)[number]
  percentBps: number | null
  amountPoisha: number
  minFarePoisha: number
  vehicleTypes: VehicleType[]
  startsAt: string
  endsAt: string
  maxRedemptions: number | null
  perRiderLimit: number
  firstRideOnly: boolean
  active: boolean
  /** Rides that used it (finished) and rides holding it now (booked, not finished). */
  redeemed: number
  reserved: number
  /** What the platform has paid for it so far. */
  costPoisha: number
  createdAt: string
}

/** Body of POST /me/referral: the friend's code, entered by a new rider. */
export const ApplyReferralSchema = z.object({
  code: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z0-9]{6,10}$/, 'Check the code'),
})
export type ApplyReferralInput = z.infer<typeof ApplyReferralSchema>

export interface WalletEntry {
  id: number
  /** Positive = credit added, negative = credit used. */
  amountPoisha: number
  kind: 'ride' | 'referral_welcome' | 'referral_friend' | 'goodwill' | 'other'
  memo: string
  tripId: string | null
  createdAt: string
}

export interface Wallet {
  balancePoisha: number
  entries: WalletEntry[]
  referral: {
    /** This rider's code to share. */
    code: string
    /** What both get when a friend finishes their first ride. */
    rewardPoisha: number
    /** Can this rider still enter a friend's code? (new riders, before their first ride) */
    canApplyCode: boolean
    friendsRewarded: number
  }
}

/** Body of POST /admin/credit: goodwill credit, e.g. after a bad ride. */
export const GrantCreditSchema = z.object({
  phone: BdPhoneSchema,
  amountPoisha: z.number().int().min(100).max(200_000),
  reason: z.string().trim().min(3).max(300),
})
export type GrantCreditInput = z.infer<typeof GrantCreditSchema>
