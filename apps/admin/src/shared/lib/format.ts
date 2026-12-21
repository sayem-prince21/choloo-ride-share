import { POISHA_PER_TAKA } from '@choloo/types'
import type { Poisha } from '@choloo/types'

const taka = new Intl.NumberFormat('en-BD', {
  style: 'currency',
  currency: 'BDT',
  maximumFractionDigits: 0,
})

export function formatTaka(amount: Poisha): string {
  return taka.format(amount / POISHA_PER_TAKA)
}

export function formatKm(meters: number): string {
  return `${(meters / 1000).toFixed(1)} km`
}

const dateTime = new Intl.DateTimeFormat('en-GB', {
  dateStyle: 'medium',
  timeStyle: 'short',
  timeZone: 'Asia/Dhaka',
})

export function formatDateTime(iso: string): string {
  return dateTime.format(new Date(iso))
}

/** Taka typed by a person ("120", "120.5") → whole poisha, without floating point. Null if not a number. */
export function parseTaka(text: string): number | null {
  const match = /^(\d+)(?:\.(\d{1,2}))?$/.exec(text.trim())
  return match ? Number(match[1]) * 100 + Number((match[2] ?? '').padEnd(2, '0')) : null
}
