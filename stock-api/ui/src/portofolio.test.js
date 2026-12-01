import { describe, it, expect } from 'vitest'
import { statusLines, fmtRatio, fmtScore, fmtPercent, fmtMultiple } from './portofolio'

const base = { forward: 'Belum terbukti — uji maju mulai Jan 2027', backtest: null }

describe('statusLines', () => {
  it('no backtest → headline Belum terbukti', () => {
    const s = statusLines({ status: base })
    expect(s.headline).toBe('Belum terbukti')
    expect(s.detail).toContain('Backtest 2023–2026 bukan bukti')
  })
  it('with backtest → detail has totals and random percentile', () => {
    const s = statusLines({ status: { ...base, backtest: { strategy_total: 0.6403965566, benchmark_total: 0.5824308, random_pct: 61.199999999999996 } } })
    expect(s.detail).toContain('Backtest 2023–2026 bukan bukti')
    expect(s.detail).toContain('64.0%')
    expect(s.detail).toContain('58.2%')
    expect(s.detail).toContain('61')
    expect(s.detail).not.toContain('61.1')
  })
})

describe('formatters', () => {
  it('fmtRatio: null → dash, else x.x×', () => {
    expect(fmtRatio(null)).toBe('—')
    expect(fmtRatio(undefined)).toBe('—')
    expect(fmtRatio(5.62)).toBe('5.6×')
  })
  it('fmtScore: 0–1 → integer', () => {
    expect(fmtScore(0.8014)).toBe('80')
    expect(fmtScore(null)).toBe('—')
  })
  it('fmtPercent: fraction → 1 decimal percent', () => {
    expect(fmtPercent(0.1348)).toBe('13.5%')
    expect(fmtPercent(null)).toBe('—')
  })
  it('fmtMultiple alias', () => {
    expect(fmtMultiple(0)).toBe('0.0×')
  })
})
