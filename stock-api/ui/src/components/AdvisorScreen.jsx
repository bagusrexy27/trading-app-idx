import { useState, useEffect } from 'react'
import { api } from '../api'
import { fmt, colorOf, REGIME_LABEL, signalLabel } from '../utils'
import { ValuationChip } from './ValuationCard'
import { tip } from '../glossary'
import LongTermList from './LongTermList'
import { IconWarning, IconSharia, IconCheck, IconX, IconArrowUp, IconArrowDown } from './icons'

import { HorizonToggle, ScenarioBar, pickProj, projEdge } from './Projection'

const DOT = { BUY: 'bg-tv-accent', WAIT: 'bg-tv-muted', SELL: 'bg-tv-red/70' }
const CHECK_LABEL = ['Tren pendek', 'Tren menengah', 'Jarak EMA20', 'RSI']
const shortDate = (d) => new Date(d + 'T00:00:00').toLocaleDateString('id-ID', { day: 'numeric', month: 'short' })

function Select({ label, value, onChange, options, strings = false }) {
  return (
    <div className="flex items-center gap-1.5 text-xs text-tv-muted">
      <span>{label}:</span>
      <select value={value} onChange={e => onChange(strings ? e.target.value : Number(e.target.value))}
        className="bg-tv-input border border-tv-border rounded-lg px-2 py-1.5 text-tv-text text-xs">
        {options.map(([v, lbl]) => <option key={v} value={v}>{lbl}</option>)}
      </select>
    </div>
  )
}


// Rekam jejak & proyeksi hanya bergantung pada saran x kondisi IHSG, jadi ditampilkan
// sekali per saran (bukan di tiap kartu yang angkanya sama persis).
const VERDICT_ORDER = ['BUY', 'WAIT', 'SELL']
function VerdictSummary({ results, h }) {
  const rows = VERDICT_ORDER
    .map(sig => results.find(r => r.signal === sig && r.calibration))
    .filter(Boolean)
  if (!rows.length) return null
  return (
    <div className="bg-tv-card border border-tv-border rounded-xl p-3 mb-4 space-y-3">
      <div className="text-[11px] text-tv-muted" title={tip('tumpang')}>Rekam jejak (tumpang tindih) per saran, setelah biaya</div>
      {rows.map(r => {
        const c = r.calibration, p = pickProj(c, h)
        return (
          <div key={r.signal} className="grid grid-cols-1 sm:grid-cols-[8rem_1fr_1fr] gap-2 sm:gap-4 items-center text-xs">
            <b>{signalLabel(r.signal)}</b>
            <div>
              <span className={colorOf(c.avg_pnl_pct)}>{fmt.pct(c.avg_pnl_pct)}</span>/trade · kena target {fmt.num(c.win_rate, 0)}%{' '}
              <span className="font-mono text-xs text-tv-muted tabular-nums">n = {c.samples.toLocaleString('id-ID')}</span>
            </div>
            {p && (
              <div title={`Dari ${p.samples} kasus serupa, ${h} hari bursa kemudian. Ambang ±${fmt.num(p.threshold_pct, 1)}% sesuai gerak wajar saham ini. 8 dari 10 kasus: ${fmt.pct(p.band_pct[0])} s/d ${fmt.pct(p.band_pct[4])}.`}>
                <div className="text-[9px] text-tv-muted mb-1">Proyeksi {h} hari{p.reliable ? '' : ' (sampel sedikit)'}</div>
                <ScenarioBar p={p} compact />
              </div>
            )}
          </div>
        )
      })}
    </div>
  )
}

function Fact({ label, title, children }) {
  return (
    <div className="min-w-0" title={title}>
      <div className="text-[11px] text-tv-muted">{label}</div>
      <div className="text-[13px] tabular-nums truncate">{children}</div>
    </div>
  )
}

function MaPill({ on, label }) {
  return (
    <span className={`inline-flex items-center gap-1 mr-2 ${on ? 'text-tv-sub' : 'text-tv-muted'}`}>
      <span className={`w-1.5 h-1.5 rounded-full border border-tv-sub ${on ? 'bg-tv-sub' : ''}`} />{label}
    </span>
  )
}

function Card({ r, onSelect }) {
  const ma = r.ma
  const checks = r.checks ?? []
  const nPass = checks.filter(c => c.pass).length
  const up = r.change_pct > 0, down = r.change_pct < 0
  return (
    <button
      onClick={() => onSelect(r.symbol)}
      className="text-left w-full bg-tv-card border border-tv-border rounded-xl p-4 space-y-3 hover:border-tv-sub/30 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-tv-accent"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 min-w-0">
          <span className="font-medium text-base">{r.symbol}</span>
          {r.syariah && <span className="text-tv-muted inline-flex" title="Syariah"><IconSharia /></span>}
          {(r.idx30 || r.lq45) && <span className="text-[11px] text-tv-muted">{r.idx30 ? 'IDX30' : 'LQ45'}</span>}
          <ValuationChip v={r.valuation} />
        </div>
        <div className="text-right shrink-0">
          <div className="flex items-baseline justify-end gap-2 tabular-nums">
            <span className="font-semibold">{fmt.price(r.close)}</span>
            {r.change_pct != null && (
              <span className={`inline-flex items-center gap-0.5 text-xs ${colorOf(r.change_pct)}`}>
                {up && <IconArrowUp size={12} />}{down && <IconArrowDown size={12} />}{fmt.pct(r.change_pct)}
              </span>
            )}
          </div>
          <div className="text-[11px] text-tv-muted tabular-nums">likuid {fmt.idr(r.turnover_bn * 1e9)}/hari</div>
        </div>
      </div>

      <div>
        <div className="flex items-center gap-2 text-[13px]">
          <span className={`w-1.5 h-1.5 rounded-full ${DOT[r.signal] || DOT.WAIT}`} />
          <span className="font-medium">{signalLabel(r.signal)}</span>
          {checks.length > 0 && <span className="text-xs text-tv-muted tabular-nums">{nPass}/{checks.length} syarat</span>}
        </div>
        {checks.length > 0 && (
          <div className="flex flex-wrap gap-x-3 gap-y-1 mt-1.5 text-xs text-tv-sub">
            {checks.map((c, i) => (
              <span key={c.name} title={c.detail} className="inline-flex items-center gap-1">
                {c.pass ? <IconCheck size={12} className="text-tv-green" /> : <IconX size={12} className="text-tv-red/70" />}
                {CHECK_LABEL[i] ?? c.name}
              </span>
            ))}
          </div>
        )}
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-3 gap-x-4 gap-y-2.5">
        <Fact label="MA 20·50·200" title={tip('ma')}>
          {ma ? (
            <span className="text-xs">
              <MaPill on={ma.above20} label="20" />
              <MaPill on={ma.above50} label="50" />
              {ma.has200 && <MaPill on={ma.above200} label="200" />}
              <span className="block text-[11px] text-tv-muted">MA50 {ma.slope50}</span>
            </span>
          ) : '-'}
        </Fact>
        <Fact label="RSI" title={tip('rsi')}><span className="text-tv-sub">{fmt.num(r.rsi, 0)}</span></Fact>
        <Fact label="Jarak EMA20" title="Jarak harga dari EMA20 dalam satuan ATR"><span className="text-tv-sub">{fmt.num(r.ext_atr, 1)} ATR</span></Fact>
        <Fact label="Volume" title="Volume terakhir dibanding rata-rata 20 hari">
          <span className={r.vol_ratio >= 1.5 ? 'text-tv-text' : 'text-tv-sub'}>{fmt.mult(r.vol_ratio, 1)}</span>
        </Fact>
        <Fact label="Dari high 52m" title="Jarak harga penutupan dari harga tertinggi 52 minggu"><span className="text-tv-sub">{fmt.pct(r.high52_pct, 1)}</span></Fact>
        <Fact label="Volatilitas" title={tip('atr')}><span className="text-tv-sub">{fmt.num(r.atr_pct, 1)}%/hari</span></Fact>
      </div>

      {/* rencana ATR — Tren turun tidak punya */}
      {r.stop > 0 && (
        <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1 pt-3 border-t border-tv-border text-xs tabular-nums">
          <span title={tip('entry')}><span className="text-tv-muted">Acuan </span>{fmt.price(r.entry_ideal)}</span>
          <span title={tip('stop')}><span className="text-tv-muted">Stop </span><span className="text-tv-red">{fmt.price(r.stop)}</span></span>
          <span title={tip('target')}><span className="text-tv-muted">Target </span><span className="text-tv-green">{fmt.price(r.target)}</span></span>
          <span title={tip('rr')}><span className="text-tv-muted">R:R </span>{fmt.rr(r.risk_reward)}</span>
          {r.as_of && <span className="ml-auto font-mono text-[11px] text-tv-muted">per close {shortDate(r.as_of)}</span>}
        </div>
      )}
    </button>
  )
}

export default function AdvisorScreen({ onSelectStock, showToast }) {
  const [category, setCategory] = useState('pendek') // 'pendek' | 'panjang'
  return (
    <div>
      <div className="px-4 sm:px-6 pt-4 sm:pt-6 max-w-5xl mx-auto">
        <div className="inline-flex rounded-lg border border-tv-border overflow-hidden">
          {[['pendek', 'Jangka pendek'], ['panjang', 'Jangka panjang']].map(([c, lbl]) => (
            <button key={c} onClick={() => setCategory(c)}
              className={`px-3 py-1.5 text-xs font-semibold transition-colors ${category === c ? 'bg-tv-blue/15 text-tv-blue' : 'text-tv-muted hover:text-tv-text'}`}>
              {lbl}
            </button>
          ))}
        </div>
        {category === 'pendek' && (
          <div className="text-xs text-tv-yellow bg-tv-yellow/10 border border-tv-yellow/30 rounded-lg px-3 py-2 mt-3">
            Uji maju berjalan: freeze 30 Nov, 31 Des 2026, 30 Jan 2027 + 20 bar, vonis ±akhir Feb 2027. Lihat Rapor → Status uji maju.
          </div>
        )}
      </div>
      {category === 'pendek'
        ? <ShortTermScreen onSelectStock={onSelectStock} showToast={showToast} />
        : (
          <div className="p-4 sm:p-6 max-w-5xl mx-auto">
            <LongTermList onSelectStock={onSelectStock} />
          </div>
        )}
    </div>
  )
}

function ShortTermScreen({ onSelectStock, showToast }) {
  const [mode, setMode]       = useState('all')
  const [minTurn, setMinTurn] = useState(0)
  const [syariahOnly, setSyariahOnly] = useState(false)
  const [undervalueOnly, setUndervalueOnly] = useState(false)
  const [index, setIndex] = useState('') // '' | 'idx30' | 'lq45'
  const [maxPrice, setMaxPrice]   = useState(0)   // 0 = semua
  const [trendFilter, setTrendFilter] = useState('') // '' | 'Bullish' | 'Bearish'
  const [horizon, setHorizon] = useState(20)
  const [sortBy, setSortBy]   = useState('turnover') // 'turnover' (backend) | 'proj'
  const [data, setData]       = useState(null)
  const [loading, setLoading] = useState(true)
  const [reloadKey, setReloadKey] = useState(0)

  useEffect(() => {
    let alive = true
    setLoading(true)
    api.advisorScreen({
      mode,
      minTurnover: minTurn,
      syariah: syariahOnly || undefined,
      undervalue: undervalueOnly || undefined,
      index: index || undefined,
    })
      .then(d => { if (alive) setData(d) })
      .catch(e => { if (alive) showToast?.(e.message, 'error') })
      .finally(() => { if (alive) setLoading(false) })
    return () => { alive = false }
  }, [mode, minTurn, syariahOnly, undervalueOnly, index, reloadKey, showToast])

  // Filter harga/trend di client — backend sudah handle likuiditas, syariah, indeks, undervalue.
  const results = (data?.results ?? []).filter(r =>
    (!maxPrice || r.close <= maxPrice) &&
    (!trendFilter || r.trend?.overall?.includes(trendFilter))
  )
  if (sortBy === 'proj') {
    results.sort((a, b) => projEdge(pickProj(b.calibration, horizon)) - projEdge(pickProj(a.calibration, horizon)))
  }

  return (
    <div className="p-4 sm:p-6 max-w-5xl mx-auto">
      {/* Header */}
      <div className="mb-5">
        <h1 className="text-xl font-medium flex items-center gap-2">Hari ini</h1>
        <p className="text-xs text-tv-muted mt-1">
          {data?.results?.[0]?.as_of && <b>Saran per close {data.results[0].as_of}. </b>}Saran ke semua saham: Tren naik = pola "tren naik belum pucuk" (tren pendek & menengah naik, harga 0–1,5 ATR di atas EMA20, RSI 50–65). Bukan peringkat saham terbaik — diurutkan menurut likuiditas, atau proyeksi terukur (Bullish% − Bearish%).
        </p>
      </div>

      {/* Controls */}
      <div className="flex flex-wrap items-center gap-2 mb-5">
        <div className="flex rounded-lg border border-tv-border overflow-hidden">
          {[['buy', 'Tren naik'], ['all', 'Semua']].map(([m, lbl]) => (
            <button key={m} onClick={() => setMode(m)}
              className={`px-3 py-1.5 text-xs font-semibold transition-colors ${mode === m ? 'bg-tv-blue/15 text-tv-blue' : 'text-tv-muted hover:text-tv-text'}`}>
              {lbl}
            </button>
          ))}
        </div>
        <Select label="Likuiditas" value={minTurn} onChange={setMinTurn} options={[[0, 'Semua'], [2, '≥ Rp2 M/hari'], [5, '≥ Rp5 M/hari'], [20, '≥ Rp20 M/hari']]} />
        <Select label="Harga" value={maxPrice} onChange={setMaxPrice} options={[[0, 'Semua'], [500, '≤500'], [1000, '≤1.000'], [2000, '≤2.000'], [5000, '≤5.000']]} />
        <Select label="Indeks" value={index} onChange={setIndex} strings options={[['', 'Semua'], ['lq45', 'LQ45'], ['idx30', 'IDX30']]} />
        <Select label="Tren" value={trendFilter} onChange={setTrendFilter} strings options={[['', 'Semua'], ['Bullish', 'Naik'], ['Bearish', 'Turun'], ['Sideways', 'Menyamping']]} />
        <Select label="Urutkan" value={sortBy} onChange={setSortBy} strings options={[['turnover', 'Likuiditas'], ['proj', 'Proyeksi terbaik']]} />
        <HorizonToggle value={horizon} onChange={setHorizon} />
        <button onClick={() => setSyariahOnly(s => !s)}
          className={`px-3 py-1.5 text-xs font-semibold rounded-lg border transition-colors ${syariahOnly ? 'bg-tv-green/15 text-tv-green border-tv-green/40' : 'text-tv-muted border-tv-border hover:text-tv-text'}`}>
          Syariah saja
        </button>
        <button onClick={() => setUndervalueOnly(s => !s)}
          title="PBV di bawah rata-rata 3 tahun + lolos saringan: listing >10 th, dividend yield ≥5%, rata-rata ROE >12%, laba selalu positif"
          className={`px-3 py-1.5 text-xs font-semibold rounded-lg border transition-colors ${undervalueOnly ? 'bg-tv-green/15 text-tv-green border-tv-green/40' : 'text-tv-muted border-tv-border hover:text-tv-text'}`}>
          Undervalue saja
        </button>
        <button onClick={() => setReloadKey(k => k + 1)} className="ml-auto px-3 py-1.5 text-xs rounded-lg bg-tv-bg border border-tv-border text-tv-muted hover:text-tv-blue hover:border-tv-blue/40 transition-colors">
          Muat ulang
        </button>
      </div>

      {index && data?.index_stale && (
        <div className="text-xs text-tv-yellow bg-tv-yellow/10 border border-tv-yellow/30 rounded-lg px-3 py-2 mb-3">
          <IconWarning size={14} className="inline -mt-0.5 mr-1" />Daftar IDX30/LQ45 berlaku s/d {data.index_until}. BEI sudah ganti periode, jadi filter ini mungkin sudah basi (edit handlers/indices.go).
        </div>
      )}

      {syariahOnly && data?.syariah_stale && (
        <div className="text-xs text-tv-yellow bg-tv-yellow/10 border border-tv-yellow/30 rounded-lg px-3 py-2 mb-3">
          <IconWarning size={14} className="inline -mt-0.5 mr-1" />Daftar syariah (DES OJK) berlaku s/d {data.syariah_until}. OJK sudah terbitkan periode baru, jadi label syariah mungkin sudah basi (edit handlers/syariah.go).
        </div>
      )}

      {data?.regime === 'down' && !loading && (
        <div className="text-xs text-tv-red bg-tv-red/10 border border-tv-red/30 rounded-lg px-3 py-2 mb-3">
          <IconWarning size={14} className="inline -mt-0.5 mr-1" />{REGIME_LABEL.down} (pasar sedang turun). Saran Tren naik tetap ditampilkan, tapi secara historis masuk di kondisi ini rata-rata <b>rugi</b> — lihat rekam jejak di ringkasan di bawah.
        </div>
      )}

      <VerdictSummary results={results} h={horizon} />

      {data?.breadth?.total > 0 && !loading && (
        <div className="mb-3">
          <div className="text-[11px] text-tv-muted">
            Lebar pasar: <span className="tabular-nums">{data.breadth.uptrend}</span> dari <span className="tabular-nums">{data.breadth.total}</span> saham tren menengah naik ({fmt.num(data.breadth.uptrend / data.breadth.total * 100, 0)}%) · <span className="tabular-nums">{data.breadth.above50}</span> di atas MA50
          </div>
          <div className="h-1 mt-1.5 rounded-full bg-tv-border overflow-hidden">
            <div className="h-full bg-tv-sub" style={{ width: `${data.breadth.uptrend / data.breadth.total * 100}%` }} />
          </div>
        </div>
      )}

      {/* Summary line */}
      {data && !loading && (
        <div className="text-[11px] text-tv-muted mb-4">
          {data.scanned} saham dipindai · <b className="text-tv-text">{results.length}</b> lolos {mode === 'buy' ? 'Tren naik' : 'filter'}{results.length !== data.matched ? ` (dari ${data.matched} sebelum filter)` : ''}
        </div>
      )}

      {/* Content */}
      {loading ? (
        <div className="flex items-center justify-center h-48 text-tv-muted">
          <div className="flex flex-col items-center gap-3">
            <div className="w-8 h-8 border-2 border-tv-border border-t-tv-blue rounded-full animate-spin" />
            <span className="text-sm">Memindai semua saham</span>
          </div>
        </div>
      ) : results.length ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {results.map(r => <Card key={r.symbol} r={r} onSelect={onSelectStock} />)}
        </div>
      ) : (
        <div className="text-center py-16 px-6">
          <div className="text-tv-text font-semibold mb-1">Belum ada saham tren naik yang lolos</div>
          <p className="text-xs text-tv-muted max-w-md mx-auto leading-relaxed">
            {mode !== 'buy'
              ? 'Tidak ada data. Coba turunkan filter likuiditas.'
              : 'Hari ini belum ada saham yang memenuhi keempat syarat Tren naik. Itu normal — polanya memang jarang. Lihat "Semua" untuk gambaran pasar.'}
          </p>
        </div>
      )}

      <p className="text-[10px] text-tv-muted text-center pt-6">
        Bukan ajakan beli/jual. Analisa probabilistik. Keputusan dan risikonya ada di tanganmu.
      </p>
    </div>
  )
}
