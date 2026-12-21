/**
 * Money helpers. Everything is integer poisha; providers speak decimal taka strings.
 * No floating point anywhere: "113.5" is parsed digit by digit, not with parseFloat.
 */

/** 11350 → "113.50" */
export function poishaToTakaString(poisha: number): string {
  if (!Number.isSafeInteger(poisha) || poisha < 0) throw new RangeError(`Bad amount: ${poisha}`)
  return `${Math.floor(poisha / 100)}.${String(poisha % 100).padStart(2, '0')}`
}

/** "113.5" / "113.50" / "113" → 11350. Null when it isn't a plain positive amount. */
export function takaStringToPoisha(value: unknown): number | null {
  if (typeof value !== 'string' && typeof value !== 'number') return null
  const text = String(value).trim()
  const match = /^(\d{1,9})(?:\.(\d{1,2}))?$/.exec(text)
  if (!match) return null
  const [, whole = '0', fraction = ''] = match
  return Number(whole) * 100 + Number(fraction.padEnd(2, '0'))
}

/** Platform commission on a fare, rounded half up, in whole poisha. */
export function commissionOf(farePoisha: number, commissionBps: number): number {
  if (commissionBps < 0 || commissionBps > 10_000) throw new RangeError('Commission out of range')
  return Math.floor((farePoisha * commissionBps + 5_000) / 10_000)
}
