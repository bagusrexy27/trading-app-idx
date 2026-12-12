import { describe, expect, test } from 'vitest'
import { tickSize, roundTick, positionSize, averagePrice, plPct, positionPnL, portfolioTotals } from './money'
import { formatId, parseId } from './components/MoneyInput'

describe('positionSize', () => {
  test('lots round down so risk stays within budget', () => {
    // Rp10jt × 2% = Rp200rb; per share = 50 stop + 1,5 buy fee + 2,375 sell fee = 53,875
    // → 200000 / 5387,5 = 37,1 → 37 lot
    const p = positionSize({ modal: 10_000_000, riskPct: 2, entry: 1000, atr: 50, atrMult: 1 })
    expect(p).toMatchObject({ riskRp: 200_000, sl: 950, lots: 37, shares: 3700 })
    expect(p.actualRisk).toBeCloseTo(199_337.5)
    expect(p.targets.map(t => t.price)).toEqual([1050, 1100, 1150])

    const p2 = positionSize({ modal: 10_000_000, riskPct: 2, entry: 1000, atr: 30, atrMult: 2 })
    expect(p2.lots).toBe(31) // 200000 / (63,85×100) = 31,3
    expect(p2.actualRisk).toBeLessThanOrEqual(p2.riskRp)
  })
  test('no ATR → no position', () => {
    expect(positionSize({ modal: 1e7, riskPct: 2, entry: 1000, atr: 0, atrMult: 1 }).lots).toBe(0)
  })
})

test('averagePrice weights by lot and skips empty rows', () => {
  const r = averagePrice([{ lot: 10, price: 1000 }, { lot: 30, price: 800 }, { lot: 0, price: 500 }, { lot: 5, price: 0 }])
  expect(r).toEqual({ totLot: 40, totModal: 3_400_000, avg: 850 })
  expect(averagePrice([]).avg).toBe(0)
})

test('plPct', () => {
  expect(plPct(800, 1000)).toBe(25)
  expect(plPct(0, 1000)).toBeNull()
})

test('positionPnL flags the −7% stop and totals add up', () => {
  const a = positionPnL({ qty: 1000, buyPrice: 615.02 }, 571) // −7.16%
  expect(a.lots).toBe(10)
  expect(a.pnl).toBeCloseTo(-44_020)
  expect(a.stopHit).toBe(true)
  const b = positionPnL({ qty: 500, buyPrice: 1000 }, 1100)
  expect(b.stopHit).toBe(false)
  const t = portfolioTotals([a, b])
  expect(t.invest).toBeCloseTo(1_115_020)
  expect(t.pnl).toBeCloseTo(-44_020 + 50_000)
  expect(portfolioTotals([]).pct).toBe(0)
})

test('MoneyInput Indonesian separators round-trip', () => {
  expect(formatId('10000000')).toBe('10.000.000')
  expect(formatId('615.02')).toBe('615,02')
  expect(parseId('1.487,17', true)).toBe('1487.17')
  expect(parseId('1.487,17', false)).toBe('1487')
  expect(parseId('615,029', true)).toBe('615.02')
  expect(parseId('Rp 2.500', false)).toBe('2500')
})

test('tick size and rounding mirror the Go roundTick (nearest tick)', () => {
  expect([150, 300, 1000, 3000, 7200].map(tickSize)).toEqual([1, 2, 5, 10, 25])
  expect(roundTick(6936.75)).toBe(6925)
  expect(roundTick(7200 + 3 * 175.5)).toBe(7725)
  expect(roundTick(0)).toBe(0)
})

test('positionSize snaps stop/targets to tick and sizes from the rounded stop', () => {
  const p = positionSize({ modal: 10_000_000, riskPct: 0.5, entry: 7200, atr: 175.5, atrMult: 1.5 })
  expect(p.sl).toBe(6925)
  expect(p.targets.map(t => t.price)).toEqual([7475, 7725, 8000])
  // per share = 275 + 10,8 + 17,3125 → 50000 / 30331,25 = 1,6 → 1 lot
  expect(p.lots).toBe(1)
})
