import { describe, expect, it } from 'vitest'
import { displayName, sosSms } from './safety-texts.js'
import { expiredSharePage, sharedTripPage } from './share-page.js'

const view = {
  status: 'in_progress' as const,
  sharedBy: 'Nusrat',
  pickup: '<img src=x onerror=alert(1)>',
  dropoff: 'Gulshan "1"',
  driverName: 'Karim',
  vehicle: 'Black Yamaha',
  plate: 'DHAKA-1',
  driverPosition: { lat: 23.75, lng: 90.38 },
  updatedAt: new Date('2026-12-21T12:00:00Z'),
}

describe('share page', () => {
  it('escapes everything users typed', () => {
    const html = sharedTripPage(view)
    expect(html).not.toContain('<img')
    expect(html).toContain('&#60;img')
    expect(html).toContain('Gulshan &#34;1&#34;')
  })

  it('refreshes and offers 999 only while the ride is on', () => {
    expect(sharedTripPage(view)).toContain('http-equiv="refresh"')
    expect(sharedTripPage(view)).toContain('tel:999')
    const done = sharedTripPage({ ...view, status: 'completed' })
    expect(done).not.toContain('http-equiv="refresh"')
    expect(done).not.toContain('tel:999')
  })

  it('never uses JavaScript', () => {
    expect(sharedTripPage(view)).not.toContain('<script')
    expect(expiredSharePage()).not.toContain('<script')
  })
})

describe('safety SMS', () => {
  it('falls back to a masked number when there is no name', () => {
    expect(displayName(null, '01711111234')).toBe('01•••••••234')
    expect(displayName('  ', '01711111234')).toBe('01•••••••234')
    expect(displayName('Nusrat', '01711111234')).toBe('Nusrat')
  })

  it('SOS text has the link and 999', () => {
    const text = sosSms('Nusrat', 'https://x/share/abc')
    expect(text).toContain('https://x/share/abc')
    expect(text).toContain('৯৯৯')
  })
})
