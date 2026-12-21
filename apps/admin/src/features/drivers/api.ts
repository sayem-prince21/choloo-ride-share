import type { DriverListItem, KycDecisionInput, KycOverview, KycStatus } from '@choloo/types'
import { http } from '../../shared/api/http'

export const driversApi = {
  list: (kycStatus?: KycStatus) =>
    http<DriverListItem[]>(`/admin/drivers${kycStatus ? `?kycStatus=${kycStatus}` : ''}`),
  detail: (id: string) => http<KycOverview>(`/admin/drivers/${id}`),
  decide: (id: string, input: KycDecisionInput) =>
    http<KycOverview>(`/admin/drivers/${id}/decision`, {
      method: 'POST',
      body: JSON.stringify(input),
    }),
}

export const KYC_STATUS_LABELS: Record<KycStatus, string> = {
  incomplete: 'Incomplete',
  pending_review: 'Waiting for review',
  approved: 'Approved',
  rejected: 'Rejected',
  suspended: 'Suspended',
}

export const KYC_STATUS_STYLES: Record<KycStatus, string> = {
  incomplete: 'bg-slate-100 text-slate-700',
  pending_review: 'bg-amber-50 text-amber-800',
  approved: 'bg-emerald-50 text-emerald-800',
  rejected: 'bg-red-50 text-red-700',
  suspended: 'bg-red-100 text-red-800',
}

export const DOCUMENT_LABELS: Record<string, string> = {
  nid_front: 'NID (front)',
  nid_back: 'NID (back)',
  driving_license: 'Driving licence',
  selfie: 'Selfie',
  vehicle_registration: 'Vehicle registration',
  tax_token: 'Tax token',
  fitness_certificate: 'Fitness certificate',
}
