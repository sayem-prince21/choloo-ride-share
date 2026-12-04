import { selectCandidates } from './select-candidates.js'

describe('selectCandidates', () => {
  const nearby = [
    { driverId: 'far', distanceMeters: 2500 },
    { driverId: 'near', distanceMeters: 300 },
    { driverId: 'middle', distanceMeters: 900 },
  ]

  it('orders drivers from closest to farthest', () => {
    const result = selectCandidates(nearby, { excludedDriverIds: new Set(), maxCandidates: 5 })
    expect(result.map((c) => c.driverId)).toEqual(['near', 'middle', 'far'])
  })

  it('skips drivers who already saw the trip', () => {
    const result = selectCandidates(nearby, {
      excludedDriverIds: new Set(['near']),
      maxCandidates: 5,
    })
    expect(result.map((c) => c.driverId)).toEqual(['middle', 'far'])
  })

  it('returns at most maxCandidates drivers', () => {
    const result = selectCandidates(nearby, { excludedDriverIds: new Set(), maxCandidates: 1 })
    expect(result).toHaveLength(1)
  })
})
