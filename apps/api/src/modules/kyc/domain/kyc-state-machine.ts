import type { KycDecision, KycStatus } from '@choloo/types'

/** Which admin decision is allowed from which status (see packages/types/src/kyc.ts). */
const DECISIONS: Record<KycDecision, { from: readonly KycStatus[]; to: KycStatus }> = {
  approve: { from: ['pending_review'], to: 'approved' },
  reject: { from: ['pending_review'], to: 'rejected' },
  suspend: { from: ['approved'], to: 'suspended' },
  reinstate: { from: ['suspended'], to: 'approved' },
}

export class InvalidKycTransitionError extends Error {}

/** The status after an admin decision, or an error when the decision doesn't apply now. */
export function decide(current: KycStatus, decision: KycDecision): KycStatus {
  const rule = DECISIONS[decision]
  if (!rule.from.includes(current)) {
    throw new InvalidKycTransitionError(`Cannot ${decision} a driver whose status is ${current}`)
  }
  return rule.to
}

/** A driver can send their papers for review only while preparing or after a rejection. */
export function canEditOrSubmit(status: KycStatus): boolean {
  return status === 'incomplete' || status === 'rejected'
}
