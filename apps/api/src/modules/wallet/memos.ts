import type { WalletEntry } from '@choloo/types'

/** Ledger memos for rider credit. The app shows its own text per `kind`. */
export const CREDIT_MEMOS = {
  ride: 'Used for a ride',
  welcome: 'Welcome reward: invited by a friend',
  friend: 'Reward: a friend you invited took their first ride',
  goodwill: 'Goodwill: ',
} as const

export function memoKind(memo: string): WalletEntry['kind'] {
  if (memo === CREDIT_MEMOS.ride) return 'ride'
  if (memo === CREDIT_MEMOS.welcome) return 'referral_welcome'
  if (memo === CREDIT_MEMOS.friend) return 'referral_friend'
  if (memo.startsWith(CREDIT_MEMOS.goodwill)) return 'goodwill'
  return 'other'
}
