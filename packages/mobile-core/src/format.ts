import { POISHA_PER_TAKA } from '@choloo/types'
import type { Poisha } from '@choloo/types'
import type { Language } from './i18n'

/** ৳ amount in the app's language: Bangla digits in bn ("৳১২০"), Latin in en ("৳120"). */
export function formatTaka(amount: Poisha, language: Language): string {
  const locale = language === 'bn' ? 'bn-BD' : 'en-BD'
  const number = new Intl.NumberFormat(locale, { maximumFractionDigits: 0 }).format(
    amount / POISHA_PER_TAKA,
  )
  return `৳${number}`
}

/** A whole number in the app's language: "১২" in bn, "12" in en. */
export function formatNumber(value: number, language: Language): string {
  return new Intl.NumberFormat(language === 'bn' ? 'bn-BD' : 'en-BD', {
    maximumFractionDigits: 1,
  }).format(value)
}
