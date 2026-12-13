import { useState, useEffect, useLayoutEffect, useMemo, useRef, useCallback } from 'react'
import { createChart, CandlestickSeries, LineSeries, HistogramSeries, LineStyle, CrosshairMode, PriceScaleMode, createSeriesMarkers } from 'lightweight-charts'
import { api } from '../api'
import { fmt, signalLabel } from '../utils'
import { KeyLevelsPrimitive, levelColor, levelText } from './chart/KeyLevelsPrimitive'
import { HorizonToggle, pickProj } from './Projection'
import { describeAdjustment, ADJ_EXPLAIN } from '../ujiMaju'
import { resample, ema, rsi, macd } from './chart/bars'
import { TrendLinePrimitive, DRAW_COLOR, DRAW_SELECTED } from './chart/TrendLinePrimitive'
import { loadDrawings, saveDrawings, addH, addT, removeAt, emptyDrawings, snapToOHLC, hitTest } from './chart/drawings'
import { IconFullscreen, IconExitFullscreen, IconMagnet, IconReset, IconHLine, IconTrendLine, IconTrash } from './icons'

// Batas atas proyeksi, dalam hari bursa. Panjang sebenarnya dihitung per saham
// dari jarak target dibagi ATR — kalau dipatok tetap, semua saham tampil dengan
// bentuk proyeksi yang sama persis.
const PROJ_MAX = 30
const PROJ_PLAN = '#26a69a'
const PROJ_CONE = '#787b86'

// Tanggal hari bursa berikutnya (lewati akhir pekan; libur bursa diabaikan —
// proyeksi ini soal jarak ke depan, bukan tanggal presisi).
const futureDates = (lastDate, n) => {
  const out = []
  const d = new Date(lastDate + 'T00:00:00Z')
  while (out.length < n) {
    d.setUTCDate(d.getUTCDate() + 1)
    const wd = d.getUTCDay()
    if (wd !== 0 && wd !== 6) out.push(d.toISOString().slice(0, 10))
  }
  return out
}

const RANGES = ['1W', '1M', '3M', '6M', '1Y', '3Y', 'All']
const RANGE_DAYS = { '1W': 5, '1M': 22, '3M': 66, '6M': 132, '1Y': 252, '3Y': 756, 'All': 9999 }

// Timeframe: candle harian dirangkum di browser jadi mingguan / bulanan.
const TFS = [['D', 'D', 1], ['W', 'W', 5], ['M', 'M', 21]] // [key, label, hari bursa per bar]
const PANE_H = 110 // tinggi panel RSI / MACD

const UP = '#26a69a', DOWN = '#ef5350'

// param.time bisa berupa string 'YYYY-MM-DD' atau BusinessDay {year,month,day}
const timeToDate = t => typeof t === 'string'
  ? t
  : `${t.year}-${String(t.month).padStart(2, '0')}-${String(t.day).padStart(2, '0')}`

const SHORTCUTS = [
  ['F', 'Layar penuh'],
  ['← →', 'Geser 10 bar'],
  ['+  −', 'Perbesar / perkecil'],
  ['Alt R', 'Reset tampilan'],
  ['D W M', 'Timeframe harian / mingguan / bulanan'],
  ['Del', 'Hapus gambar terpilih'],
  ['Esc', 'Batalkan alat / keluar layar penuh'],
]

const isTyping = t => t && (/^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) || t.isContentEditable)

function Kbd({ children }) {
  return <kbd className="px-1.5 py-0.5 rounded-[4px] border border-tv-border bg-tv-bg font-mono text-[10px] leading-none text-tv-text whitespace-nowrap">{children}</kbd>
}

function IconBtn({ title, active, onClick, disabled, className = '', children }) {
  return (
    <button type="button" onClick={onClick} disabled={disabled} title={title} aria-label={title}
      aria-pressed={active == null ? undefined : !!active}
      className={`w-8 h-8 inline-flex items-center justify-center rounded-md border transition-colors disabled:opacity-30 disabled:pointer-events-none ${className}
        ${active ? 'bg-tv-hover text-tv-text border-tv-border' : 'border-transparent text-tv-muted hover:text-tv-text hover:bg-tv-hover'}`}>
      {children}
    </button>
  )
}

const EMA_DEFS = [
  { n: 10, color: '#ffc107', dashed: false },
  { n: 20, color: '#7aa2f7', dashed: false },
  { n: 50, color: '#c678dd', dashed: true },
]

export default function ChartTab({ data, symbol, showToast, compact = false }) {
  const [range, setRange] = useState('3M')
  const [showLevels, setShowLevels] = useState(false)
  const [allLevels, setAllLevels] = useState(false) // chart: false = hanya R1 & S1 terdekat
  const [levels, setLevels] = useState(null)     // respons /levels: { date, close, atr, levels[] }
  const [showProj, setShowProj] = useState(false)
  const [proj, setProj] = useState(null)         // Decision dari API (entry/stop/TP) + calibration
  const [projH, setProjH] = useState(20)         // horizon kerucut terukur (hari bursa)
  // Indicator visibility toggles — klik legend untuk on/off
  const [showEma, setShowEma] = useState({ 10: true, 20: true, 50: true })
  const [showVol,   setShowVol]   = useState(true)
  const [tf, setTf]           = useState('D')
  const [showRsi, setShowRsi] = useState(false)
  const [showMacd, setShowMacd] = useState(false)
  const [logScale, setLogScale] = useState(false)
  const { prices } = data
  const adjustments = data.adjustments
  const [showAdj, setShowAdj] = useState(false)
  const markersRef = useRef(null)

  // ── Navigasi + alat gambar ──────────────────────────────────────────
  const wrapRef = useRef(null)                  // blok yang masuk layar penuh
  const [fs, setFs] = useState(false)
  const [magnet, setMagnet] = useState(true)
  const [helpOpen, setHelpOpen] = useState(false)
  const [tool, setTool] = useState(null)        // null | 'h' | 't'
  const [dr, setDr] = useState(() => loadDrawings(symbol))
  const [sel, setSel] = useState(null)          // { kind: 'h'|'t', i }
  const [undo, setUndo] = useState(null)        // { dr } gambar yang baru dihapus semua, 8 detik
  const undoTimer = useRef(null)
  useEffect(() => () => clearTimeout(undoTimer.current), [])
  const trendRef = useRef(null)                 // TrendLinePrimitive
  const hLinesRef = useRef([])                  // price line garis horizontal
  const pendRef = useRef(null)                  // titik pertama garis tren {t, p}
  const live = useRef({})                       // state terbaru untuk handler chart yang dipasang sekali
  const showEmaRef = useRef(showEma)
  showEmaRef.current = showEma
  live.current = { tool, dr, sel, magnet, daily: tf === 'D', symbol }
  // Bar yang digambar (D/W/M) + EMA-nya. Proyeksi berbasis
  // tanggal harian, jadi hanya aktif di timeframe harian.
  const bars  = useMemo(() => resample(prices, tf), [prices, tf])
  const emas = useMemo(() => EMA_DEFS.map(d => ema(bars, d.n)), [bars])
  const daily = tf === 'D'
  useEffect(() => { if (!daily) setShowProj(false) }, [daily])

  useEffect(() => { setProj(null); setShowProj(false); setLevels(null); setShowLevels(false) }, [symbol])

  // Rencana trade untuk proyeksi — sumbernya Saran, sama dengan tab Saran
  useEffect(() => {
    if (!showProj || proj || !symbol) return
    let alive = true
    api.analysis.decision(symbol)
      .then(r => { if (alive) setProj({ ...r.decision, calibration: r.calibration }) })
      .catch(() => { if (alive) setShowProj(false) })
    return () => { alive = false }
  }, [showProj, proj, symbol])

  // ATR(14) dihitung dari prices yang sudah ada — tidak perlu request tambahan.
  const atr14 = useMemo(() => {
    if (prices.length < 15) return 0
    let sum = 0
    for (let i = prices.length - 14; i < prices.length; i++) {
      const p = prices[i], q = prices[i - 1]
      sum += Math.max(p.high - p.low, Math.abs(p.high - q.close), Math.abs(p.low - q.close))
    }
    return sum / 14
  }, [prices])

  // Garis S/R otomatis — dihitung backend dari data harian (analysis.KeyLevels).
  // Diambil ulang saat data harga berubah (update intraday) selama toggle aktif.
  const lastDate = prices.length ? prices[prices.length - 1].date : ''
  useEffect(() => {
    if (!showLevels || !symbol) return
    if (levels && levels.date === lastDate) return
    let alive = true
    api.analysis.levels(symbol)
      .then(r => { if (alive) setLevels(r) })
      .catch(e => { if (alive) { setShowLevels(false); showToast?.(e.message, 'error') } })
    return () => { alive = false }
  }, [showLevels, levels, symbol, lastDate, showToast])

  // sliced hanya untuk RangeStats + bar count — chart memuat SEMUA data,
  // range selector cuma menggeser visible window (bisa pan mundur ke histori)
  const sliced = useMemo(() => prices.slice(-RANGE_DAYS[range]), [prices, range])

  const containerRef = useRef(null)   // div chart
  const legendRef    = useRef(null)   // legend OHLC kiri atas (ala TradingView)
  const legendCtxRef = useRef({})     // { symbol, tf, last } — dibaca handler crosshair
  const paneSeriesRef = useRef([])    // seri RSI/MACD di panel bawah
  const chartRef     = useRef(null)
  const candleRef    = useRef(null)
  const emaRefs      = useRef([])     // seri EMA10/20/50
  const volRef       = useRef(null)
  const barMapRef    = useRef({})     // date → bar (untuk legend)
  const lvlPrimRef   = useRef(null)
  const lvlLinesRef  = useRef([])
  const planRef      = useRef(null)   // garis rencana: close → entry → TP1 → TP2
  const coneUpRef    = useRef(null)   // kerucut terukur: p90 / p10 (8 dari 10 kasus)
  const coneLoRef    = useRef(null)
  const coneInUpRef  = useRef(null)   // p75 / p25 (separuh kasus)
  const coneInLoRef  = useRef(null)
  const coneMidRef   = useRef(null)   // median
  const stopLineRef  = useRef(null)

  // ── Create chart once ────────────────────────────────────────────────
  useEffect(() => {
    const el = containerRef.current
    if (!el) return
    const chart = createChart(el, {
      autoSize: true,
      layout: {
        background: { color: 'transparent' },
        textColor: '#787b86',
        fontSize: 10,
        fontFamily: 'Inter, sans-serif',
        attributionLogo: false,
      },
      grid: {
        vertLines: { visible: false },
        horzLines: { color: '#ededed10', style: LineStyle.Dashed },
      },
      crosshair: {
        mode: CrosshairMode.Magnet,
        vertLine: { color: '#787b86', width: 1, style: LineStyle.Dashed, labelBackgroundColor: '#232325' },
        horzLine: { color: '#787b86', width: 1, style: LineStyle.Dashed, labelBackgroundColor: '#232325' },
      },
      rightPriceScale: { borderVisible: false, scaleMargins: { top: 0.05, bottom: 0.28 } },
      // rightOffset: ruang kosong di kanan candle terakhir, tempat kerucut proyeksi memanjang
      timeScale: { borderVisible: false, rightOffset: 12, minBarSpacing: 0.5 },
      // The compact chart sits inside the page's scroll flow, so it must not
      // swallow the wheel or a vertical swipe — that would trap the user's
      // scroll on the chart. Zoom/pan there via the time/price axis or a
      // horizontal drag instead.
      // handleScroll matters as much as handleScale: lightweight-charts
      // preventDefault()s a wheel event as soon as EITHER axis is handled, so a
      // trackpad's slightly-diagonal scroll (deltaX !== 0) is eaten unless
      // handleScroll.mouseWheel is off too; vertTouchDrag does the same on touch.
      handleScale: { mouseWheel: !compact },
      handleScroll: { mouseWheel: !compact, vertTouchDrag: !compact },
    })

    // Format Rupiah per seri harga (bukan localization.priceFormatter di level
    // chart — itu ikut menimpa angka RSI/MACD di panel bawah).
    const idr = { type: 'custom', minMove: 1, formatter: v => fmt.price(Math.round(v)) }
    const candle = chart.addSeries(CandlestickSeries, {
      priceFormat: idr,
      upColor: UP, downColor: DOWN,
      wickUpColor: UP, wickDownColor: DOWN,
      borderVisible: false,
    })
    const emaSeries = EMA_DEFS.map(d => chart.addSeries(LineSeries, {
      color: d.color, lineWidth: 2, lineStyle: d.dashed ? LineStyle.Dashed : LineStyle.Solid,
      priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false, priceFormat: idr,
    }))
    const vol = chart.addSeries(HistogramSeries, {
      priceScaleId: 'vol',
      priceFormat: { type: 'volume' },
      priceLineVisible: false, lastValueVisible: false,
    })
    chart.priceScale('vol').applyOptions({ scaleMargins: { top: 0.8, bottom: 0 }, visible: false })

    const lvlPrim = new KeyLevelsPrimitive()
    candle.attachPrimitive(lvlPrim)
    lvlPrimRef.current = lvlPrim
    const trendPrim = new TrendLinePrimitive()
    candle.attachPrimitive(trendPrim)
    trendRef.current = trendPrim

    // Proyeksi ke depan. Seri ini memakai tanggal setelah bar terakhir, jadi
    // sumbu waktu ikut memanjang ke kanan dengan sendirinya.
    const plan = chart.addSeries(LineSeries, {
      color: PROJ_PLAN, lineWidth: 2, lineStyle: LineStyle.Dashed,
      priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false, priceFormat: idr,
    })
    const coneUp = chart.addSeries(LineSeries, {
      color: PROJ_CONE + '80', lineWidth: 1, lineStyle: LineStyle.Dotted,
      priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false, priceFormat: idr,
    })
    const coneLo = chart.addSeries(LineSeries, {
      color: PROJ_CONE + '80', lineWidth: 1, lineStyle: LineStyle.Dotted,
      priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false, priceFormat: idr,
    })
    const coneLine = (alpha, style) => chart.addSeries(LineSeries, {
      color: PROJ_CONE + alpha, lineWidth: 1, lineStyle: style,
      priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false, priceFormat: idr,
    })
    planRef.current     = plan
    coneUpRef.current   = coneUp
    coneLoRef.current   = coneLo
    coneInUpRef.current = coneLine('c0', LineStyle.Solid)
    coneInLoRef.current = coneLine('c0', LineStyle.Solid)
    coneMidRef.current  = coneLine('ff', LineStyle.LargeDashed)

    // ── Legend OHLC kiri atas: bar di bawah kursor, atau bar terakhir ──
    const onMove = (param) => {
      const d = (param.time && barMapRef.current[timeToDate(param.time)]) || legendCtxRef.current.last
      renderLegend(d, param.time ? emaSeries.map(x => param.seriesData.get(x)?.value) : undefined)
    }
    chart.subscribeCrosshairMove(onMove)

    // Preview garis tren: dari titik pertama ke kursor
    const onPreview = (param) => {
      const pend = pendRef.current
      if (!pend) return
      const pv = { t1: pend.t, p1: pend.p }
      if (param.time && param.point) { pv.t2 = timeToDate(param.time); pv.p2 = candle.coordinateToPrice(param.point.y) }
      trendPrim.setPreview(pv)
    }
    chart.subscribeCrosshairMove(onPreview)

    // Klik: pasang gambar (alat aktif) atau pilih gambar terdekat (tanpa alat)
    const handleClick = (param) => {
      const L = live.current
      if (!param.point) return
      const price0 = candle.coordinateToPrice(param.point.y)
      if (price0 == null) return
      const date = param.time ? timeToDate(param.time) : null
      const snap = () => L.magnet ? snapToOHLC(price0, barMapRef.current[date]) : price0
      if (L.tool === 'h') {
        editRef.current(d => addH(d, Math.round(snap())))
        setTool(null)
      } else if (L.tool === 't') {
        if (!date || !L.daily) return
        const p = Math.round(snap())
        const pend = pendRef.current
        if (!pend) { pendRef.current = { t: date, p }; trendPrim.setPreview({ t1: date, p1: p }); return }
        if (pend.t === date) return
        editRef.current(d => addT(d, pend.t, pend.p, date, p))
        pendRef.current = null; trendPrim.setPreview(null)
        setTool(null)
      } else {
        const ts = chart.timeScale()
        setSel(hitTest(L.dr, param.point.x, param.point.y, { x: t => ts.timeToCoordinate(t), y: p => candle.priceToCoordinate(p) }, L.daily))
      }
    }
    // The trend tool reads clicks from the DOM, not chart.subscribeClick:
    // lightweight-charts 5.2 treats a 2nd click within 500 ms as a double-click
    // candidate and, when it lands > 5 px from the first, fires neither click
    // nor dblclick — so a quick second point was lost.
    const onClick = (param) => { if (live.current.tool !== 't') handleClick(param) }
    chart.subscribeClick(onClick)
    let down = null
    const onDown = (e) => { down = { x: e.clientX, y: e.clientY } }
    const onDomClick = (e) => {
      if (live.current.tool !== 't' || !down) return
      if (Math.abs(e.clientX - down.x) + Math.abs(e.clientY - down.y) > 5) return // a drag/pan, not a click
      const r = el.getBoundingClientRect()
      const x = e.clientX - r.left, y = e.clientY - r.top
      if (y > chart.panes()[0].getHeight()) return // RSI/MACD pane
      handleClick({ point: { x, y }, time: chart.timeScale().coordinateToTime(x) })
    }
    el.addEventListener('pointerdown', onDown)
    el.addEventListener('click', onDomClick)

    chartRef.current  = chart
    candleRef.current = candle
    emaRefs.current   = emaSeries
    volRef.current    = vol
    return () => {
      chart.unsubscribeCrosshairMove(onMove)
      chart.unsubscribeCrosshairMove(onPreview)
      chart.unsubscribeClick(onClick)
      el.removeEventListener('pointerdown', onDown)
      el.removeEventListener('click', onDomClick)
      candle.detachPrimitive(trendPrim)
      trendRef.current = null
      hLinesRef.current = []
      candle.detachPrimitive(lvlPrim)
      lvlPrimRef.current = null
      lvlLinesRef.current = []
      markersRef.current = null
      chart.remove()
      chartRef.current = null
    }
  }, [])

  // ── Gambar: simpan per saham, pulihkan saat ganti saham ──────────────
  const editRef = useRef(null)
  editRef.current = fn => {
    const next = fn(live.current.dr)
    live.current.dr = next
    setDr(next)
    saveDrawings(symbol, next)
  }
  const firstSym = useRef(symbol)
  useEffect(() => {
    if (firstSym.current === symbol) return // render pertama sudah memuat
    firstSym.current = symbol
    setDr(loadDrawings(symbol)); setSel(null); setTool(null); setUndo(null)
  }, [symbol])

  // Gambar → chart. Garis horizontal = price line; garis tren hanya di timeframe harian
  // (koordinatnya tanggal harian).
  useEffect(() => {
    const candle = candleRef.current, trend = trendRef.current
    if (!candle || !trend) return
    hLinesRef.current.forEach(l => candle.removePriceLine(l))
    hLinesRef.current = dr.h.map((l, i) => {
      const on = sel?.kind === 'h' && sel.i === i
      return candle.createPriceLine({
        price: l.price, color: on ? DRAW_SELECTED : DRAW_COLOR, lineWidth: on ? 2 : 1,
        lineStyle: LineStyle.Solid, axisLabelVisible: true, title: fmt.price(l.price),
      })
    })
    trend.setLines(daily ? dr.t : [], sel?.kind === 't' ? sel.i : null)
  }, [dr, sel, daily])

  // Ganti alat → batalkan garis tren yang setengah jadi, lepas pilihan
  useEffect(() => {
    pendRef.current = null
    trendRef.current?.setPreview(null)
    if (tool) setSel(null)
  }, [tool, tf])

  // Magnet
  useEffect(() => {
    chartRef.current?.applyOptions({ crosshair: { mode: magnet ? CrosshairMode.Magnet : CrosshairMode.Normal } })
  }, [magnet])

  // Layar penuh: state mengikuti fullscreenchange; ukuran chart diukur sinkron
  // (di sebagian browser embedded rAF/ResizeObserver tidak jalan).
  useEffect(() => {
    const on = () => setFs(document.fullscreenElement === wrapRef.current)
    document.addEventListener('fullscreenchange', on)
    return () => document.removeEventListener('fullscreenchange', on)
  }, [])
  useLayoutEffect(() => {
    const c = chartRef.current, el = containerRef.current
    if (c && el) c.resize(el.clientWidth, el.clientHeight)
  }, [fs])

  // Popover "?" tutup kalau klik di luar
  useEffect(() => {
    if (!helpOpen) return
    const close = e => { if (!e.target.closest?.('[data-help]')) setHelpOpen(false) }
    document.addEventListener('mousedown', close)
    return () => document.removeEventListener('mousedown', close)
  }, [helpOpen])

  const toggleFs = () => {
    if (document.fullscreenElement) document.exitFullscreen?.()
    else wrapRef.current?.requestFullscreen?.().catch(() => {})
  }
  const resetView = () => {
    chartRef.current?.priceScale('right').applyOptions({ autoScale: true })
    applyRange(range)
  }
  const shiftRange = (barsDx, zoom = 1) => {
    const ts = chartRef.current?.timeScale(), r = ts?.getVisibleLogicalRange()
    if (!r) return
    const w = Math.max((r.to - r.from) * zoom, 5)
    ts.setVisibleLogicalRange({ from: r.to - w + barsDx, to: r.to + barsDx })
  }
  const removeSel = () => { if (sel) { editRef.current(d => removeAt(d, sel.kind, sel.i)); setSel(null) } }
  const onKeyDown = e => {
    if (isTyping(e.target) || e.ctrlKey || e.metaKey) return
    const k = e.key
    let used = true
    if (e.altKey) { if (e.code === 'KeyR') resetView(); else used = false }
    else if (k === 'ArrowLeft') shiftRange(-10)
    else if (k === 'ArrowRight') shiftRange(10)
    else if (k === '+' || k === '=') shiftRange(0, 0.8)
    else if (k === '-' || k === '_') shiftRange(0, 1.25)
    else if (k === 'f' || k === 'F') toggleFs()
    else if (k === 'd' || k === 'D') setTf('D')
    else if (k === 'w' || k === 'W') setTf('W')
    else if (k === 'm' || k === 'M') setTf('M')
    else if (k === 'Delete' || k === 'Backspace') removeSel()
    else if (k === 'Escape') { setTool(null); setSel(null); setHelpOpen(false) }
    else used = false
    if (used) e.preventDefault()
  }

  // ── Visible window mengikuti range selector ──────────────────────────
  const perBar = TFS.find(t => t[0] === tf)[2]
  const applyRange = useCallback((r) => {
    const chart = chartRef.current
    if (!chart || !bars.length) return
    const ts = chart.timeScale()
    if (r === 'All') { ts.fitContent(); return }
    const n = Math.min(Math.max(Math.ceil(RANGE_DAYS[r] / perBar), 2), bars.length)
    ts.setVisibleLogicalRange({ from: bars.length - n - 0.5, to: bars.length + 2 })
  }, [bars.length, perBar])

  // ── Set data saat prices/EMA berubah ─────────────────────────────────
  useEffect(() => {
    const candle = candleRef.current
    if (!candle || !bars.length) return
    barMapRef.current = Object.fromEntries(bars.map(p => [p.date, p]))
    candle.setData(bars.map(p => ({ time: p.date, open: p.open, high: p.high, low: p.low, close: p.close })))
    // Penanda tanggal penyesuaian harga — hanya di timeframe harian
    const mk = (tf === 'D' && adjustments?.length ? adjustments : [])
      .filter(a => barMapRef.current[a.date])
      .map(a => ({ time: a.date, position: 'aboveBar', color: '#ffc107', shape: 'arrowDown', text: 'Disesuaikan' }))
    if (!markersRef.current) markersRef.current = createSeriesMarkers(candle, mk)
    else markersRef.current.setMarkers(mk)
    emaRefs.current.forEach((sr, i) => sr.setData(emas[i]))
    volRef.current.setData(bars.map(p => ({
      time: p.date, value: p.volume,
      color: p.close >= p.open ? UP + '55' : DOWN + '55',
    })))
    const last = bars[bars.length - 1]
    legendCtxRef.current = { symbol, tf, last, emaLast: emas.map(e => e[e.length - 1]?.value) }
    renderLegend(last)
    applyRange(range)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bars, emas, adjustments])

  // ── Panel bawah: RSI(14) & MACD(12,26,9) dari bar yang tampil ─────────
  useEffect(() => {
    const chart = chartRef.current
    if (!chart) return
    paneSeriesRef.current.forEach(x => chart.removeSeries(x))
    paneSeriesRef.current = []
    while (chart.panes().length > 1) chart.removePane(chart.panes().length - 1)
    const quiet = { priceLineVisible: false, lastValueVisible: true, crosshairMarkerVisible: false }
    // formatter sendiri: localization.priceFormatter (Rupiah) membulatkan & memberi titik ribuan
    const fmt1 = { type: 'custom', minMove: 0.01, formatter: v => fmt.num(v, 1) }
    let pane = 0
    if (showRsi) {
      pane++
      const r = chart.addSeries(LineSeries, { ...quiet, color: '#7aa2f7', lineWidth: 1.5, priceFormat: fmt1 }, pane)
      r.setData(rsi(bars))
      r.createPriceLine({ price: 70, color: '#ef535080', lineStyle: LineStyle.Dashed, lineWidth: 1, axisLabelVisible: false, title: '70' })
      r.createPriceLine({ price: 30, color: '#26a69a80', lineStyle: LineStyle.Dashed, lineWidth: 1, axisLabelVisible: false, title: '30' })
      paneSeriesRef.current.push(r)
    }
    if (showMacd) {
      pane++
      const m = macd(bars)
      const h = chart.addSeries(HistogramSeries, { ...quiet, lastValueVisible: false, priceFormat: fmt1 }, pane)
      h.setData(m.hist.map(p => ({ ...p, color: p.value >= 0 ? UP + '88' : DOWN + '88' })))
      const ml = chart.addSeries(LineSeries, { ...quiet, color: '#2196f3', lineWidth: 1.5, priceFormat: fmt1 }, pane)
      ml.setData(m.macd)
      const sl = chart.addSeries(LineSeries, { ...quiet, color: '#ffc107', lineWidth: 1.5, priceFormat: fmt1 }, pane)
      sl.setData(m.signal)
      paneSeriesRef.current.push(h, ml, sl)
    }
    // tinggi relatif: chart harga ±3× tiap panel (container ikut bertambah PANE_H per panel)
    chart.panes().forEach((p, i) => p.setStretchFactor(i === 0 ? 3 : 1))
  }, [showRsi, showMacd, bars])

  useEffect(() => {
    chartRef.current?.priceScale('right').applyOptions({ mode: logScale ? PriceScaleMode.Logarithmic : PriceScaleMode.Normal })
  }, [logScale])

  useEffect(() => { applyRange(range) }, [range, applyRange])

  // ── Indicator visibility toggles ─────────────────────────────────────
  useEffect(() => { EMA_DEFS.forEach((d, i) => emaRefs.current[i]?.applyOptions({ visible: showEma[d.n] })); renderLegend(legendCtxRef.current.last) }, [showEma])
  useEffect(() => { volRef.current?.applyOptions({ visible: showVol }) },     [showVol])

  // ── Garis S/R otomatis: price line (label di sumbu) + zona/teks (primitive) ──
  useEffect(() => {
    const candle = candleRef.current
    if (!candle) return
    lvlLinesRef.current.forEach(l => candle.removePriceLine(l))
    lvlLinesRef.current = []
    const list = showLevels && levels ? (allLevels ? levels.levels : nearestLevels(levels.levels, levels.close)) : null
    if (list) {
      lvlLinesRef.current = list.map(l => candle.createPriceLine({
        price: l.price,
        color: levelColor(l),
        lineWidth: l.kind === 'trigger' || l.kind === 'low52' ? 2 : 1,
        lineStyle: l.kind === 'swing' ? LineStyle.Dotted : LineStyle.Solid,
        axisLabelVisible: true,
        title: l.name,
      }))
    }
    lvlPrimRef.current?.updateLevels(list)
  }, [showLevels, levels, allLevels])

  // ── Proyeksi: jalur rencana + kerucut ATR ────────────────────────────
  useEffect(() => {
    const plan = planRef.current, up = coneUpRef.current, lo = coneLoRef.current
    const cones = [lo, coneInLoRef.current, coneMidRef.current, coneInUpRef.current, up] // p10 … p90
    const candle = candleRef.current
    if (!plan || cones.some(c => !c) || !candle) return

    if (stopLineRef.current) {
      candle.removePriceLine(stopLineRef.current)
      stopLineRef.current = null
    }
    if (!showProj || !proj || !prices.length) {
      plan.setData([]); cones.forEach(c => c.setData([]))
      return
    }

    const last  = prices[prices.length - 1]
    const tp    = proj.take_profit ?? []
    const entry = proj.entry_zone?.ideal || last.close // 0 for Tren turun (no plan)

    // Jarak ditempuh dalam satuan "berapa hari gerak rata-rata" = jarak / ATR.
    // Target yang jauh relatif volatilitasnya butuh lebih banyak bar, jadi tiap
    // saham dapat bentuk proyeksi sendiri, bukan zigzag seragam.
    const barsFor = (from, to) =>
      atr14 > 0 ? Math.max(1, Math.round(Math.abs(to - from) / atr14)) : 3

    const entryBar = Math.min(PROJ_MAX - 2, barsFor(last.close, entry))
    const tp1Bar = tp[0] ? Math.min(PROJ_MAX - 1, entryBar + barsFor(entry, tp[0].price)) : 0
    const tp2Bar = tp[1] ? Math.min(PROJ_MAX, tp1Bar + barsFor(tp[0].price, tp[1].price)) : 0

    const pr = pickProj(proj.calibration, projH)
    const horizon = Math.max(entryBar, tp1Bar, tp2Bar) + 1
    const fut = futureDates(last.date, Math.max(horizon, pr ? projH : 0))
    const at = b => fut[Math.min(b, fut.length) - 1]

    // Jalur rencana: harga sekarang → entry → TP1 → TP2 (yang tersedia saja).
    const pts = [{ time: last.date, value: last.close }, { time: at(entryBar), value: entry }]
    if (tp[0] && tp1Bar > entryBar) pts.push({ time: at(tp1Bar), value: tp[0].price })
    if (tp[1] && tp2Bar > tp1Bar)   pts.push({ time: at(tp2Bar), value: tp[1].price })
    plan.setData(tp.length ? pts : []) // Tren turun: no plan path, the measured cone still shows

    // Kerucut terukur: persentil hasil kasus historis serupa di hari ke-projH,
    // ditarik mundur ke hari ke-t dengan akar waktu (ketidakpastian menumpuk
    // seperti √t, bukan linear). Tanpa data kalibrasi → kerucut tidak digambar.
    cones.forEach((c, q) => {
      if (!pr) { c.setData([]); return }
      c.setData([{ time: last.date, value: last.close }, ...fut.slice(0, projH).map((d, i) => ({
        time: d,
        value: Math.max(1, last.close * (1 + pr.band_pct[q] / 100 * Math.sqrt((i + 1) / projH))),
      }))])
    })

    if (proj.stop_loss) {
      stopLineRef.current = candle.createPriceLine({
        price: proj.stop_loss,
        color: DOWN, lineWidth: 1, lineStyle: LineStyle.Dashed,
        axisLabelVisible: true, title: 'Stop',
      })
    }
  }, [showProj, proj, projH, prices, atr14])

  // Legend ditulis langsung ke DOM (dipanggil tiap gerak kursor — tanpa re-render React)
  function renderLegend(d, emaVals) {
    const el = legendRef.current
    if (!el || !d) return
    const { symbol: sym, tf: t, emaLast } = legendCtxRef.current
    const ev = emaVals ?? emaLast ?? []
    const clr = d.close >= d.open ? UP : DOWN
    const chg = d.close - d.open
    const pct = d.open ? fmt.pct(chg / d.open * 100) : '0,00%'
    const kv = (k, v, c = clr) => `<span style="color:#787b86">${k}</span><b style="color:${c}">${v}</b>`
    // Layar < 640 px: legend ringkas 2 baris (simbol + close, lalu EMA) supaya tidak menutupi candle; OHL, tanggal, dan volume hanya di layar lebar.
    const compact = window.matchMedia?.('(max-width: 639px)').matches
    el.innerHTML =
      '<div style="display:flex;flex-wrap:wrap;align-items:baseline;gap:4px 8px">' +
        `<b style="color:#d1d4dc;font-size:12px">${sym ?? ''}</b>` +
        (compact
          ? kv('C', fmt.price(d.close))
          : `<span style="color:#787b86">${TFS.find(x => x[0] === t)?.[1] ?? ''} · ${d.date}</span>` +
            kv('O', fmt.price(d.open)) + kv('H', fmt.price(d.high)) + kv('L', fmt.price(d.low)) + kv('C', fmt.price(d.close))) +
        // Perubahan candle (close − open) hanya di layar lebar; di layar sempit
        // header sudah menampilkan perubahan dibanding kemarin.
        (compact ? '' : `<b style="color:${clr}">${fmt.chg(chg)} (${pct})</b>`) +
        (compact ? '' : kv('Vol', fmt.vol(d.volume), '#d1d4dc')) +
      '</div>' +
      (ev.some(v => v != null)
        ? '<div style="display:flex;gap:10px;margin-top:2px">' +
            EMA_DEFS.map((d, i) => (ev[i] != null && showEmaRef.current[d.n] ? `<span style="color:${d.color}">EMA${d.n} <b>${fmt.price(Math.round(ev[i]))}</b></span>` : '')).join('') +
          '</div>'
        : '')
  }

  const panes = (showRsi ? 1 : 0) + (showMacd ? 1 : 0)
  const yesterday = prices.length >= 2 ? prices[prices.length - 2] : null
  const today     = prices.length >= 1 ? prices[prices.length - 1] : null

  return (
    <div className={compact ? 'px-3 sm:px-5 py-3 space-y-2' : 'p-4 space-y-3'}>
      {/* Blok chart (toolbar + legend + panel) — ini yang masuk layar penuh */}
      <div ref={wrapRef} tabIndex={-1} onKeyDown={onKeyDown}
        className={`outline-none ${compact ? 'space-y-2' : 'space-y-3'} ${fs ? 'bg-tv-bg p-3 h-screen flex flex-col overflow-auto' : ''}`}>

      {/* ── Range selector + EMA legend ───────────────────────────── */}
      <div className="flex flex-wrap items-center gap-1.5 max-w-full min-w-0">
        <div className="flex rounded-md border border-tv-border overflow-hidden mr-1" title="Timeframe candle: D = harian, W = mingguan, M = bulanan">
          {TFS.map(([k, lbl]) => (
            <button key={k} onClick={() => setTf(k)}
              className={`px-2 py-1 text-xs font-medium transition-colors ${tf === k ? 'bg-tv-hover text-tv-text' : 'text-tv-muted bg-tv-card hover:text-tv-text'}`}>
              {lbl}
            </button>
          ))}
        </div>
        {RANGES.map(r => (
          <button
            key={r}
            onClick={() => setRange(r)}
            className={`px-2.5 sm:px-3 py-1 text-xs font-semibold rounded-md transition-colors
              ${range === r
                ? 'bg-tv-blue text-white'
                : 'text-tv-muted bg-tv-card border border-tv-border hover:text-tv-text'}`}
          >
            {r}
          </button>
        ))}
        <button
          onClick={() => setShowLevels(v => !v)}
          title="Garis support/resistance otomatis: trigger, konsolidasi, gap, low terbaru, basis harga, low 52 minggu"
          className={`px-2.5 sm:px-3 py-1 text-xs font-semibold rounded-md transition
            ${showLevels
              ? 'bg-tv-red/15 text-tv-red border border-tv-red/40'
              : 'text-tv-muted bg-tv-card border border-tv-border hover:text-tv-text'}`}
        >
          S/R Auto
        </button>
        <button
          onClick={() => setShowProj(v => !v)}
          disabled={!daily}
          title="Proyeksi: jalur rencana Saran (entry → TP) + kerucut terukur dari kasus historis serupa. Skenario, bukan ramalan harga."
          className={`px-2.5 sm:px-3 py-1 text-xs font-semibold rounded-md transition disabled:opacity-30 disabled:pointer-events-none
            ${showProj
              ? 'bg-tv-green/15 text-tv-green border border-tv-green/40'
              : 'text-tv-muted bg-tv-card border border-tv-border hover:text-tv-text'}`}
        >
          Proyeksi
        </button>
        {showProj && <HorizonToggle value={projH} onChange={setProjH} />}
        {showProj && (() => {
          const pr = pickProj(proj?.calibration, projH)
          if (!pr) return null
          return (
            <span className="text-[10px] text-tv-muted tabular-nums">
              n = {fmt.num(pr.samples, 0)} kasus serupa · naik {Math.round(pr.bullish)}% · menyamping {Math.round(pr.sideways)}% · turun {Math.round(pr.bearish)}% · median {fmt.pct(pr.band_pct[2])} — hari berurutan tumpang tindih
            </span>
          )
        })()}
        {showProj && proj && proj.signal !== 'BUY' && proj.take_profit?.length > 0 && (
          <span className="text-[10px] text-tv-yellow" title="Jalur dan Stop digambar memakai rencana ATR, padahal syarat Tren naik belum terpenuhi.">
            Saran {signalLabel(proj.signal)} — jalur hanya ukuran risiko kalau tetap masuk, bukan ajakan beli
          </span>
        )}
        <div className="ml-auto flex flex-wrap items-center gap-x-2 gap-y-1 min-w-0">
          {EMA_DEFS.map(d => (
            <IndicatorToggle key={d.n} color={d.color} label={`EMA${d.n}`} dashed={d.dashed} active={showEma[d.n]}
              note="Dipakai syarat Saran" onClick={() => setShowEma(v => ({ ...v, [d.n]: !v[d.n] }))} />
          ))}
          <IndicatorToggle color="#8a8f98" label="Vol"   dashed={false} active={showVol}   onClick={() => setShowVol(v => !v)} />
          <IndicatorToggle color="#7aa2f7" label="RSI"   dashed={false} active={showRsi}   onClick={() => setShowRsi(v => !v)} />
          <IndicatorToggle color="#2196f3" label="MACD"  dashed={false} active={showMacd}  onClick={() => setShowMacd(v => !v)} />
          <button onClick={() => setLogScale(v => !v)} title="Skala logaritmik — jarak % yang sama terlihat sama tinggi (berguna untuk rentang bertahun-tahun)"
            className={`px-2 py-1 rounded-md border text-[10px] font-medium transition ${logScale ? 'border-tv-border bg-tv-card text-tv-text' : 'border-transparent text-tv-muted opacity-60 hover:opacity-90'}`}>
            LOG
          </button>
          <span className="text-[10px] text-tv-muted tabular-nums ml-2">{sliced.length} hari</span>
        </div>

        {/* ── Navigasi + alat gambar ── */}
        <div className="flex items-center gap-1 pl-2 ml-1 border-l border-tv-border relative" data-help>
          {document.fullscreenEnabled && (
            <IconBtn title={fs ? 'Keluar layar penuh' : 'Layar penuh'} active={fs} onClick={toggleFs}>
              {fs ? <IconExitFullscreen /> : <IconFullscreen />}
            </IconBtn>
          )}
          <IconBtn title="Magnet" active={magnet} onClick={() => setMagnet(v => !v)}><IconMagnet /></IconBtn>
          <IconBtn title="Reset zoom (Alt+R)" onClick={resetView}><IconReset /></IconBtn>
          <div className="hidden sm:flex items-center gap-1">
            <IconBtn title="Garis horizontal" active={tool === 'h'} onClick={() => setTool(t => t === 'h' ? null : 'h')}><IconHLine /></IconBtn>
            <IconBtn title={daily ? 'Garis tren' : 'Garis tren hanya di timeframe harian'} active={tool === 't'} disabled={!daily}
              onClick={() => setTool(t => t === 't' ? null : 't')}><IconTrendLine /></IconBtn>
            <IconBtn title="Hapus semua gambar" disabled={!dr.h.length && !dr.t.length}
              onClick={() => {
                const prev = live.current.dr
                editRef.current(() => emptyDrawings()); setSel(null)
                setUndo({ dr: prev })
                clearTimeout(undoTimer.current)
                undoTimer.current = setTimeout(() => setUndo(null), 8000)
              }}><IconTrash /></IconBtn>
            {undo && (
              <span className="text-[10px] text-tv-muted whitespace-nowrap ml-1">
                Semua gambar dihapus ·{' '}
                <button type="button" className="text-tv-blue hover:underline"
                  onClick={() => { clearTimeout(undoTimer.current); const d = undo.dr; setUndo(null); editRef.current(() => d) }}>
                  Urungkan
                </button>
              </span>
            )}
          </div>
          <IconBtn title="Pintasan keyboard" active={helpOpen} onClick={() => setHelpOpen(v => !v)}>
            <span className="font-mono text-xs leading-none">?</span>
          </IconBtn>
          {helpOpen && (
            <div className="absolute right-0 top-full mt-1 z-40 w-72 bg-tv-card border border-tv-border rounded-lg p-3 space-y-1.5">
              <div className="text-[11px] font-medium text-tv-text mb-1">Pintasan keyboard</div>
              {SHORTCUTS.map(([k, d]) => (
                <div key={k} className="flex items-center justify-between gap-3 text-[11px] text-tv-muted">
                  <span>{d}</span><Kbd>{k}</Kbd>
                </div>
              ))}
              <p className="text-[10px] text-tv-muted pt-1.5 border-t border-tv-border">Aktif saat chart difokus (klik chart) atau layar penuh. Garis tren hanya tampil di timeframe harian.</p>
              <p className="text-[10px] text-tv-muted">Gambar tersimpan di browser ini saja — tidak ikut pindah browser/perangkat.</p>
            </div>
          )}
        </div>
      </div>

      {/* ── Range performance stats bar ───────────────────────────── */}
      <RangeStats range={range} sliced={sliced} />

      {/* ── Yesterday session card (visible only on 1W range) ─────── */}
      {!compact && !fs && range === '1W' && yesterday && today && (
        <YesterdayCard yesterday={yesterday} today={today} />
      )}

      {/* ── Chart card: candlestick + EMA + volume dalam satu canvas ── */}
      <div className={`border border-tv-border rounded-2xl shadow-[0_8px_24px_rgba(0,0,0,0.35)] overflow-hidden chart-scan p-2 sm:p-3 ${fs ? 'flex-1 min-h-0 flex flex-col' : ''}`}>
        <div
          className={fs ? 'relative flex-1 min-h-0' : compact ? 'relative h-[200px] sm:h-[clamp(240px,34vh,380px)]' : 'relative'}
          style={fs ? undefined : {
            ...(compact ? {} : { height: 500 }),
            // panel RSI/MACD menambah tinggi, bukan memeras chart harga
            ...(panes ? { height: `calc(${compact ? 'clamp(240px,34vh,380px)' : '500px'} + ${panes * PANE_H}px)` } : {}),
          }}
        >
          <div ref={containerRef} className="absolute inset-0" style={tool ? { cursor: 'crosshair' } : undefined} />
          <div
            ref={legendRef}
            data-testid="chart-legend"
            style={{
              position: 'absolute', top: 4, left: 6, right: 70, zIndex: 20, pointerEvents: 'none',
              fontSize: 11, fontFamily: 'Inter, sans-serif', lineHeight: 1.5, color: '#d1d4dc',
              textShadow: '0 0 4px #141415',
            }}
          />
          {adjustments?.length > 0 && (
            <div style={{ position: 'absolute', top: 44, left: 6, zIndex: 30 }}>
              <button onClick={() => setShowAdj(v => !v)}
                title="Klik untuk lihat detail penyesuaian harga"
                className="px-2 py-0.5 rounded border border-tv-yellow/60 bg-tv-bg/80 text-tv-yellow text-[11px] font-semibold">
                Harga disesuaikan ({adjustments.length})
              </button>
              {showAdj && (
                <div className="mt-1 w-80 max-w-[85vw] bg-tv-card border border-tv-border rounded-lg p-3 text-[11px] space-y-2 shadow-xl">
                  {adjustments.map(describeAdjustment).map(d => (
                    <div key={d.date} className="space-y-0.5">
                      <div><b>{d.date}</b> · rasio <b>{d.ratio}</b></div>
                      <div className="text-tv-muted">Close asli: {d.raw}</div>
                      <div>{d.direction}</div>
                      <div className="text-tv-muted">Metode: {d.method}{d.note ? ` — ${d.note}` : ''}</div>
                    </div>
                  ))}
                  <p className="text-tv-muted border-t border-tv-border pt-2">{ADJ_EXPLAIN}</p>
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      </div>

      {showLevels && levels && <KeyLevelList data={levels} allLevels={allLevels} onToggle={() => setAllLevels(v => !v)} />}

      {!compact && <ChartGlossary />}
    </div>
  )
}

// ── Glosarium istilah chart ──────────────────────────────────────────────────
// Ditulis untuk pemula: apa artinya, lalu cara bacanya. Sengaja tidak memberi
// instruksi beli/jual — indikator memberi konteks, bukan keputusan.
const GLOSSARY = [
  {
    term: 'S/R Auto',
    what: 'Garis support (hijau) dan resistance (merah) yang dihitung otomatis: trigger konfirmasi (oranye, close yang berulang di atas harga), area konsolidasi, gap yang belum tertutup, low terbaru, basis harga lama, dan low 52 minggu (biru).',
    how: 'Peta tempat harga dulu berhenti atau berbalik — bukan sinyal beli/jual. Close di atas trigger = tanda pertama penurunan berhenti; close di bawah support terdekat = penurunan berlanjut.',
  },
  {
    term: 'Proyeksi',
    what: 'Garis hijau putus-putus: harga sekarang → area entry → target 1 → target 2, memakai rencana dari Saran. Garis merah = stop loss.',
    how: 'Ini skenario, BUKAN ramalan. Artinya "kalau rencana ini berjalan, jalurnya kira-kira begini" — bukan "harga akan ke sini".',
  },
  {
    term: 'Kerucut proyeksi',
    what: 'Garis abu-abu yang melebar ke kanan, diukur dari kasus historis dengan skor & kondisi IHSG serupa. Titik-titik luar = 8 dari 10 kasus berakhir di dalamnya, garis dalam = separuh kasus, putus-putus tengah = nilai tengah.',
    how: 'Menunjukkan ke mana harga biasanya bergerak dalam 5/10/20 hari bursa — bukan ke mana harga PASTI pergi. Kalau nilai tengahnya miring ke bawah, kasus serupa dulu lebih sering turun.',
  },
]

function ChartGlossary() {
  const [open, setOpen] = useState(false)
  return (
    <div className="border border-tv-border rounded-2xl shadow-[0_8px_24px_rgba(0,0,0,0.35)] overflow-hidden">
      <button
        onClick={() => setOpen(v => !v)}
        className="w-full flex items-center gap-2 px-4 py-2.5 text-left hover:bg-tv-hover transition-colors"
      >
        <span className="text-xs font-medium text-tv-text">Arti istilah di chart</span>
        <span className="text-[10px] text-tv-muted">untuk yang baru mulai</span>
        <span className={`ml-auto text-tv-muted text-xs transition-transform ${open ? 'rotate-90' : ''}`}>›</span>
      </button>

      {open && (
        <div className="border-t border-tv-border divide-y divide-tv-border/60">
          {GLOSSARY.map(g => (
            <div key={g.term} className="px-4 py-3">
              <div className="flex items-center gap-2 mb-1">
                <span className="text-xs font-medium text-tv-text">{g.term}</span>
              </div>
              <div className="space-y-1">
                <p className="text-[11px] text-tv-muted leading-relaxed">{g.what}</p>
                <p className="text-[11px] text-tv-text/80 leading-relaxed">
                  <span className="text-tv-muted">Cara baca: </span>{g.how}
                </p>
              </div>
            </div>
          ))}
          <p className="px-4 py-3 text-[10px] text-tv-muted leading-relaxed">
            Semua alat di atas menggambarkan apa yang <b className="text-tv-text/80">sudah</b> terjadi pada harga.
            Tidak ada yang bisa memastikan apa yang akan terjadi — gunakan sebagai bahan pertimbangan, bukan sebagai perintah beli atau jual.
          </p>
        </div>
      )}
    </div>
  )
}

// ── Range performance stats bar ──────────────────────────────────────────────
function RangeStats({ range, sliced }) {
  if (sliced.length < 2) return null
  // key berubah setiap ganti range → komponen remount → animasi ulang

  const first  = sliced[0]
  const last   = sliced[sliced.length - 1]
  const chg    = last.close - first.close
  const pct    = first.close ? chg / first.close * 100 : 0
  const pos    = pct >= 0

  let hi = sliced[0].high, lo = sliced[0].low, totalVol = 0
  for (const p of sliced) {
    if (p.high > hi) hi = p.high
    if (p.low  < lo) lo = p.low
    totalVol += p.volume
  }
  const avgVol = totalVol / sliced.length

  const RANGE_LABELS = { '1W': '1 Minggu', '1M': '1 Bulan', '3M': '3 Bulan', '6M': '6 Bulan', '1Y': '1 Tahun', '3Y': '3 Tahun', 'All': 'Semua data' }

  return (
    <div key={range} className="flex flex-wrap items-center gap-x-5 gap-y-1.5 px-4 py-2.5 bg-tv-card border border-tv-border rounded-lg text-xs animate-slide-down">
      {/* Label periode */}
      <span className="text-tv-muted font-medium">{RANGE_LABELS[range]}</span>
      <span className="text-tv-border">|</span>

      {/* Perubahan harga */}
      <div className="flex items-center gap-1.5">
        <span className="text-tv-muted">Perubahan</span>
        <span className={`font-medium tabular-nums ${pos ? 'text-tv-green' : 'text-tv-red'}`}>
          {fmt.chg(chg)} ({fmt.pct(pct)})
        </span>
      </div>

      {/* Range harga */}
      <div className="flex items-center gap-1.5">
        <span className="text-tv-muted">Tertinggi</span>
        <span className="font-semibold tabular-nums text-tv-green">{fmt.price(hi)}</span>
      </div>
      <div className="flex items-center gap-1.5">
        <span className="text-tv-muted">Terendah</span>
        <span className="font-semibold tabular-nums text-tv-red">{fmt.price(lo)}</span>
      </div>

      {/* Avg volume */}
      <div className="flex items-center gap-1.5">
        <span className="text-tv-muted">Rata-rata vol</span>
        <span className="font-semibold tabular-nums text-tv-text">{fmt.vol(avgVol)}</span>
      </div>

      {/* Periode tanggal */}
      <div className="ml-auto text-tv-muted/60 tabular-nums hidden sm:block">
        {first.date} → {last.date}
      </div>
    </div>
  )
}

// ── Yesterday vs latest session comparison card ───────────────────────────────
function YesterdayCard({ yesterday: y, today: t }) {
  const yUp   = y.close >= y.open
  const tUp   = t.close >= t.open
  const yChg  = y.close - y.open
  const tChg  = t.close - t.open
  const yPct  = y.open ? (yChg / y.open * 100) : 0
  const tPct  = t.open ? (tChg / t.open * 100) : 0
  const gap   = t.open - y.close  // gap dari close kemarin ke open hari ini
  const gapPct = y.close ? (gap / y.close * 100) : 0

  const cls = (up) => up ? 'text-tv-green' : 'text-tv-red'
  
  return (
    <div className="border border-tv-border rounded-2xl shadow-[0_8px_24px_rgba(0,0,0,0.35)] p-4">
      <div className="flex items-center gap-2 mb-3">
        <span className="text-[10px] font-medium text-tv-muted">Perbandingan sesi</span>
        <span className="text-[10px] text-tv-muted/60">kemarin dan terbaru</span>
      </div>

      <div className="grid grid-cols-2 gap-3">
        {/* Yesterday */}
        <div className="bg-tv-bg rounded-lg p-3 border border-tv-border/50">
          <div className="flex items-center justify-between mb-2">
            <span className="text-[10px] text-tv-muted">Kemarin</span>
            <span className="text-[10px] text-tv-muted">{y.date}</span>
          </div>
          {/* Mini candle visual */}
          <div className="flex items-center gap-2 mb-2">
            <CandleVisual p={y} />
            <div>
              <div className={`text-base font-medium tabular-nums ${cls(yUp)}`}>{fmt.price(y.close)}</div>
              <div className={`text-[11px] font-semibold tabular-nums ${cls(yUp)}`}>
                {fmt.chg(yChg)} ({fmt.pct(yPct)})
              </div>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-x-3 gap-y-0.5 text-[10px]">
            <span className="text-tv-muted">O</span><span className="tabular-nums text-tv-text font-medium">{fmt.price(y.open)}</span>
            <span className="text-tv-green">H</span><span className="tabular-nums text-tv-green font-medium">{fmt.price(y.high)}</span>
            <span className="text-tv-red">L</span><span className="tabular-nums text-tv-red font-medium">{fmt.price(y.low)}</span>
            <span className="text-tv-muted">V</span><span className="tabular-nums text-tv-text font-medium">{fmt.vol(y.volume)}</span>
          </div>
        </div>

        {/* Latest / Today */}
        <div className="bg-tv-bg rounded-lg p-3 border border-tv-border/50">
          <div className="flex items-center justify-between mb-2">
            <span className="text-[10px] text-tv-muted">Terbaru</span>
            <span className="text-[10px] text-tv-muted">{t.date}</span>
          </div>
          <div className="flex items-center gap-2 mb-2">
            <CandleVisual p={t} />
            <div>
              <div className={`text-base font-medium tabular-nums ${cls(tUp)}`}>{fmt.price(t.close)}</div>
              <div className={`text-[11px] font-semibold tabular-nums ${cls(tUp)}`}>
                {fmt.chg(tChg)} ({fmt.pct(tPct)})
              </div>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-x-3 gap-y-0.5 text-[10px]">
            <span className="text-tv-muted">O</span><span className="tabular-nums text-tv-text font-medium">{fmt.price(t.open)}</span>
            <span className="text-tv-green">H</span><span className="tabular-nums text-tv-green font-medium">{fmt.price(t.high)}</span>
            <span className="text-tv-red">L</span><span className="tabular-nums text-tv-red font-medium">{fmt.price(t.low)}</span>
            <span className="text-tv-muted">V</span><span className="tabular-nums text-tv-text font-medium">{fmt.vol(t.volume)}</span>
          </div>
        </div>
      </div>

      {/* Gap info */}
      {gap !== 0 && (
        <div className="mt-3 pt-3 border-t border-tv-border/50 flex items-center justify-between text-[11px]">
          <span className="text-tv-muted">Gap buka (close kemarin ke open hari ini)</span>
          <span className={`font-medium tabular-nums ${gap > 0 ? 'text-tv-green' : 'text-tv-red'}`}>
            {fmt.chg(gap)} ({fmt.pct(gapPct)})
          </span>
        </div>
      )}
    </div>
  )
}

// Tiny inline candle SVG
function CandleVisual({ p }) {
  const up    = p.close >= p.open
  const color = up ? UP : DOWN
  const H     = 36
  const range = p.high - p.low || 1
  const toY   = v => H - ((v - p.low) / range) * H
  const bodyTop    = Math.min(toY(p.open), toY(p.close))
  const bodyHeight = Math.max(Math.abs(toY(p.open) - toY(p.close)), 2)
  return (
    <svg width="10" height={H} style={{ flexShrink: 0 }}>
      {/* Wick */}
      <line x1="5" y1={toY(p.high)} x2="5" y2={toY(p.low)} stroke={color} strokeWidth="1.5" />
      {/* Body */}
      <rect x="1" y={bodyTop} width="8" height={bodyHeight} fill={color} rx="1" />
    </svg>
  )
}

// Clickable indicator legend — toggles the series on/off
function IndicatorToggle({ color, label, dashed, active, onClick, note }) {
  return (
    <button
      onClick={onClick}
      title={`${active ? 'Sembunyikan' : 'Tampilkan'} ${label}${note ? ` · ${note}` : ''}`}
      className={`flex items-center gap-1.5 px-2 py-1 rounded-md border transition duration-200
        ${active
          ? 'border-tv-border bg-tv-card'
          : 'border-transparent bg-transparent opacity-40 hover:opacity-70'}`}
    >
      {dashed ? (
        <svg width="18" height="3" className="flex-shrink-0">
          <line x1="0" y1="1.5" x2="18" y2="1.5"
            stroke={color} strokeWidth="1.5" strokeDasharray="4 3" />
        </svg>
      ) : (
        <div className="w-4 flex-shrink-0 rounded" style={{ background: color, height: '1.5px' }} />
      )}
      <span className={`text-[10px] ${active ? 'text-tv-text' : 'text-tv-muted line-through'}`}>{label}</span>
    </button>
  )
}

// Daftar level S/R di bawah chart — urut dari resistance terjauh ke support
// terjauh, dengan posisi harga sekarang di tengah.
function nearestLevels(list, close) {
  const near = (side) => list.filter(l => l.side === side)
    .sort((a, b) => Math.abs(a.price - close) - Math.abs(b.price - close))[0]
  return [near('resistance'), near('support')].filter(Boolean)
}

function KeyLevelList({ data, allLevels, onToggle }) {
  const res = data.levels.filter(l => l.side === 'resistance').reverse()
  const sup = data.levels.filter(l => l.side === 'support')
  const pct = p => (p - data.close) / data.close * 100
  const Row = ({ l }) => (
    <div className="flex items-center gap-2 text-xs py-0.5">
      <span className="w-2.5 h-0.5 rounded shrink-0" style={{ background: levelColor(l) }} />
      <span className="text-tv-text truncate">{levelText(l)}</span>
      <span className="ml-auto tabular-nums text-tv-muted">{fmt.pct(pct(l.price), 1)}</span>
    </div>
  )
  return (
    <div className="border border-tv-border rounded-2xl shadow-[0_8px_24px_rgba(0,0,0,0.35)] px-4 py-3">
      <div className="flex items-baseline gap-2 mb-1.5">
        <span className="text-xs font-semibold text-tv-text">Support / Resistance otomatis</span>
        <span className="text-[10px] text-tv-muted">data s/d {data.date} · ATR {fmt.price(data.atr)}</span>
        <button type="button" onClick={onToggle}
          className="ml-auto px-2 py-0.5 text-[10px] rounded-md border border-tv-border text-tv-muted hover:text-tv-text transition-colors">
          {allLevels ? 'Hanya level terdekat' : 'Tampilkan semua level di chart'}
        </button>
      </div>
      <div className="text-[10px] text-tv-muted mb-1.5">Level harga dari trigger, konsolidasi, gap, low, basis — tidak dipakai syarat Saran.</div>
      {res.map(l => <Row key={l.name} l={l} />)}
      <div className="flex items-center gap-2 text-xs py-1 my-0.5 border-y border-dashed border-tv-border text-tv-muted">
        ▸ Harga sekarang <span className="ml-auto tabular-nums text-tv-text font-semibold">{fmt.price(data.close)}</span>
      </div>
      {sup.map(l => <Row key={l.name} l={l} />)}
      {!data.levels.length && <div className="text-xs text-tv-muted">Data belum cukup untuk menentukan level.</div>}
    </div>
  )
}
