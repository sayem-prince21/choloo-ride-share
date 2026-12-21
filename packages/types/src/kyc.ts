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
