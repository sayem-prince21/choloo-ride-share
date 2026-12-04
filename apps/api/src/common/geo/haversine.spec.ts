import { haversineMeters } from './haversine.js'

describe('haversineMeters', () => {
  it('is zero for the same point', () => {
    const point = { lat: 23.8103, lng: 90.4125 }
    expect(haversineMeters(point, point)).toBe(0)
  })

  it('measures one degree of latitude as about 111 km', () => {
    const meters = haversineMeters({ lat: 23, lng: 90 }, { lat: 24, lng: 90 })
    expect(meters).toBeGreaterThan(110_000)
    expect(meters).toBeLessThan(112_000)
  })
})
