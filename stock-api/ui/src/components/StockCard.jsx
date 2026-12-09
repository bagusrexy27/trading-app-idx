import { memo, useState } from 'react'
import { fmt, signalLabel } from '../utils'
import { tip } from '../glossary'
import { ValuationChip } from './ValuationCard'
import { IconSharia, IconArrowUp, IconArrowDown } from './icons'
import { sparkPath } from './sparkline'

// Kartu saham bertema finansial (token fin-*, Fira). LogoTile/Spark/Meter juga dipakai LongTermList.
const shortDate = (d) => new Date(d + 'T00:00:00').toLocaleDateString('id-ID', { day: 'numeric', month: 'short' })
const clamp01 = (x) => Math.max(0, Math.min(1, x))
const UP = '#2ebd85', DOWN = '#f6465d' // = fin.up / fin.down
// Warna vonis: badge + garis tepi kiri kartu, supaya vonis terbaca sekilas.
export const BADGE = {
  BUY: 'bg-fin-up/15 text-fin-up',
  WAIT: 'bg-fin-warn/15 text-fin-warn',
  SELL: 'bg-fin-down/15 text-fin-down',
}
const CHECK_LABEL = ['Tren pendek', 'Tren menengah', 'Jarak EMA20', 'RSI']

const failedLogos = new Set() // simbol yang logonya 404: jangan diminta ulang

export function LogoTile({ symbol }) {
  const [, force] = useState(0)
  const ok = !failedLogos.has(symbol)
  return (
    <div className={`w-9 h-9 rounded-lg shrink-0 overflow-hidden flex items-center justify-center ${ok ? 'bg-white p-1' : 'bg-fin-raised'}`}>
      {ok ? (
        <img src={`/api/logo/${symbol}`} loading="lazy" alt="" className="w-full h-full object-contain"
          onError={() => { failedLogos.add(symbol); force(n => n + 1) }} />
      ) : (
        <span className="font-finmono text-xs text-fin-sub">{symbol.slice(0, 2)}</span>
      )}
    </div>
  )
}

export function Spark({ symbol, spark, up, stop, target }) {
  if (!Array.isArray(spark) || spark.length < 5) return null
  const W = 300, H = 56
  const s = sparkPath(spark, W, H)
  const color = up ? UP : DOWN
  const gid = `sg-${symbol}`
  const lines = [['S', stop], ['T', target]].filter(([, v]) => v > 0 && v >= s.min && v <= s.max)
  return (
    <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="w-full block" style={{ height: H }} aria-hidden="true">
      <defs>
        <linearGradient id={gid} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={color} stopOpacity="0.25" />
          <stop offset="1" stopColor={color} stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d={s.area} fill={`url(#${gid})`} />
      {lines.map(([l, v]) => (
        <line key={l} x1="0" x2={W - 12} y1={s.y(v)} y2={s.y(v)} stroke="#94A3B8" strokeOpacity="0.4" strokeDasharray="3 3" strokeWidth="1" vectorEffect="non-scaling-stroke" />
      ))}
      <path d={s.line} fill="none" stroke={color} strokeWidth="1.5" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
    </svg>
  )
}

// label kiri, bar tengah, nilai kanan
export function Meter({ label, title, value, valueClass = '', children }) {
  return (
    <div className="flex items-center gap-3" title={title}>
      <span className="w-24 shrink-0 text-[11px] text-fin-label whitespace-nowrap">{label}</span>
      <div className="relative flex-1 h-1 rounded-full bg-fin-raised">{children}</div>
      <span className={`w-24 shrink-0 text-right font-finmono text-xs tabular-nums ${valueClass}`}>{value}</span>
    </div>
  )
}

export const Marker = ({ at, tone = 'bg-fin-text' }) => (
  <span className={`absolute top-1/2 w-2 h-2 rounded-full ${tone} -translate-x-1/2 -translate-y-1/2`} style={{ left: `${clamp01(at) * 100}%` }} />
)

// compact (3–4 per row): meters + MA line hidden; header, chart, verdict and plan stay.
function StockCard({ r, onSelect, compact = false }) {
  const ma = r.ma
  const checks = r.checks ?? []
  const nPass = checks.filter(c => c.pass).length
  const hasRange = r.low52 != null && r.high52 != null && r.high52 > r.low52
  const up = r.spark?.length ? r.spark[r.spark.length - 1] >= r.spark[0] : (r.change_pct ?? 0) >= 0
  const chUp = r.change_pct > 0, chDown = r.change_pct < 0
  const dot = (on) => <span className={`inline-block w-1.5 h-1.5 rounded-full border border-fin-sub ${on ? 'bg-fin-sub' : ''}`} />

  return (
    <button
      onClick={() => onSelect(r.symbol)}
      className={`text-left w-full min-w-0 font-finsans bg-fin-grey text-fin-text rounded-2xl border border-tv-border shadow-[0_8px_24px_rgba(0,0,0,0.35)] p-4 flex flex-col justify-start space-y-3 hover:bg-fin-raised/60 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-fin-accent`}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <LogoTile symbol={r.symbol} />
          <div className="min-w-0">
            <div className="text-base font-semibold tracking-wide leading-5">{r.symbol}</div>
            <div className="flex items-center gap-x-2 mt-0.5 text-[11px] text-fin-sub whitespace-nowrap">
              {r.syariah && <span className="inline-flex" title="Syariah"><IconSharia /></span>}
              {(r.idx30 || r.lq45) && <span>{r.idx30 ? 'IDX30' : 'LQ45'}</span>}
            </div>
          </div>
        </div>
        <div className="text-right shrink-0">
          <div className={`font-finmono text-lg font-semibold tabular-nums leading-6 ${chUp ? 'text-fin-up' : chDown ? 'text-fin-down' : ''}`}>{fmt.price(r.close)}</div>
          {r.change_pct != null && (
            <span className={`inline-flex items-center gap-0.5 rounded-md px-1.5 py-0.5 font-finmono text-xs tabular-nums ${chUp ? 'bg-fin-up/15 text-fin-up' : chDown ? 'bg-fin-down/15 text-fin-down' : 'bg-fin-raised text-fin-sub'}`}>
              {chUp && <IconArrowUp size={12} />}{chDown && <IconArrowDown size={12} />}{fmt.pct(r.change_pct)}
            </span>
          )}
        </div>
      </div>

      {/* full-width meta row: valuation chip never squeezes the header, even at 4 per row */}
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-[11px] text-fin-sub">
        <ValuationChip v={r.valuation} />
        <span className="font-finmono tabular-nums ml-auto">likuid {fmt.idr(r.turnover_bn * 1e9)}/hari</span>
      </div>

      <Spark symbol={r.symbol} spark={r.spark} up={up} stop={r.stop} target={r.target} />

      <div className="flex items-center gap-3">
        <span className={`rounded-md px-2 py-0.5 text-xs font-medium ${BADGE[r.signal] || BADGE.WAIT}`}>{signalLabel(r.signal)}</span>
        {checks.length > 0 && (
          <>
            <span className="flex items-center gap-1.5">
              {checks.map((c, i) => (
                <span key={c.name} role="img" title={c.detail}
                  aria-label={`${CHECK_LABEL[i] ?? c.name}: ${c.pass ? 'terpenuhi' : 'belum'}`}
                  className={`w-2 h-2 rounded-full border ${c.pass ? 'bg-fin-up border-fin-up' : 'border-fin-sub/50'}`} />
              ))}
            </span>
            <span className={`font-finmono text-xs tabular-nums ${nPass === checks.length ? 'text-fin-up' : 'text-fin-sub'}`}>{nPass}/{checks.length} syarat</span>
          </>
        )}
      </div>

      {!compact && <div className="space-y-2">
        {hasRange ? (
          <Meter label="Dari puncak 52m" title="Posisi harga di rentang 52 minggu; angka = jarak dari harga tertinggi 52 minggu" value={fmt.pct(r.high52_pct, 1)}>
            <Marker at={(r.close - r.low52) / (r.high52 - r.low52)} />
          </Meter>
        ) : (
          <div className="flex items-center justify-between text-[11px] text-fin-sub" title="Jarak harga penutupan dari harga tertinggi 52 minggu">
            <span>52 minggu</span><span className="font-finmono text-xs tabular-nums">{fmt.pct(r.high52_pct, 1)}</span>
          </div>
        )}
        <Meter label="RSI 14" title={tip('rsi')} value={fmt.num(r.rsi, 0)} valueClass={r.rsi >= 50 && r.rsi <= 65 ? 'text-fin-up' : 'text-fin-warn'}>
          <span className="absolute inset-y-0 rounded-full bg-fin-up/30" style={{ left: '50%', width: '15%' }} />
          <Marker at={(r.rsi ?? 0) / 100} tone={r.rsi >= 50 && r.rsi <= 65 ? 'bg-fin-up' : 'bg-fin-warn'} />
        </Meter>
        <Meter label="Volume" title="vs rata-rata 20 hari" value={fmt.mult(r.vol_ratio, 1)} valueClass={r.vol_ratio >= 1.5 ? 'text-fin-accent' : ''}>
          <span className={`absolute inset-y-0 left-0 rounded-full ${r.vol_ratio >= 1.5 ? 'bg-fin-accent' : 'bg-fin-sub'}`} style={{ width: `${clamp01((r.vol_ratio ?? 0) / 3) * 100}%` }} />
        </Meter>
        <div className="text-[11px] text-fin-sub leading-4" title={tip('ma')}>
          MA 20·50·200: {ma ? (
            <span className="inline-flex items-center gap-1 align-middle">
              {dot(ma.above20)}{dot(ma.above50)}{ma.has200 && dot(ma.above200)}
            </span>
          ) : '-'}
          {ma && ` · MA50 ${ma.slope50}`} · Jarak EMA20 <span className="font-finmono tabular-nums">{fmt.num(r.ext_atr, 1)}</span> ATR · Volatilitas <span className="font-finmono tabular-nums">{fmt.num(r.atr_pct, 1)}%</span>/hari
        </div>
      </div>}

      {r.stop > 0 && (
        <div className="pt-3 border-t border-white/[0.06]">
          <div className="grid grid-cols-4 gap-2">
            {[
              ['Acuan', fmt.price(r.entry_ideal), 'text-fin-accent', tip('entry')],
              ['Stop', fmt.price(r.stop), 'text-fin-down', tip('stop')],
              ['Target', fmt.price(r.target), 'text-fin-up', tip('target')],
              ['R:R', fmt.rr(r.risk_reward), '', tip('rr')],
            ].map(([l, v, c, t]) => (
              <div key={l} title={t} className="min-w-0">
                <div className="text-[10px] text-fin-label">{l}</div>
                <div className={`font-finmono text-[13px] tabular-nums truncate ${c}`}>{v}</div>
              </div>
            ))}
          </div>
          {r.as_of && <div className="mt-2 text-right font-finmono text-[11px] text-fin-sub">per close {shortDate(r.as_of)}</div>}
        </div>
      )}
    </button>
  )
}

// memo: toggling the floating bar re-rendered all 127 cards (400-800 ms frame) and froze its animation
export default memo(StockCard)
