import { describe, it, expect } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import StockCard from './components/StockCard'

// Rencana entry (Acuan/Stop/Target) hanya tampil untuk Tren naik (DECISIONS 2026-12-13).
const row = (signal) => ({
  symbol: 'TEST', close: 1000, change_pct: 0, signal, entry_ideal: 1000, stop: 950, target: 1100,
  risk_reward: 2, as_of: '2026-12-11', calibration: { regime: 'down', avg_pnl_pct: -1, samples: 10 },
  checks: [], spark: [1, 2, 3], ma: { above20: true, above50: false, has200: false, slope50: 'turun' },
})

describe('StockCard: rencana hanya untuk Tren naik', () => {
  it('Tren naik menampilkan Acuan/Stop/Target + label', () => {
    const html = renderToStaticMarkup(<StockCard r={row('BUY')} onSelect={() => {}} />)
    expect(html).toContain('Acuan')
    expect(html).toContain('baru untuk dicoba tanpa uang asli')
  })
  it('Tunggu: tanpa angka rencana, satu baris fakta', () => {
    const html = renderToStaticMarkup(<StockCard r={row('WAIT')} onSelect={() => {}} />)
    expect(html).not.toContain('Acuan')
    expect(html).not.toContain('Target')
    expect(html).toContain('Belum ada rencana karena statusnya Tunggu')
    expect(html).toContain('per close') // tanggal Saran tetap tampil
  })
  it('Tren turun: tanpa angka rencana, satu baris fakta', () => {
    const html = renderToStaticMarkup(<StockCard r={row('SELL')} onSelect={() => {}} />)
    expect(html).not.toContain('Acuan')
    expect(html).toContain('Belum ada rencana karena statusnya Tren turun')
  })
})
