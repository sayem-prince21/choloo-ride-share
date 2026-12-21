import { describe, expect, it } from 'vitest'
import { levelOf } from './heatmap.service.js'

describe('heatmap level', () => {
  it('compares riders with free drivers', () => {
    expect(levelOf(2, 5)).toBe(1)
    expect(levelOf(3, 2)).toBe(2)
    expect(levelOf(6, 2)).toBe(3)
    expect(levelOf(3, 0)).toBe(3)
  })
})
