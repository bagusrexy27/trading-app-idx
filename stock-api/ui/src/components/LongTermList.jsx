import { useState, useEffect } from 'react'
import { api } from '../api'
import { fmt } from '../utils'
import { fmtRatio, fmtScore, fmtPercent, fmtYear } from '../portofolio'
import { LogoTile, Spark, Meter } from './StockCard'
import { IconArrowUp, IconArrowDown } from './icons'

// "Jangka panjang": murah + sehat top 10 sebagai kartu peringkat (tema fin-*, sama dengan kartu Hari ini).
// Harga + chart 3 bulan diambil dari /advisor/screen; gagal → kartu tetap tampil tanpa harga.
const isNum = (x) => typeof x === 'number' && Number.isFinite(x)

function StatusPanel({ picks }) {
  const st = picks?.status ?? {}
  const bt = st.backtest
  const stats = bt ? [
    ['Strategi', fmtPercent(bt.strategy_total), 'total backtest'],
    ['Pasar rata-rata', fmtPercent(bt.benchmark_total), 'pembanding'],
    ['Persentil', isNum(bt.random_pct) ? String(Math.round(bt.random_pct)) : '—', 'vs portofolio acak'],
    ['Kuartal menang', `${bt.quarters_won ?? '—'}/${bt.quarters_complete ?? '—'}`, 'vs pasar'],
  ] : []
  return (
    <div className="font-finsans bg-fin-grey text-fin-text rounded-2xl border border-tv-border shadow-[0_8px_24px_rgba(0,0,0,0.35)] p-4 space-y-3">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <div className="flex items-center gap-2">
          <span className="rounded-md px-2 py-0.5 text-xs font-medium bg-fin-raised text-fin-sub">Belum terbukti</span>
          <span className="text-sm">{(st.forward ?? 'Uji maju belum mulai').replace(/^Belum terbukti\s*[—-]\s*/, '').replace(/^./, c => c.toUpperCase())}</span>
        </div>
        <span className="font-finmono text-[11px] text-fin-sub">
          per {picks.date}{bt && ` · backtest ${bt.start?.slice(0, 4)}–${bt.end?.slice(0, 4)}`}
        </span>
      </div>
      {stats.length > 0 && (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          {stats.map(([label, value, hint]) => (
            <div key={label} className="bg-fin-raised/50 rounded-lg px-3 py-2">
              <div className="text-[11px] text-fin-label">{label}</div>
              <div className="font-finmono text-base font-medium tabular-nums">{value}</div>
              <div className="text-[10px] text-fin-sub">{hint}</div>
            </div>
          ))}
        </div>
      )}
      <div className="text-xs text-fin-sub">Aturan: {picks.hold_rule}</div>
    </div>
  )
}

function PickCard({ r, rank, q, onSelect }) {
  const chUp = q?.change_pct > 0, chDown = q?.change_pct < 0
  const spark = q?.spark
  const up = spark?.length ? spark[spark.length - 1] >= spark[0] : !chDown
  const ratios = [
    ['PER', fmtRatio(r.per)], ['PBV', fmtRatio(r.pbv)], ['EBITDA÷EV', fmtPercent(r.ebitda_ev)],
    ['ROE', fmtPercent(r.roe)], ['DER', fmtRatio(r.der)], ['Laporan', `FY ${fmtYear(r.fy)}`],
  ]
  return (
    <button onClick={() => onSelect?.(r.symbol)}
      className="text-left w-full min-w-0 font-finsans bg-fin-grey text-fin-text rounded-2xl border border-tv-border shadow-[0_8px_24px_rgba(0,0,0,0.35)] p-4 flex flex-col space-y-3 hover:bg-fin-raised/60 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-fin-accent">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <LogoTile symbol={r.symbol} />
          <div className="min-w-0">
            <div className="text-base font-semibold tracking-wide leading-5">{r.symbol}</div>
            <div className="font-finmono text-[11px] text-fin-sub">peringkat #{rank}</div>
          </div>
        </div>
        <div className="text-right shrink-0">
          {q ? (
            <>
              <div className={`font-finmono text-lg font-semibold tabular-nums leading-6 ${chUp ? 'text-fin-up' : chDown ? 'text-fin-down' : ''}`}>{fmt.price(q.close)}</div>
              {q.change_pct != null && (
                <span className={`inline-flex items-center gap-0.5 rounded-md px-1.5 py-0.5 font-finmono text-xs tabular-nums ${chUp ? 'bg-fin-up/15 text-fin-up' : chDown ? 'bg-fin-down/15 text-fin-down' : 'bg-fin-raised text-fin-sub'}`}>
                  {chUp && <IconArrowUp size={12} />}{chDown && <IconArrowDown size={12} />}{fmt.pct(q.change_pct)}
                </span>
              )}
            </>
          ) : <div className="font-finmono text-xs text-fin-sub">harga —</div>}
        </div>
      </div>

      <Spark symbol={`lt-${r.symbol}`} spark={spark} up={up} />

      <div className="flex items-end gap-4">
        <div className="shrink-0" title="Skor = 50% murah + 50% sehat (persentil, 0–100)">
          <div className="text-[11px] text-fin-label">Skor</div>
          <div className="font-finmono text-2xl font-semibold tabular-nums leading-7">{fmtScore(r.score)}</div>
        </div>
        <div className="flex-1 min-w-0 space-y-2 pb-1">
          <Meter label="Murah" title="Persentil murah: rata-rata peringkat laba÷harga, buku÷harga, EBITDA÷EV" value={fmtScore(r.cheap)}>
            {isNum(r.cheap) && <span className="absolute inset-y-0 left-0 rounded-full bg-fin-accent" style={{ width: `${Math.max(0, Math.min(1, r.cheap)) * 100}%` }} />}
          </Meter>
          <Meter label="Sehat" title="Persentil sehat: rata-rata peringkat ROE, ROA, F-score" value={fmtScore(r.healthy)}>
            {isNum(r.healthy) && <span className="absolute inset-y-0 left-0 rounded-full bg-fin-up" style={{ width: `${Math.max(0, Math.min(1, r.healthy)) * 100}%` }} />}
          </Meter>
        </div>
      </div>

      <div className="grid grid-cols-3 gap-x-3 gap-y-2 pt-3 border-t border-white/[0.06]">
        {ratios.map(([label, value]) => (
          <div key={label} className="min-w-0">
            <div className="text-[10px] text-fin-label">{label}</div>
            <div className="font-finmono text-[13px] tabular-nums">{value}</div>
          </div>
        ))}
      </div>
    </button>
  )
}

export default function LongTermList({ onSelectStock, grid = 'grid-cols-1 md:grid-cols-2' }) {
  const [picks, setPicks] = useState(null)
  const [quotes, setQuotes] = useState({})
  const [error, setError] = useState(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let alive = true
    setLoading(true)
    api.portofolio()
      .then(d => { if (alive) { setPicks(d); setError(null) } })
      .catch(e => { if (alive) setError(e.message) })
      .finally(() => { if (alive) setLoading(false) })
    api.advisorScreen({ mode: 'all', minTurnover: 0 })
      .then(d => { if (alive) setQuotes(Object.fromEntries((d?.results ?? []).map(r => [r.symbol, r]))) })
      .catch(() => {}) // harga opsional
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

  return (
    <div className="space-y-4">
      <StatusPanel picks={picks} />
      <div className="text-[11px] text-tv-muted">Murah + sehat, 10 besar per {picks.date} · diurutkan menurut skor</div>
      <div className={`grid gap-3 ${grid}`}>
        {(picks.top10 ?? []).map((r, i) => (
          <PickCard key={r.symbol} r={r} rank={i + 1} q={quotes[r.symbol]} onSelect={onSelectStock} />
        ))}
      </div>
      <div className="space-y-1">
        {picks.bias_note && <p className="text-[11px] text-tv-muted leading-snug">{picks.bias_note}</p>}
        <p className="text-[10px] text-tv-muted">Day trade/scalping tidak tersedia: data hanya harian.</p>
      </div>
    </div>
  )
}
