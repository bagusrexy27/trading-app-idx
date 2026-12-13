import { useState, useEffect, useLayoutEffect, useRef } from 'react'
import { gsap } from 'gsap'
import { Flip } from 'gsap/Flip'
import { api } from '../api'
import { fmt, REGIME_LABEL, REALISTIC_DOWN, signalLabel } from '../utils'
import UjiStatus from './UjiStatus'
import StockCard, { BADGE } from './StockCard'
import { tip } from '../glossary'
import LongTermList from './LongTermList'
import { IconWarning, IconSearch, IconChevronDown, IconCheck, IconReset, IconX, IconFilter } from './icons'

import { ScenarioBar, pickProj } from './Projection'

gsap.registerPlugin(Flip)
const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches


// ── Toolbar filter (tema fin-*, sama dengan kartu) ──
const CTRL = 'h-9 rounded-lg text-xs transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-fin-accent'

function Segmented({ value, onChange, options, label }) {
  return (
    // same look as the Semua / Tren naik buttons: separate bordered pills, the picked one solid blue with a check
    <div role="group" aria-label={label} className="inline-flex items-center gap-2">
      {options.map(([v, lbl]) => (
        <button key={v} onClick={() => onChange(v)} aria-pressed={value === v}
          className={`inline-flex items-center gap-1.5 px-3 border whitespace-nowrap transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-fin-accent ${CTRL} ${value === v ? 'bg-fin-accent border-fin-accent text-white font-medium' : 'bg-black/30 border-white/35 text-fin-sub hover:text-fin-text hover:border-white/60'}`}>
          {value === v && <IconCheck size={14} />}{lbl}
        </button>
      ))}
    </div>
  )
}

// Pil dropdown: native <select> transparan di atas pil, jadi keyboard & pembaca layar tetap jalan.
function ChipSelect({ label, value, onChange, options, def, strings = false, title }) {
  const active = value !== def
  const shown = options.find(([v]) => v === value)?.[1]
  return (
    <label title={title} className={`relative inline-flex items-center gap-1.5 px-3 border cursor-pointer ${CTRL} focus-within:ring-2 focus-within:ring-fin-accent ${active ? 'bg-fin-accent/15 border-fin-accent/50 text-fin-accent' : 'bg-black/30 border-white/35 text-fin-sub hover:text-fin-text hover:border-white/60'}`}>
      <span>{label}</span>
      <span className={`font-medium ${active ? '' : 'text-fin-text'}`}>{shown}</span>
      <IconChevronDown size={14} />
      <select value={value} onChange={e => onChange(strings ? e.target.value : Number(e.target.value))} aria-label={label}
        className="absolute inset-0 w-full h-full opacity-0 cursor-pointer [color-scheme:dark]">
        {options.map(([v, lbl]) => <option key={v} value={v} className="bg-fin-card text-fin-text">{lbl}</option>)}
      </select>
    </label>
  )
}

function ChipToggle({ on, onClick, title, children }) {
  return (
    <button onClick={onClick} aria-pressed={on} title={title}
      className={`inline-flex items-center gap-1.5 px-3 border ${CTRL} ${on ? 'bg-fin-up/15 border-fin-up/50 text-fin-up' : 'bg-black/30 border-white/35 text-fin-sub hover:text-fin-text hover:border-white/60'}`}>
      {on && <IconCheck size={14} />}{children}
    </button>
  )
}


// Rekam jejak & proyeksi hanya bergantung pada saran x kondisi IHSG, jadi ditampilkan
// sekali per saran (bukan di tiap kartu yang angkanya sama persis).
const VERDICT_ORDER = ['BUY', 'WAIT', 'SELL']
// summary = { BUY|WAIT|SELL: calibration } from the server, over every filtered stock (not just the loaded page)
function VerdictSummary({ summary, h }) {
  const rows = VERDICT_ORDER
    .filter(sig => summary?.[sig])
    .map(sig => ({ signal: sig, calibration: summary[sig] }))
  if (!rows.length) return null
  return (
    <div className="font-finsans text-tv-text rounded-2xl border border-tv-border p-4 mb-4 space-y-3">
      <div title={tip('tumpang')}>
        <div className="text-[11px] text-fin-label">Hasil andaian bila tetap masuk saat status ini muncul, setelah biaya</div>
        <div className="text-[10px] text-fin-sub mt-0.5">Trade tumpang tindih: satu saham bisa terhitung berkali-kali.</div>
      </div>
      {rows.map(r => {
        const c = r.calibration, p = pickProj(c, h)
        return (
          <div key={r.signal} className="grid grid-cols-1 lg:grid-cols-[8rem_1fr_1fr] gap-2 lg:gap-4 items-center text-xs">
            <span><span className={`rounded-md px-2 py-0.5 text-xs font-medium ${BADGE[r.signal] || BADGE.WAIT}`}>{signalLabel(r.signal)}</span></span>
            <div>
              <span className="font-finmono tabular-nums">{fmt.pct(c.avg_pnl_pct)}</span>
              <span className="text-fin-sub">/trade · target tercapai pada </span><span className="font-finmono tabular-nums">{fmt.num(c.win_rate, 0)}%</span><span className="text-fin-sub"> kasus</span>{' '}
              <span className="font-finmono text-[11px] text-fin-sub tabular-nums">n = {c.samples.toLocaleString('id-ID')}</span>
            </div>
            {p && (
              <div title={`Dari ${p.samples} kasus serupa, ${h} hari bursa kemudian. Ambang ±${fmt.num(p.threshold_pct, 1)}% sesuai gerak wajar saham ini. 8 dari 10 kasus: ${fmt.pct(p.band_pct[0])} s/d ${fmt.pct(p.band_pct[4])}.`}>
                <div className="text-[10px] text-fin-label mb-1">Proyeksi {h} hari{p.reliable ? '' : ' (sampel sedikit)'}</div>
                <ScenarioBar p={p} compact />
              </div>
            )}
          </div>
        )
      })}
    </div>
  )
}

const PAGE = 24
// Module-level: query -> { data, items }, so coming back to Hari ini shows the last list at once (then refreshes)
const screenMem = new Map()

// Cards per row on wide screens; smaller screens cap it so cards never get squeezed.
const COLS_KEY = 'hari-ini-cols'
const GRID = {
  1: 'grid-cols-1',
  2: 'grid-cols-1 lg:grid-cols-2',
  3: 'grid-cols-1 lg:grid-cols-2 xl:grid-cols-3',
  4: 'grid-cols-1 lg:grid-cols-2 xl:grid-cols-3 min-[1440px]:grid-cols-4',
}
const pageWidth = (cols) => (cols >= 3 ? 'max-w-[1600px]' : 'max-w-5xl')

function ColsPicker({ cols, setCols }) {
  return (
    <div className="inline-flex items-center gap-2 text-xs text-tv-muted" role="group" aria-label="Kartu per baris">
      <span>Kartu per baris</span>
      <div className="inline-flex rounded-lg border border-tv-border overflow-hidden">
        {[1, 2, 3, 4].map(n => (
          <button key={n} onClick={() => setCols(n)} aria-pressed={cols === n}
            className={`w-8 py-1.5 font-mono tabular-nums transition-colors ${cols === n ? 'bg-tv-hover text-tv-text' : 'text-tv-muted hover:text-tv-text'}`}>
            {n}
          </button>
        ))}
      </div>
    </div>
  )
}

export default function AdvisorScreen({ onSelectStock, showToast }) {
  const [category, setCategory] = useState('pendek') // 'pendek' | 'panjang'
  const [cols, setColsState] = useState(() => Number(localStorage.getItem(COLS_KEY)) || 2)
  const setCols = (n) => { setColsState(n); localStorage.setItem(COLS_KEY, String(n)) }
  return (
    <div>
      <div className={`px-4 sm:px-6 pt-4 sm:pt-6 mx-auto ${pageWidth(cols)}`}>
        <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex rounded-lg border border-tv-border overflow-hidden">
          {[['pendek', 'Jangka pendek'], ['panjang', 'Jangka panjang']].map(([c, lbl]) => (
            <button key={c} onClick={() => setCategory(c)}
              className={`px-3 py-1.5 text-xs font-semibold transition-colors ${category === c ? 'bg-tv-blue/15 text-tv-blue' : 'text-tv-muted hover:text-tv-text'}`}>
              {lbl}
            </button>
          ))}
        </div>
        {category === 'pendek' && <ColsPicker cols={cols} setCols={setCols} />}
        </div>
      </div>
      {category === 'pendek'
        ? <ShortTermScreen onSelectStock={onSelectStock} showToast={showToast} cols={cols} />
        : (
          <div className={`p-4 sm:p-6 mx-auto ${pageWidth(cols)}`}>
            <LongTermList onSelectStock={onSelectStock} grid={GRID[cols] ?? GRID[2]} />
          </div>
        )}
    </div>
  )
}

function ShortTermScreen({ onSelectStock, showToast, cols }) {
  const [mode, setMode]       = useState('all')
  const [minTurn, setMinTurn] = useState(0)
  const [syariahOnly, setSyariahOnly] = useState(false)
  const [undervalueOnly, setUndervalueOnly] = useState(false)
  const [index, setIndex] = useState('') // '' | 'idx30' | 'lq45'
  const [maxPrice, setMaxPrice]   = useState(0)   // 0 = semua
  const [trendFilter, setTrendFilter] = useState('') // '' | 'Bullish' | 'Bearish'
  const [horizon, setHorizon] = useState(20)
  const [sortBy, setSortBy]   = useState('turnover') // 'turnover' (backend) | 'proj'
  const [q, setQ]             = useState('') // cari kode, di client
  const [filterOpen, setFilterOpen] = useState(false)
  const [barOpen, setBarOpen] = useState(false) // collapsed = one round icon; click expands the bar
  const barRef = useRef(null)
  // Morph (GSAP Flip): one shell goes round icon <-> full pill. Snapshot the shell, flip the state, and the layout
  // effect animates width/height from the snapshot (scale:false, so the text never squashes); contents fade after.
  const shellRef = useRef(null), flipState = useRef(null), anim = useRef(null)
  const openBar = () => { flipState.current = Flip.getState(shellRef.current); setBarOpen(true) }
  const closeBar = () => {
    setFilterOpen(false)
    if (!barOpen) return
    anim.current?.kill()
    // contents leave first (right to left), then the pill shrinks back into the icon
    anim.current = gsap.to(shellRef.current.firstElementChild.children, {
      opacity: 0, y: 4, duration: reducedMotion() ? 0 : 0.15, ease: 'power2.in', stagger: { each: 0.02, from: 'end' },
      onComplete: () => { flipState.current = Flip.getState(shellRef.current); setBarOpen(false) },
    })
  }
  useLayoutEffect(() => {
    const state = flipState.current
    if (!state) return
    flipState.current = null
    anim.current?.kill()
    const still = reducedMotion()
    anim.current = Flip.from(state, {
      scale: false, simple: true,
      duration: still ? 0 : barOpen ? 0.9 : 0.6,
      ease: barOpen ? 'back.out(1.15)' : 'power3.inOut', // open: soft overshoot like a macOS spring; close: no bounce
    })
    const kids = shellRef.current.firstElementChild
    if (barOpen) gsap.from(kids.children, { opacity: 0, y: 6, duration: still ? 0 : 0.45, delay: still ? 0 : 0.3, stagger: 0.05, ease: 'power2.out' })
    else gsap.from(kids, { opacity: 0, scale: 0.6, duration: still ? 0 : 0.4, delay: still ? 0 : 0.35, ease: 'back.out(2)' })
  }, [barOpen])
  useEffect(() => {
    if (!barOpen) return
    // Esc closes the filter panel first, then the bar; a click outside closes both
    const onKey = (e) => { if (e.key === 'Escape') filterOpen ? setFilterOpen(false) : closeBar() }
    const onDown = (e) => { if (barRef.current && !barRef.current.contains(e.target)) closeBar() }
    document.addEventListener('keydown', onKey)
    document.addEventListener('mousedown', onDown)
    return () => { document.removeEventListener('keydown', onKey); document.removeEventListener('mousedown', onDown) }
  }, [barOpen, filterOpen])
  // Floating only once the summary area is behind us: `summaryEnd` marks the end of everything above the cards. While its
  // bottom is lower than the icon's top (viewport bottom - 68px) the bar stays in normal flow (static), i.e. at the very end
  // of the page, so it can never cover the summary. A short or empty list keeps it inline below the content, still reachable.
  const summaryEnd = useRef(null)
  const [floating, setFloating] = useState(false)
  const [reloadKey, setReloadKey] = useState(0)
  const [qDeb, setQDeb] = useState('')
  useEffect(() => { const t = setTimeout(() => setQDeb(q.trim().toUpperCase()), 250); return () => clearTimeout(t) }, [q])

  // Infinite scroll: every filter and the sort run on the server; we fetch PAGE rows, then the next page while the
  // end of the list is still ~2400px below the fold, so the cards are there before you reach them.
  const query = {
    mode, minTurnover: minTurn, syariah: syariahOnly || undefined, undervalue: undervalueOnly || undefined,
    index: index || undefined, q: qDeb || undefined, maxPrice: maxPrice || undefined, trend: trendFilter || undefined,
    sort: sortBy === 'proj' ? 'proj' : undefined, h: sortBy === 'proj' ? horizon : undefined,
  }
  const qkey = JSON.stringify(query)
  const [data, setData]       = useState(() => screenMem.get(qkey)?.data ?? null)
  const [items, setItems]     = useState(() => screenMem.get(qkey)?.items.slice(0, PAGE) ?? [])
  const [loading, setLoading] = useState(() => !screenMem.has(qkey))
  const [moreBusy, setMoreBusy] = useState(false)
  const live = useRef({ qkey, items, query })
  live.current = { qkey, items, query }

  useEffect(() => {
    let alive = true
    const mem = screenMem.get(qkey)
    if (mem) { setData(mem.data); setItems(mem.items.slice(0, PAGE)); setLoading(false) } // shown at once, refreshed below
    else setLoading(true) // keep the previous cards on screen (dimmed) until the new list lands
    api.advisorScreen({ ...query, offset: 0, limit: PAGE })
      .then(d => {
        if (!alive) return
        setData(d); setItems(d.results)
        screenMem.set(qkey, { data: d, items: d.results })
      })
      .catch(e => { if (alive) showToast?.(e.message, 'error') })
      .finally(() => { if (alive) setLoading(false) })
    return () => { alive = false }
  }, [qkey, reloadKey, showToast]) // eslint-disable-line react-hooks/exhaustive-deps

  const hasMore = !!data && items.length < data.matched
  const busy = useRef(false)
  const loadMore = () => {
    const { qkey: k, items: have, query: qy } = live.current
    if (busy.current || !hasMore) return
    busy.current = true; setMoreBusy(true)
    api.advisorScreen({ ...qy, offset: have.length, limit: PAGE })
      .then(d => {
        if (live.current.qkey !== k) return // filters changed meanwhile
        setItems(prev => {
          const seen = new Set(prev.map(r => r.symbol))
          const next = [...prev, ...d.results.filter(r => !seen.has(r.symbol))]
          screenMem.set(k, { data: screenMem.get(k)?.data ?? d, items: next })
          return next
        })
      })
      .catch(e => showToast?.(e.message, 'error'))
      .finally(() => { busy.current = false; setMoreBusy(false) })
  }
  const loadMoreRef = useRef(loadMore)
  loadMoreRef.current = loadMore
  const sentinelRef = useRef(null)
  useEffect(() => {
    const el = sentinelRef.current
    if (!el || !hasMore || loading || moreBusy) return
    // root = the app's scroll area (a nested scroller clips the sentinel, so a viewport rootMargin would never fire);
    // observe() fires once right away, so a short page keeps filling until the sentinel is out of range
    const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) loadMoreRef.current() },
      { root: el.closest('.overflow-auto'), rootMargin: '0px 0px 2400px 0px' })
    io.observe(el)
    return () => io.disconnect()
  }, [items.length, hasMore, loading, moreBusy, qkey])
  const results = items
  useEffect(() => {
    const el = summaryEnd.current
    const root = el?.closest('.overflow-auto')
    if (!el || !root) return
    let raf = 0
    const check = () => { raf = 0; setFloating(el.getBoundingClientRect().bottom <= root.getBoundingClientRect().bottom - 68) }
    const onScroll = () => { if (!raf) raf = requestAnimationFrame(check) }
    check()
    root.addEventListener('scroll', onScroll, { passive: true })
    window.addEventListener('resize', onScroll)
    return () => { root.removeEventListener('scroll', onScroll); window.removeEventListener('resize', onScroll); if (raf) cancelAnimationFrame(raf) }
  }, [data, loading, items.length, barOpen])
  const nActive = [minTurn !== 0, maxPrice !== 0, index !== '', trendFilter !== '', syariahOnly, undervalueOnly].filter(Boolean).length
  const resetFilters = () => {
    setMinTurn(0); setMaxPrice(0); setIndex(''); setTrendFilter(''); setSyariahOnly(false); setUndervalueOnly(false)
  }

  return (
    // min-h 100dvh: the bar's natural spot is always below the fold, so sticky keeps it pinned at the bottom even with few cards
    <div className={`p-4 sm:p-6 mx-auto min-h-[100dvh] flex flex-col ${pageWidth(cols)}`}>
      {/* Header */}
      <div className="mb-5">
        <h1 className="text-xl font-medium flex items-center gap-2">Hari ini</h1>
        <p className="text-xs text-tv-muted mt-1">
          {data?.results?.[0]?.as_of && <b>Saran per close {data.results[0].as_of}. </b>}Saran ke semua saham: Tren naik = pola "tren naik belum pucuk" (tren pendek & menengah naik, harga 0–1,5 ATR di atas EMA20, RSI 50–65). Bukan peringkat kualitas saham: diurutkan menurut keramaian transaksi, atau selisih perkiraan naik − turun.
        </p>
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

      {data?.regime === 'down' && (
        <div className="text-xs text-tv-red bg-tv-red/10 border border-tv-red/30 rounded-lg px-3 py-2 mb-3">
          <IconWarning size={14} className="inline -mt-0.5 mr-1" />{REGIME_LABEL.down} (pasar sedang turun). Saran Tren naik tetap ditampilkan, tapi secara historis masuk di kondisi ini rata-rata <b>rugi</b> {fmt.pct(REALISTIC_DOWN.pct)}/trade bila satu posisi per saham (riset {REALISTIC_DOWN.asOf}); rekam jejak di ringkasan bawah lebih ringan karena menghitung trade yang tumpang tindih.
        </div>
      )}

      <UjiStatus className="mb-3" />
      <VerdictSummary summary={data?.summary} h={horizon} />

      {data?.breadth?.total > 0 && (
        <div className="mb-3">
          <div className="text-[11px] text-tv-muted">
            Saham yang sedang naik: <span className="tabular-nums">{data.breadth.uptrend}</span> dari <span className="tabular-nums">{data.breadth.total}</span> saham tren menengah naik ({fmt.num(data.breadth.uptrend / data.breadth.total * 100, 0)}%) · <span className="tabular-nums">{data.breadth.above50}</span> di atas MA50
          </div>
          <div className="h-1 mt-1.5 rounded-full bg-tv-border overflow-hidden">
            <div className="h-full bg-tv-sub" style={{ width: `${data.breadth.uptrend / data.breadth.total * 100}%` }} />
          </div>
        </div>
      )}

      {/* Summary line */}
      {data && (
        <div className="text-[11px] text-tv-muted mb-4">
          {data.scanned} saham diperiksa, <b className="text-tv-text">{data.matched}</b> sesuai {mode === 'buy' ? 'Tren naik' : 'penyaring'}
          <div className="mt-0.5">{sortBy === 'proj'
            ? 'Diurutkan menurut selisih perkiraan naik − turun dari pola lama, bukan dari yang paling bagus.'
            : 'Diurutkan dari yang paling ramai diperdagangkan, bukan dari yang paling bagus.'}</div>
        </div>
      )}

      <div ref={summaryEnd} data-testid="summary-end" aria-hidden className="h-0" />
      {/* Content */}
      {loading && !results.length ? (
        <div key="spin" className="flex items-center justify-center h-48 text-tv-muted">
          <div className="flex flex-col items-center gap-3">
            <div className="w-8 h-8 border-2 border-tv-border border-t-tv-blue rounded-full animate-spin" />
            <span className="text-sm">Memindai semua saham</span>
          </div>
        </div>
      ) : results.length ? (
        <div key="grid" className={`grid gap-3 ${GRID[cols] ?? GRID[2]} transition-opacity ${loading ? 'opacity-50' : ''}`}>
          {results.map(r => <StockCard key={r.symbol} r={r} onSelect={onSelectStock} compact={cols >= 3} />)}
          {moreBusy && [0, 1].map(i => <div key={`sk${i}`} aria-hidden className="h-80 rounded-2xl bg-fin-grey/60 border border-tv-border animate-pulse" />)}
        </div>
      ) : (
        <div className="text-center py-16 px-6">
          <div className="text-tv-text font-semibold mb-1">{mode !== 'buy' ? 'Tidak ada saham yang lolos filter' : 'Belum ada saham tren naik yang lolos'}</div>
          <p className="text-xs text-tv-muted max-w-md mx-auto leading-relaxed">
            {mode !== 'buy'
              ? 'Longgarkan filter atau hapus pencarian kode.'
              : 'Hari ini belum ada saham yang memenuhi keempat syarat Tren naik. Itu normal — polanya memang jarang. Lihat "Semua" untuk gambaran pasar.'}
          </p>
        </div>
      )}

      <div ref={sentinelRef} aria-hidden className="h-px" />
      {/* only once data is in: before that it sat under the spinner and got pushed down (layout shift) */}
      {data && <p className="text-[10px] text-tv-muted text-center pt-6 pb-24">
        Bukan ajakan beli/jual. Analisa probabilistik. Keputusan dan risikonya ada di tanganmu.
      </p>}

      {/* Floating action bar: in-flow at the end + sticky bottom, so it floats over the cards while scrolling */}
      <div className={`${floating || barOpen ? 'sticky bottom-4' : ''} z-30 mt-auto flex justify-center pointer-events-none`}>
        <div ref={barRef} className="relative pointer-events-auto font-finsans [color-scheme:dark] max-w-full">
          {barOpen && filterOpen && (
            <div role="dialog" aria-label="Filter saham"
              className="fab-pop absolute bottom-full mb-2 left-1/2 -translate-x-1/2 w-[min(40rem,calc(100vw-2rem))] bg-black/30 backdrop-blur-xl backdrop-saturate-150 border border-white/15 rounded-xl p-4 space-y-3 text-fin-text shadow-[0_16px_40px_rgba(0,0,0,0.7)]">
              <div className="flex items-center justify-between">
                <span className="text-sm font-medium">Filter</span>
                <button onClick={() => setFilterOpen(false)} aria-label="Tutup filter" className="p-1 rounded-md text-fin-sub hover:text-fin-text"><IconX size={16} /></button>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <ChipSelect label="Likuiditas" value={minTurn} onChange={setMinTurn} def={0} options={[[0, 'Semua'], [2, '≥ Rp2 M/hari'], [5, '≥ Rp5 M/hari'], [20, '≥ Rp20 M/hari']]} />
                <ChipSelect label="Harga" value={maxPrice} onChange={setMaxPrice} def={0} options={[[0, 'Semua'], [500, '≤500'], [1000, '≤1.000'], [2000, '≤2.000'], [5000, '≤5.000']]} />
                <ChipSelect label="Indeks" value={index} onChange={setIndex} def="" strings options={[['', 'Semua'], ['lq45', 'LQ45'], ['idx30', 'IDX30']]} />
                <ChipSelect label="Tren" value={trendFilter} onChange={setTrendFilter} def="" strings options={[['', 'Semua'], ['Bullish', 'Naik'], ['Bearish', 'Turun'], ['Sideways', 'Menyamping']]} />
                <ChipToggle on={syariahOnly} onClick={() => setSyariahOnly(s => !s)}>Syariah</ChipToggle>
                <ChipToggle on={undervalueOnly} onClick={() => setUndervalueOnly(s => !s)}
                  title="PBV di bawah rata-rata 3 tahun + lolos 4 saringan: listing >10 th, dividend yield ≥5%, rata-rata ROE >12%, laba selalu positif. Bukan anjuran beli.">
                  Lolos saringan nilai
                </ChipToggle>
              </div>
              <div className="flex flex-wrap items-center gap-2 pt-3 border-t border-white/10">
                <span className="text-xs text-fin-label" title="Jangka waktu proyeksi (hari bursa)">Proyeksi</span>
                <Segmented label="Jangka proyeksi" value={horizon} onChange={setHorizon} options={[[5, '5 hari'], [10, '10 hari'], [20, '20 hari']]} />
                <ChipSelect label="Urutkan" value={sortBy} onChange={setSortBy} def="turnover" strings options={[['turnover', 'Likuiditas'], ['proj', 'Selisih perkiraan tertinggi']]} title="Persen kemungkinan naik dikurangi persen kemungkinan turun pada horizon terpilih, dari pola lama. Bukan anjuran beli." />
                {nActive > 0 && (
                  <button onClick={resetFilters} className={`ml-auto inline-flex items-center gap-1.5 px-3 text-fin-sub hover:text-fin-text ${CTRL}`}>
                    <IconX size={14} />Hapus filter ({nActive})
                  </button>
                )}
              </div>
            </div>
          )}
          {/* Shell is centred with overflow hidden: the fixed-width contents are revealed from the middle out as it grows */}
          <div ref={shellRef}
            className={`flex justify-center overflow-hidden rounded-[26px] bg-black/30 backdrop-blur-xl backdrop-saturate-150 ring-1 ring-inset ring-white/15 text-fin-text shadow-[0_16px_40px_rgba(0,0,0,0.7)] ${barOpen ? 'w-[min(52rem,calc(100vw-2rem))]' : 'w-[52px] h-[52px]'}`}>
            {barOpen ? (
              <div className="shrink-0 w-[min(52rem,calc(100vw-2rem))] flex flex-wrap sm:flex-nowrap items-center gap-2 p-2">
              <div role="group" aria-label="Saran" className="flex items-center gap-2">
                {[['all', 'Semua'], ['buy', 'Tren naik']].map(([v, lbl]) => (
                  <button key={v} onClick={() => setMode(v)} aria-pressed={mode === v}
                    className={`inline-flex items-center gap-1.5 px-3 border whitespace-nowrap ${CTRL} ${mode === v ? 'bg-fin-accent border-fin-accent text-white font-medium' : 'bg-black/30 border-white/35 text-fin-sub hover:text-fin-text hover:border-white/60'}`}>
                    {mode === v && <IconCheck size={14} />}{lbl}
                  </button>
                ))}
              </div>
              <div className={`relative order-last sm:order-none basis-full sm:basis-auto sm:flex-1 ${CTRL}`}>
                <IconSearch size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-fin-sub pointer-events-none" />
                <input value={q} onChange={e => setQ(e.target.value)} placeholder="Cari kode" aria-label="Cari kode saham"
                  className="w-full h-9 pl-8 pr-7 rounded-lg bg-black/25 border border-white/35 text-xs text-fin-text caret-fin-text placeholder:text-fin-sub focus:outline-none focus:border-fin-accent uppercase placeholder:normal-case" />
                {q && (
                  <button onClick={() => setQ('')} aria-label="Hapus pencarian" className="absolute right-1.5 top-1/2 -translate-y-1/2 p-1 text-fin-sub hover:text-fin-text">
                    <IconX size={14} />
                  </button>
                )}
              </div>
              <button onClick={() => setFilterOpen(o => !o)} aria-expanded={filterOpen} aria-label="Filter"
                className={`ml-auto sm:ml-0 inline-flex items-center gap-1.5 px-3 border ${CTRL} ${filterOpen || nActive > 0 ? 'bg-fin-accent/15 border-fin-accent/50 text-fin-accent' : 'bg-black/30 border-white/35 text-fin-text hover:border-white/60'}`}>
                <IconFilter size={16} /><span className="hidden sm:inline">Filter</span>
                {nActive > 0 && <span className="font-finmono tabular-nums">{nActive}</span>}
              </button>
              <button onClick={() => setReloadKey(k => k + 1)} aria-label="Muat ulang" title="Muat ulang"
                className={`w-9 inline-flex items-center justify-center border border-white/35 bg-black/30 text-fin-sub hover:text-fin-text hover:border-white/60 ${CTRL}`}>
                <IconReset size={16} className={loading ? 'animate-spin' : ''} />
              </button>
              <button onClick={closeBar} aria-label="Ciutkan bar" title="Ciutkan"
                className={`w-9 inline-flex items-center justify-center text-fin-sub hover:text-fin-text ${CTRL}`}>
                <IconX size={16} />
              </button>
            </div>
            ) : (
              <button onClick={openBar} aria-label="Buka cari dan filter" aria-expanded={false}
                className="relative shrink-0 w-[52px] h-[52px] rounded-full inline-flex items-center justify-center text-fin-text hover:bg-white/5 focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-fin-accent">
                <IconFilter size={20} />
                {(nActive > 0 || q || mode === 'buy') && <span className="absolute top-2.5 right-2.5 w-2 h-2 rounded-full bg-fin-accent ring-2 ring-fin-float" />}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
