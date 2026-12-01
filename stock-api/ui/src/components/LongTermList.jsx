import { useState, useEffect } from 'react'
import { api } from '../api'
import { statusLines, fmtRatio, fmtScore, fmtPercent, fmtYear } from '../portofolio'

const COLS = ['Kode', 'Skor', 'Murah', 'Sehat', 'PER', 'PBV', 'EBITDA÷EV', 'ROE', 'DER', 'Laporan FY']

export default function LongTermList({ onSelectStock }) {
  const [picks, setPicks] = useState(null)
  const [error, setError] = useState(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let alive = true
    setLoading(true)
    api.portofolio()
      .then(d => { if (alive) { setPicks(d); setError(null) } })
      .catch(e => { if (alive) setError(e.message) })
      .finally(() => { if (alive) setLoading(false) })
    return () => { alive = false }
  }, [])

  if (loading) {
    return (
      <div className="flex items-center justify-center h-48 text-tv-muted">
        <div className="w-8 h-8 border-2 border-tv-border border-t-tv-blue rounded-full animate-spin" />
      </div>
    )
  }
  if (error) {
    return <div className="text-xs text-tv-muted bg-tv-card border border-tv-border rounded-lg px-3 py-3">{error}</div>
  }

  const { headline, detail } = statusLines(picks)
  return (
    <div>
      <div className="text-xs text-tv-yellow bg-tv-yellow/10 border border-tv-yellow/30 rounded-lg px-3 py-2 mb-4">
        <b>{headline}.</b> {detail}
      </div>

      <div className="text-[11px] text-tv-muted mb-2">Murah + sehat, 10 besar per {picks.date}</div>
      <div className="overflow-x-auto bg-tv-card border border-tv-border rounded-xl">
        <table className="w-full text-xs tabular-nums">
          <thead>
            <tr className="text-tv-muted text-[10px] uppercase border-b border-tv-border">
              {COLS.map((c, i) => <th key={c} className={`px-3 py-2 font-semibold ${i === 0 ? 'text-left' : 'text-right'}`}>{c}</th>)}
            </tr>
          </thead>
          <tbody>
            {(picks.top10 ?? []).map(r => (
              <tr key={r.symbol} className="border-b border-tv-border/50 last:border-0 hover:bg-tv-hover">
                <td className="px-3 py-2 font-bold">
                  <button onClick={() => onSelectStock?.(r.symbol)} className="hover:text-tv-blue transition-colors">{r.symbol}</button>
                </td>
                <td className="px-3 py-2 text-right font-semibold">{fmtScore(r.score)}</td>
                <td className="px-3 py-2 text-right">{fmtScore(r.cheap)}</td>
                <td className="px-3 py-2 text-right">{fmtScore(r.healthy)}</td>
                <td className="px-3 py-2 text-right">{fmtRatio(r.per)}</td>
                <td className="px-3 py-2 text-right">{fmtRatio(r.pbv)}</td>
                <td className="px-3 py-2 text-right">{fmtPercent(r.ebitda_ev)}</td>
                <td className="px-3 py-2 text-right">{fmtPercent(r.roe)}</td>
                <td className="px-3 py-2 text-right">{fmtRatio(r.der)}</td>
                <td className="px-3 py-2 text-right">{fmtYear(r.fy)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <p className="text-xs text-tv-text mt-3">{picks.hold_rule}</p>
      {picks.bias_note && <p className="text-[11px] text-tv-muted mt-1 leading-snug">{picks.bias_note}</p>}
      <p className="text-[10px] text-tv-muted mt-1">Day trade/scalping tidak tersedia: data hanya harian.</p>
    </div>
  )
}
