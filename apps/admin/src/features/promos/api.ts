import type { CreatePromoInput, GrantCreditInput, Promo } from '@choloo/types'
import { http } from '../../shared/api/http'

export const listPromos = (): Promise<Promo[]> => http('/admin/promos')

export function createPromo(input: CreatePromoInput): Promise<Promo> {
  return http('/admin/promos', { method: 'POST', body: JSON.stringify(input) })
}

export function deactivatePromo(id: string): Promise<void> {
  return http(`/admin/promos/${id}/deactivate`, { method: 'POST' })
}

/** `key` is made once per form submit, so a double click can't give credit twice. */
export function grantCredit(
  input: GrantCreditInput,
  key: string,
): Promise<{ balancePoisha: number }> {
  return http('/admin/credit', {
    method: 'POST',
    body: JSON.stringify(input),
    headers: { 'Idempotency-Key': key },
  })
}
