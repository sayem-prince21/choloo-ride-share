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
