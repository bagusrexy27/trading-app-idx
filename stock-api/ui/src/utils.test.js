import { describe, it, expect } from 'vitest'
import { fmt, idDecimal, regimeLabel, regimeDetail, showPlan, noPlanText } from './utils'

describe('fmt (id-ID)', () => {
  it('price: ribuan titik', () => expect(fmt.price(5925)).toBe('5.925'))
  it('pct: minus sungguhan, plus, koma', () => {
    expect(fmt.pct(-9.2)).toBe('−9,20%')
    expect(fmt.pct(1.46)).toBe('+1,46%')
  })
  it('vol: rb / jt / M', () => {
    expect(fmt.vol(31_200_000)).toBe('31,2 jt')
    expect(fmt.vol(219_500_000)).toBe('220 jt')
    expect(fmt.vol(2_500_000_000)).toBe('2,5 M')
    expect(fmt.vol(4_000)).toBe('4 rb')
  })
  it('idr: M / T', () => {
    expect(fmt.idr(2e9)).toBe('Rp2 M')
    expect(fmt.idr(1.05e12)).toBe('Rp1,05 T')
  })
  it('rr / mult', () => {
    expect(fmt.rr(2)).toBe('1:2,0')
    expect(fmt.mult(0.95)).toBe('0,95×')
  })
})

describe('regimeLabel', () => {
  it('BUY + down: angka realistis satu posisi per saham, bukan kalibrasi', () =>
    expect(regimeLabel('BUY', 'down')).toBe('paper saja — historis −1,65%/trade saat IHSG < MA50'))
  it('BUY di luar rezim down: belum terbukti (bukan lampu hijau)', () => {
    expect(regimeLabel('BUY', 'up')).toBe('belum terbukti — uji maju berjalan')
    expect(regimeLabel('BUY', 'unknown')).toBe('belum terbukti — uji maju berjalan')
    expect(regimeLabel('BUY', undefined)).toBe('belum terbukti — uji maju berjalan')
  })
  it('bukan BUY: null', () => {
    expect(regimeLabel('WAIT', 'down')).toBeNull()
    expect(regimeLabel('SELL', 'up')).toBeNull()
  })
  it('detail menyebut kedua basis bila kalibrasi ada', () => {
    expect(regimeDetail('BUY', 'down', { avg_pnl_pct: -1.01, samples: 5001 })).toBe(
      'Satu posisi per saham, setelah biaya (riset 9 Des 2026, n = 3.440). Rekam jejak app −1,01%/trade lebih ringan karena menghitung trade yang tumpang tindih.')
    expect(regimeDetail('BUY', 'down', null)).toBe('Satu posisi per saham, setelah biaya (riset 9 Des 2026, n = 3.440).')
    expect(regimeDetail('BUY', 'up', { avg_pnl_pct: 1, samples: 9 })).toBeNull()
  })
})

describe('rencana hanya untuk Tren naik', () => {
  it('showPlan hanya BUY', () => {
    expect(showPlan('BUY')).toBe(true)
    expect(showPlan('WAIT')).toBe(false)
    expect(showPlan('SELL')).toBe(false)
  })
  it('Tunggu / Tren turun: satu baris fakta', () => {
    expect(noPlanText('WAIT')).toBe('Tidak ada rencana — status Tunggu')
    expect(noPlanText('SELL')).toBe('Tidak ada rencana — status Tren turun')
    expect(noPlanText('BUY')).toBeNull()
  })
})

describe('idDecimal', () => {
  it('turns Go %.1f decimals into id-ID commas, keeps thousands dots', () => {
    expect(idDecimal('0.9 ATR di atas EMA20 (syarat 0–1.5)')).toBe('0,9 ATR di atas EMA20 (syarat 0–1,5)')
    expect(idDecimal('3.7% (12 bulan terakhir)')).toBe('3,7% (12 bulan terakhir)')
    expect(idDecimal('close 7.200, PBV 1.52')).toBe('close 7.200, PBV 1,52')
    expect(idDecimal('RSI 62 (syarat 50–65)')).toBe('RSI 62 (syarat 50–65)')
    expect(idDecimal(undefined)).toBe(undefined)
  })
})
