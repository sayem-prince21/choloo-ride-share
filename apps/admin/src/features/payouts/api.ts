import type { AdminPayoutRow, DriverBalanceRow, PayoutRequest, PayoutStatus } from '@choloo/types'
import { http } from '../../shared/api/http'

export const listPayouts = (status: PayoutStatus): Promise<AdminPayoutRow[]> =>
  http(`/admin/payout-requests?status=${status}`)

export const listBalances = (): Promise<DriverBalanceRow[]> => http('/admin/driver-balances')

export function markPaid(id: string, reference: string): Promise<PayoutRequest> {
  return http(`/admin/payout-requests/${id}/paid`, {
    method: 'POST',
    body: JSON.stringify({ reference }),
  })
}

export function rejectPayout(id: string, note: string): Promise<PayoutRequest> {
  return http(`/admin/payout-requests/${id}/reject`, {
    method: 'POST',
    body: JSON.stringify({ note }),
  })
}

export function recordDeposit(
  driverId: string,
  amountPoisha: number,
  reference: string,
  key: string,
): Promise<{ balancePoisha: number }> {
  return http(`/admin/drivers/${driverId}/deposits`, {
    method: 'POST',
    body: JSON.stringify({ amountPoisha, reference }),
    headers: { 'Idempotency-Key': key },
  })
}
