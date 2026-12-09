// Helper murni untuk tampilan "Jangka panjang" (portofolio murah + sehat).
import { fmt } from './utils'
const DASH = '—'
const isNum = (x) => typeof x === 'number' && Number.isFinite(x)

// Kelipatan (PER, PBV, DER): 5.62 → "5.6×"
export const fmtRatio = (x) => (isNum(x) ? fmt.mult(x, 1) : DASH)
export const fmtMultiple = fmtRatio

// Skor 0–1 → bilangan bulat 0–100
export const fmtScore = (x) => (isNum(x) ? String(Math.round(x * 100)) : DASH)

// Pecahan → persen 1 desimal (ROE, EBITDA÷EV, total backtest)
export const fmtPercent = (x) => (isNum(x) ? `${fmt.num(x * 100, 1)}%` : DASH)

export const fmtYear = (x) => (isNum(x) ? String(x) : DASH)

export function statusLines(picks) {
  const st = picks?.status ?? {}
  const bt = st.backtest
  const parts = []
  if (st.forward) parts.push(`${st.forward}.`.replace(/\.\.$/, '.'))
  let line = 'Backtest 2023–2026 bukan bukti'
  if (bt) {
    line += `: strategi ${fmtPercent(bt.strategy_total)} vs pasar rata-rata ${fmtPercent(bt.benchmark_total)}`
    if (isNum(bt.random_pct)) line += `, persentil ${Math.round(bt.random_pct)} dari portofolio acak`
  }
  parts.push(`${line}.`)
  return { headline: 'Belum terbukti', detail: parts.join(' ') }
}
