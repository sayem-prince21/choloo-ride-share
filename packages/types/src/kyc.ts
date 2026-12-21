import { z } from 'zod'
import type { VehicleType } from './user.js'
import { VEHICLE_TYPES } from './user.js'

/**
 * Driver verification (KYC). A driver may go online only when `approved`.
 *
 *   incomplete ──submit──▶ pending_review ──approve──▶ approved ──suspend──▶ suspended
 *                               │                                              │
 *                               └──reject (with reason)──▶ rejected ◀──────────┘ (reinstate → approved)
 *                                                            │
 *                                                            └──resubmit──▶ pending_review
 */
export const KYC_STATUSES = [
  'incomplete',
  'pending_review',
  'approved',
  'rejected',
  'suspended',
] as const
export type KycStatus = (typeof KYC_STATUSES)[number]

/** Documents a driver uploads. Vehicle papers belong to a vehicle, the rest to the driver. */
export const KYC_DOCUMENT_TYPES = [
  'nid_front',
  'nid_back',
  'driving_license',
  'vehicle_registration',
  'tax_token',
  'fitness_certificate',
  'selfie',
] as const
export type KycDocumentType = (typeof KYC_DOCUMENT_TYPES)[number]

export const KYC_DOCUMENT_STATUSES = ['submitted', 'accepted', 'rejected'] as const
export type KycDocumentStatus = (typeof KYC_DOCUMENT_STATUSES)[number]

/** Files the app may upload, and their size limit. */
export const KYC_CONTENT_TYPES = ['image/jpeg', 'image/png', 'application/pdf'] as const
export type KycContentType = (typeof KYC_CONTENT_TYPES)[number]
export const KYC_MAX_FILE_BYTES = 8 * 1024 * 1024

/** Documents every driver needs; fitness only for cars and CNGs (not motorbikes). */
export function requiredKycDocuments(vehicleType: VehicleType | null): KycDocumentType[] {
  const base: KycDocumentType[] = [
    'nid_front',
    'nid_back',
    'driving_license',
    'selfie',
    'vehicle_registration',
    'tax_token',
  ]
  return vehicleType && vehicleType !== 'bike' ? [...base, 'fitness_certificate'] : base
}

export const KycProfileSchema = z.object({
  name: z.string().trim().min(2).max(80),
  licenseNumber: z.string().trim().min(5).max(40),
})
export type KycProfileInput = z.infer<typeof KycProfileSchema>

export const KycVehicleSchema = z.object({
  type: z.enum(VEHICLE_TYPES),
  /** e.g. DHAKA METRO-HA-12-3456. Stored upper-case with single spaces. */
  plateNumber: z
    .string()
    .trim()
    .min(4)
    .max(40)
    .transform((value) => value.toUpperCase().replace(/\s+/g, ' ')),
  model: z.string().trim().min(2).max(60),
  color: z.string().trim().min(2).max(30),
  registrationNumber: z.string().trim().min(3).max(40).optional(),
})
export type KycVehicleInput = z.infer<typeof KycVehicleSchema>

export const KycUploadRequestSchema = z
  .object({
    type: z.enum(KYC_DOCUMENT_TYPES),
    contentType: z.enum(KYC_CONTENT_TYPES),
    sizeBytes: z.number().int().min(1).max(KYC_MAX_FILE_BYTES),
  })
  .refine((value) => value.type !== 'selfie' || value.contentType !== 'application/pdf', {
    message: 'The selfie must be a photo',
    path: ['contentType'],
  })
export type KycUploadRequest = z.infer<typeof KycUploadRequestSchema>

/** Where and how to upload one file. The URL works once, for a few minutes. */
export interface KycUploadTicket {
  uploadUrl: string
  /** Send these headers with the PUT exactly as given. */
  headers: Record<string, string>
  storageKey: string
  expiresInSeconds: number
}

export const KycDocumentConfirmSchema = z.object({
  type: z.enum(KYC_DOCUMENT_TYPES),
  storageKey: z.string().min(10).max(300),
})
export type KycDocumentConfirmInput = z.infer<typeof KycDocumentConfirmSchema>

export interface KycDocumentSummary {
  id: string
  type: KycDocumentType
  status: KycDocumentStatus
  rejectionReason: string | null
  uploadedAt: string
  /** Admin views only: a short-lived link to the file. */
  viewUrl?: string
  contentType: string
}

export interface KycVehicle {
  id: string
  type: VehicleType
  plateNumber: string
  model: string | null
  color: string | null
  registrationNumber: string | null
}

/** GET /drivers/me/kyc, and the admin detail view. */
export interface KycOverview {
  driverId: string
  name: string | null
  phone: string
  status: KycStatus
  /** Why it was rejected or suspended. */
  statusReason: string | null
  licenseNumber: string | null
  vehicle: KycVehicle | null
  /** The newest upload of each type. */
  documents: KycDocumentSummary[]
  /** Required types not uploaded yet (or whose newest upload was rejected). */
  missing: KycDocumentType[]
  canSubmit: boolean
  submittedAt: string | null
  reviewedAt: string | null
}

export const KycDecisionSchema = z.discriminatedUnion('decision', [
  z.object({ decision: z.literal('approve') }),
  z.object({
    decision: z.literal('reject'),
    reason: z.string().trim().min(5).max(500),
    /** Documents the driver must upload again. */
    documents: z.array(z.enum(KYC_DOCUMENT_TYPES)).max(KYC_DOCUMENT_TYPES.length).default([]),
  }),
  z.object({ decision: z.literal('suspend'), reason: z.string().trim().min(5).max(500) }),
  z.object({ decision: z.literal('reinstate') }),
])
export type KycDecisionInput = z.infer<typeof KycDecisionSchema>
export type KycDecision = KycDecisionInput['decision']

export const ListDriversQuerySchema = z.object({
  kycStatus: z.enum(KYC_STATUSES).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
})
export type ListDriversQuery = z.infer<typeof ListDriversQuerySchema>

export interface DriverListItem {
  driverId: string
  name: string | null
  phone: string
  status: KycStatus
  vehicleType: VehicleType | null
  plateNumber: string | null
  updatedAt: string
}
