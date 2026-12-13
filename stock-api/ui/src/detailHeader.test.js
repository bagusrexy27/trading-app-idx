import { describe, it, expect } from 'vitest'
import { getRiskProfile, setRiskProfile, planBlock, positionSize, RISK_DEFAULT } from './money'
import { triggerText, marginText, valuesText, statusDriverText, liquidityText, freshnessInfo, updatedStamp } from './utils'

const mem = (init) => { let v = init; return { getItem: () => v, setItem: (_, x) => { v = x } } }

describe('risk-profile', () => {
  it('JSON rusak / kosong / tidak valid → default', () => {
    expect(getRiskProfile(mem('{bad'))).toEqual(RISK_DEFAULT)
    expect(getRiskProfile(mem(null))).toEqual(RISK_DEFAULT)
    expect(getRiskProfile(mem('{"modal":-5,"riskPct":99}'))).toEqual(RISK_DEFAULT)
    expect(getRiskProfile({ getItem() { throw new Error('x') } })).toEqual(RISK_DEFAULT)
  })
  it('set lalu get', () => {
    const s = mem(null)
    setRiskProfile({ modal: 25000000, riskPct: 1 }, s)
    expect(getRiskProfile(s)).toEqual({ modal: 25000000, riskPct: 1 })
  })
})

describe('planBlock', () => {
  const dec = { entry_zone: { ideal: 7200 }, stop_loss: 6925, take_profit: [{ price: 7725 }], resistance: [7125, 7275, 7450] }
  it('sama dengan positionSize 1,5× ATR di tab Risiko', () => {
    const b = planBlock(dec, { modal: 10000000, riskPct: 0.5 })
    const p = positionSize({ modal: 1e7, riskPct: 0.5, entry: 7200, atr: 275 / 1.5, atrMult: 1.5 })
    expect(b.lots).toBe(p.lots)
    expect(b.actualRisk).toBeCloseTo(p.actualRisk)
    expect(b.resistance).toBe(7275)
    expect(b.resistanceBelowTarget).toBe(true)
    expect(b.stopPct).toBeLessThan(0)
  })
  it('0 lot bila modal kecil; null bila rencana tidak ada', () => {
    expect(planBlock(dec, { modal: 1000000, riskPct: 0.5 }).lots).toBe(0)
    expect(planBlock({}, { modal: 1e7, riskPct: 0.5 })).toBeNull()
  })
})

describe('teks checklist', () => {
  it('trigger: gagal kalau / lulus kalau / —', () => {
    expect(triggerText({ pass: true, trigger_price: 7175, trigger_pct: -0.3472, assumption: 'A.' }).text).toBe('gagal kalau close ≈ 7.175 (−0,35%)')
    expect(triggerText({ pass: false, trigger_price: 5975, trigger_pct: 1.2 }).text).toMatch(/^lulus kalau close ≈ 5\.975/)
    expect(triggerText({ pass: false, trigger_price: null, assumption: 'Tidak ada.' })).toEqual({ text: '—', tip: 'Tidak ada.' })
    expect(triggerText({ pass: true, trigger_price: 1, assumption: 'A.' }).tip).toBe('A. Perkiraan, satu candle ke depan.')
  })
  it('margin dan nilai', () => {
    expect(marginText({ margin: 2.1265, margin_unit: 'pct' })).toBe('2,1% ke batas')
    expect(marginText({ margin: 0.6457, margin_unit: 'atr' })).toBe('0,6 ATR ke batas')
    expect(marginText({ margin: 2.92, margin_unit: 'rsi' })).toBe('2,9 poin ke batas')
    expect(valuesText({ values: { rsi: 62.08 } })).toBe('RSI 62,1')
    expect(valuesText({ values: { ema10: 7190.59, ema20: 7050.08 } })).toBe('EMA10 di atas EMA20 7.050 (+2,0%)')
    expect(valuesText({ values: { close: 5900, ema10: 5956.25, ema20: 5854.51, gap_pct: 1.74 } })).toBe('close 5.900 ≤ EMA10 5.956 · EMA10 di atas EMA20 5.855 (+1,7%)')
    expect(valuesText({ values: { ext_atr: -0.52 } })).toBe('0,5 ATR di bawah EMA20')
    expect(marginText({ margin: -7.4, margin_unit: 'rsi' })).toBe('7,4 poin di luar batas')
  })
  it('status_driver', () => {
    const cs = [{ name: 'Tren pendek naik', trigger_price: 5975 }]
    expect(statusDriverText({ kind: 'single', index: 0 }, cs)).toBe('Syarat terdekat yang mengubah status: Tren pendek naik (close ≈ 5.975)')
    expect(statusDriverText({ kind: 'multiple_failing', failing: 4 }, cs)).toMatch(/^4 syarat belum terpenuhi/)
    expect(statusDriverText({ kind: 'none' }, cs)).toBeNull()
  })
})

describe('baris header', () => {
  it('likuid + basi', () => {
    expect(liquidityText({ adtv20: 31950627750, adtv20_bars: 20 })).toBe('Likuid: Rp 32 M/hari (ADTV20)')
    expect(liquidityText({ adtv20: 5e9, adtv20_bars: 12 })).toMatch(/· 12 hari$/)
    expect(freshnessInfo({ stale: true, as_of: '2026-12-10', last_bar: '2026-12-11' }).stale).toBe(true)
    expect(freshnessInfo({ stale: false, last_bar: '2026-12-11' }).text).toMatch(/^Data final 11/)
  })
  it('stempel diperbarui memuat tanggal bila bukan hari ini', () => {
    const now = new Date(2026, 11, 13, 10, 0)
    expect(updatedStamp(new Date(2026, 11, 13, 3, 32), now)).not.toMatch(/Des/)
    expect(updatedStamp(new Date(2026, 11, 12, 3, 32), now)).toMatch(/12 Des/)
  })
})
