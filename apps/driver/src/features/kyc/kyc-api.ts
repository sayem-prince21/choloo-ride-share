import type {
  KycContentType,
  KycDocumentType,
  KycOverview,
  KycProfileInput,
  KycUploadTicket,
  KycVehicleInput,
} from '@choloo/types'
import { http } from '../../shared/api'

const json = (body: unknown) => ({ body: JSON.stringify(body) })

export const kycApi = {
  apply: () => http<void>('/drivers/me/apply', { method: 'POST' }),
  overview: () => http<KycOverview>('/drivers/me/kyc'),
  saveProfile: (input: KycProfileInput) =>
    http<KycOverview>('/drivers/me/kyc/profile', { method: 'PUT', ...json(input) }),
  saveVehicle: (input: KycVehicleInput) =>
    http<KycOverview>('/drivers/me/kyc/vehicle', { method: 'PUT', ...json(input) }),
  submit: () => http<KycOverview>('/drivers/me/kyc/submit', { method: 'POST' }),

  /**
   * Uploads one photo straight to private storage with a signed URL, then tells the
   * API it's there. The file never passes through our server.
   */
  async uploadDocument(
    type: KycDocumentType,
    file: { uri: string; mimeType: KycContentType },
  ): Promise<KycOverview> {
    const blob = await (await fetch(file.uri)).blob()
    const ticket = await http<KycUploadTicket>('/drivers/me/kyc/upload-url', {
      method: 'POST',
      ...json({ type, contentType: file.mimeType, sizeBytes: blob.size }),
    })
    const put = await fetch(ticket.uploadUrl, {
      method: 'PUT',
      headers: ticket.headers,
      body: blob,
    })
    if (!put.ok) throw new Error(`Upload failed (${put.status})`)
    return http<KycOverview>('/drivers/me/kyc/documents', {
      method: 'POST',
      ...json({ type, storageKey: ticket.storageKey }),
    })
  },
}

export const KYC_KEY = ['kyc'] as const
