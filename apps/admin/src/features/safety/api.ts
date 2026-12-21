import type { SosAlert, SosStatus } from '@choloo/types'
import { http } from '../../shared/api/http'

export function listSos(status?: SosStatus): Promise<SosAlert[]> {
  return http(`/admin/sos${status ? `?status=${status}` : ''}`)
}

export function acknowledgeSos(id: string): Promise<void> {
  return http(`/admin/sos/${id}/acknowledge`, { method: 'POST' })
}

export function resolveSos(id: string, note: string): Promise<void> {
  return http(`/admin/sos/${id}/resolve`, { method: 'POST', body: JSON.stringify({ note }) })
}
