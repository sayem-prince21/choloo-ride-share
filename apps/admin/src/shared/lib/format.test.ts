import { describe, expect, it } from 'vitest'
import { formatKm, formatTaka } from './format'

describe('formatTaka', () => {
  it('turns poisha into whole taka', () => {
    expect(formatTaka(12_000)).toContain('120')
    expect(formatTaka(12_000)).toMatch(/BDT|৳/)
  })
})

describe('formatKm', () => {
  it('shows one decimal place', () => {
    expect(formatKm(5432)).toBe('5.4 km')
  })
})
