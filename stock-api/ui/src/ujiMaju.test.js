import { describe, it, expect } from 'vitest'
import { describeAdjustment, dash, progressOf, interimRows, usageNote, statusInfo, isArchived } from './ujiMaju'

describe('describeAdjustment', () => {
  it('ratio < 1 = price fell', () => {
    const d = describeAdjustment({ date: '2026-01-12', ratio: 0.0829, method: 'ratio', prev_close: 3280, close: 272, note: 'x' })
    expect(d.ratio).toBe('1 : 12,06')
    expect(d.direction).toMatch(/turun tajam/)
    expect(d.method).toBe('disesuaikan rasio')
    expect(d.raw).toBe('3.280 → 272')
    expect(describeAdjustment({ date: 'd', ratio: 0.6, prev_close: 750, close: 454.43414306640625 }).raw).toBe('750 → 454,43')
  })
  it('keeps decimals for right-issue-size ratios, dash when raw closes are missing', () => {
    const d = describeAdjustment({ date: 'd', ratio: 0.655, method: 'ratio' })
    expect(d.ratio).toBe('1 : 1,53') // not "1 : 2"
    expect(d.raw).toBe('–')
  })
  it('ratio > 1 = reverse split, yahoo method', () => {
    const d = describeAdjustment({ date: 'd', ratio: 5, method: 'yahoo', prev_close: 10, close: 50 })
    expect(d.ratio).toBe('5 : 1')
    expect(d.direction).toMatch(/reverse split/)
    expect(d.method).toBe('data Yahoo')
  })
})

describe('dash', () => {
  it('empty sample shows dash, not 0', () => {
    expect(dash(0, 0, 2, '%')).toBe('–')
    expect(dash(3, -4.05, 2, '%')).toBe('-4,05%')
  })
})

describe('progress / interim', () => {
  const saran = { id: 'saran', freezes: [{ bars_elapsed: 2, done: false }], planned: ['a', 'b'],
    interim: { n_buy_scored: 0, n_buy_open: 7, avg_pnl_pct: 0, base_avg_pnl_pct: -4.05, s1_buys_total: 7, s1_min: 30, n_base: 3 } }
  it('saran progress', () => {
    expect(progressOf(saran).map(p => p.text)).toEqual(['1 dari 3', '2 dari 20'])
  })
  it('saran interim never shows 0% when n is 0 and always has n', () => {
    const rows = Object.fromEntries(interimRows(saran))
    expect(rows['Rata-rata hasil/trade']).toBe('–')
    expect(rows['Pembanding (entry acak)']).toBe('-4,05% (n = 3)')
  })
  it('usage notes', () => {
    expect(usageNote('gagal')).toMatch(/tidak dipakai/)
    expect(usageNote('lulus')).toMatch(/akan dipakai/)
    expect(usageNote('berjalan')).toBe(null)
    expect(statusInfo('???').cls).toBeTruthy()
  })
})

it('dihentikan and gagal go to the archive, not counted as used', () => {
  expect(isArchived({ status: 'dihentikan' })).toBe(true)
  expect(isArchived({ status: 'gagal' })).toBe(true)
  expect(isArchived({ status: 'berjalan' })).toBe(false)
  expect(usageNote('dihentikan')).toMatch(/tidak dipakai/)
  expect(statusInfo('dihentikan').hint).toMatch(/bukan gagal/)
})

it('interimRows saran: blok deskriptif per rezim + rentang 90%', () => {
  const t = {
    id: 'saran',
    interim: { s1_buys_total: 3, s1_min: 30, n_buy_scored: 3, n_buy_open: 0, avg_pnl_pct: 1.5, n_base: 9, base_avg_pnl_pct: 0.5 },
    descriptive: {
      label: 'deskriptif — tidak mengubah vonis S1–S3',
      by_regime: { up: { n_buy: 3, avg_pnl_pct: 1.5, n_base: 9, base_avg_pnl_pct: 0.5 } },
      ci90: { avg_pnl_pct: [-0.5, 2.25], diff_vs_base_pct: [-1, 1.5], cohorts: 1 },
      note: 'CI dari 1 kohort — sangat kasar',
    },
  }
  const rows = Object.fromEntries(interimRows(t))
  expect(rows['IHSG ≥ MA50']).toBe('Tren naik 1,50% (n = 3) vs acak 0,50% (n = 9)')
  expect(rows['IHSG < MA50']).toBeUndefined()
  expect(rows['Rentang 90% (deskriptif)']).toBe('-0,50 … 2,25%; selisih vs acak -1,00 … 1,50%')
  expect(rows['Catatan']).toMatch(/sangat kasar/)
  expect(interimRows({ ...t, descriptive: undefined })).toHaveLength(4)
})
