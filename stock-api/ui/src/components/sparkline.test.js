import { describe, it, expect } from 'vitest'
import { sparkPath } from './sparkline'

describe('sparkPath', () => {
  it('maps min to bottom and max to top (with padding)', () => {
    const s = sparkPath([10, 20, 30], 100, 56)
    expect(s.y(30)).toBe(2)
    expect(s.y(10)).toBe(54)
    expect(s.line.startsWith('M0,54')).toBe(true)
    expect(s.line.endsWith('100,2')).toBe(true)
    expect(s.area.endsWith('L100,56 L0,56 Z')).toBe(true)
  })
  it('flat series draws a centred line without NaN', () => {
    const s = sparkPath([5, 5, 5], 100, 56)
    expect(s.y(5)).toBe(28)
    expect(s.line).not.toMatch(/NaN/)
  })
})
