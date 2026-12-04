import { useState, useEffect, useMemo, useRef, useCallback } from 'react'
import { createChart, CandlestickSeries, LineSeries, HistogramSeries, LineStyle, CrosshairMode, PriceScaleMode, createSeriesMarkers } from 'lightweight-charts'
import { api } from '../api'
import { fmt, signalLabel } from '../utils'
import { FVGZonesPrimitive } from './chart/FVGZonesPrimitive'
import { FibZonesPrimitive } from './chart/FibZonesPrimitive'
import { KeyLevelsPrimitive, levelColor, levelText } from './chart/KeyLevelsPrimitive'
import { HorizonToggle, pickProj } from './Projection'
import { describeAdjustment, ADJ_EXPLAIN } from '../ujiMaju'
import { resample, sma, rsi, macd } from './chart/bars'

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

// Fibonacci retracement levels: key in API response, label, line color
const FIB_STYLE = [
  ['l0',   '0%',    '#8a8f98'],
  ['l236', '23.6%', '#7c8aff'],
  ['l382', '38.2%', '#2ebd85'],
  ['l500', '50%',   '#f5b950'],
  ['l618', '61.8%', '#f6465d'],
  ['l786', '78.6%', '#a78bfa'],
  ['l100', '100%',  '#8a8f98'],
]

const RANGES = ['1W', '1M', '3M', '6M', '1Y', '3Y', 'All']
const RANGE_DAYS = { '1W': 5, '1M': 22, '3M': 66, '6M': 132, '1Y': 252, '3Y': 756, 'All': 9999 }

// Timeframe: candle harian dirangkum di browser jadi mingguan / bulanan.
const TFS = [['D', 'D', 1], ['W', 'W', 5], ['M', 'M', 21]] // [key, label, hari bursa per bar]
const PANE_H = 110 // tinggi panel RSI / MACD
const FVG_MAX = 12 // zona FVG/iFVG aktif terdekat yang digambar

const UP = '#26a69a', DOWN = '#ef5350'
const AVWAP_COLOR = '#29b6f6'

// param.time bisa berupa string 'YYYY-MM-DD' atau BusinessDay {year,month,day}
const timeToDate = t => typeof t === 'string'
  ? t
  : `${t.year}-${String(t.month).padStart(2, '0')}-${String(t.day).padStart(2, '0')}`

export default function ChartTab({ data, symbol, showToast, compact = false }) {
  const [range, setRange] = useState('3M')
  const [showFib, setShowFib] = useState(false)
  const [fib, setFib] = useState(null)          // FibLevels dari API (lookback 100 bar)
  const [showFvg, setShowFvg] = useState(false)
  const [fvgZones, setFvgZones] = useState(null) // 3 zona FVG/iFVG terdekat dari API
  const [showLevels, setShowLevels] = useState(false)
  const [levels, setLevels] = useState(null)     // respons /levels: { date, close, atr, levels[] }
  const [showProj, setShowProj] = useState(false)
  const [proj, setProj] = useState(null)         // Decision dari API (entry/stop/TP) + calibration
  const [projH, setProjH] = useState(20)         // horizon kerucut terukur (hari bursa)
  // Indicator visibility toggles — klik legend untuk on/off
  const [showSma20, setShowSma20] = useState(true)
  const [showSma50, setShowSma50] = useState(true)
  const [showVol,   setShowVol]   = useState(true)
  // AVWAP: toggle on = klik candle untuk anchor; preset Low/High/Vol tersedia
  const [avwapOn, setAvwapOn]         = useState(false)
  const [avwapAnchor, setAvwapAnchor] = useState(null)  // date string
  const [tf, setTf]           = useState('D')
  const [showRsi, setShowRsi] = useState(false)
  const [showMacd, setShowMacd] = useState(false)
  const [logScale, setLogScale] = useState(false)
  const { prices } = data
  const adjustments = data.adjustments
  const [showAdj, setShowAdj] = useState(false)
  const markersRef = useRef(null)
  // Bar yang digambar (D/W/M) + SMA-nya. FVG, AVWAP, dan Proyeksi berbasis
  // tanggal harian, jadi hanya aktif di timeframe harian.
  const bars  = useMemo(() => resample(prices, tf), [prices, tf])
  const sma20 = useMemo(() => sma(bars, 20), [bars])
  const sma50 = useMemo(() => sma(bars, 50), [bars])
  const daily = tf === 'D'
  useEffect(() => { if (!daily) { setShowFvg(false); setAvwapOn(false); setShowProj(false) } }, [daily])

  // Fetch level fibonacci saat toggle pertama dinyalakan
  useEffect(() => {
    if (!showFib || fib || !symbol) return
    let alive = true
    api.analysis.fibonacci(symbol)
      .then(r => { if (alive) setFib(r.levels) })
      .catch(() => { if (alive) setShowFib(false) })
    return () => { alive = false }
  }, [showFib, fib, symbol])
  useEffect(() => { setFib(null); setShowFib(false); setAvwapAnchor(null); setAvwapOn(false); setFvgZones(null); setShowFvg(false); setProj(null); setShowProj(false); setLevels(null); setShowLevels(false) }, [symbol])

  // Rencana trade untuk proyeksi — sumbernya Decision Engine, sama dengan tab Saran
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

  // Fetch zona FVG saat toggle pertama dinyalakan — zona aktif (FVG + iFVG)
  // dari ±1 tahun terakhir, FVG_MAX terdekat ke harga sekarang
  useEffect(() => {
    if (!showFvg || fvgZones || !symbol) return
    let alive = true
    api.analysis.fvg(symbol, 250)
      .then(r => { if (alive) setFvgZones(r.active?.slice(0, FVG_MAX) ?? []) })
      .catch(() => { if (alive) setShowFvg(false) })
    return () => { alive = false }
  }, [showFvg, fvgZones, symbol])

  // gambar/hapus garis AVWAP saat anchor berubah (via backend)
  useEffect(() => {
    const s = avwapRef.current
    if (!s) return
    if (!avwapOn || !avwapAnchor) {
      s.setData([])
      return
    }
    let alive = true
    api.analysis.avwap(symbol, avwapAnchor)
      .then(r => {
        if (!alive) return
        s.setData((r.data || []).map(p => ({ time: p.date, value: p.value })))
      })
      .catch(() => { if (alive) s.setData([]) })
    return () => { alive = false }
  }, [avwapOn, avwapAnchor, symbol, prices])

  // preset anchor: swing low / swing high / volume tertinggi di window range aktif
  const presetAnchor = (kind) => {
    if (!sliced.length) return
    let pick = sliced[0]
    for (const p of sliced) {
      if (kind === 'low'  && p.low    < pick.low)    pick = p
      if (kind === 'high' && p.high   > pick.high)   pick = p
      if (kind === 'vol'  && p.volume > pick.volume) pick = p
    }
    setAvwapAnchor(pick.date)
  }

  // sliced hanya untuk RangeStats + bar count — chart memuat SEMUA data,
  // range selector cuma menggeser visible window (bisa pan mundur ke histori)
  const sliced = useMemo(() => prices.slice(-RANGE_DAYS[range]), [prices, range])

  const containerRef = useRef(null)   // div chart
  const legendRef    = useRef(null)   // legend OHLC kiri atas (ala TradingView)
  const legendCtxRef = useRef({})     // { symbol, tf, last } — dibaca handler crosshair
  const paneSeriesRef = useRef([])    // seri RSI/MACD di panel bawah
  const chartRef     = useRef(null)
  const candleRef    = useRef(null)
  const sma20Ref     = useRef(null)
  const sma50Ref     = useRef(null)
  const volRef       = useRef(null)
  const barMapRef    = useRef({})     // date → bar (untuk legend)
  const fibLinesRef  = useRef([])
  const fvgPrimRef   = useRef(null)
  const fibPrimRef   = useRef(null)
  const lvlPrimRef   = useRef(null)
  const lvlLinesRef  = useRef([])
  const planRef      = useRef(null)   // garis rencana: close → entry → TP1 → TP2
  const coneUpRef    = useRef(null)   // kerucut terukur: p90 / p10 (8 dari 10 kasus)
  const coneLoRef    = useRef(null)
  const coneInUpRef  = useRef(null)   // p75 / p25 (separuh kasus)
  const coneInLoRef  = useRef(null)
  const coneMidRef   = useRef(null)   // median
  const stopLineRef  = useRef(null)
  const avwapRef     = useRef(null)
  const avwapOnRef   = useRef(false)  // dibaca handler klik (dibuat sekali di init)
  useEffect(() => { avwapOnRef.current = avwapOn }, [avwapOn])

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
        horzLines: { color: '#2a2e3950', style: LineStyle.Dashed },
      },
      crosshair: {
        mode: CrosshairMode.Normal,
        vertLine: { color: '#787b86', width: 1, style: LineStyle.Dashed, labelBackgroundColor: '#2a2e39' },
        horzLine: { color: '#787b86', width: 1, style: LineStyle.Dashed, labelBackgroundColor: '#2a2e39' },
      },
      rightPriceScale: { borderVisible: false, scaleMargins: { top: 0.05, bottom: 0.28 } },
      // rightOffset: ruang kosong di kanan candle terakhir, tempat zona FVG memanjang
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
    const s20 = chart.addSeries(LineSeries, {
      color: '#ffc107', lineWidth: 2,
      priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false, priceFormat: idr,
    })
    const s50 = chart.addSeries(LineSeries, {
      color: '#9c6bff', lineWidth: 2, lineStyle: LineStyle.Dashed,
      priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false, priceFormat: idr,
    })
    const vol = chart.addSeries(HistogramSeries, {
      priceScaleId: 'vol',
      priceFormat: { type: 'volume' },
      priceLineVisible: false, lastValueVisible: false,
    })
    chart.priceScale('vol').applyOptions({ scaleMargins: { top: 0.8, bottom: 0 }, visible: false })

    const fvgPrim = new FVGZonesPrimitive()
    candle.attachPrimitive(fvgPrim)
    fvgPrimRef.current = fvgPrim

    const fibPrim = new FibZonesPrimitive()
    candle.attachPrimitive(fibPrim)
    fibPrimRef.current = fibPrim

    const lvlPrim = new KeyLevelsPrimitive()
    candle.attachPrimitive(lvlPrim)
    lvlPrimRef.current = lvlPrim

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

    const avwap = chart.addSeries(LineSeries, {
      color: AVWAP_COLOR, lineWidth: 2,
      priceLineVisible: false, lastValueVisible: true, crosshairMarkerVisible: false, priceFormat: idr,
    })

    // klik candle = set anchor AVWAP (hanya saat toggle aktif)
    const onClick = (param) => {
      if (!avwapOnRef.current || !param.time) return
      setAvwapAnchor(timeToDate(param.time))
    }
    chart.subscribeClick(onClick)

    // ── Legend OHLC kiri atas: bar di bawah kursor, atau bar terakhir ──
    const onMove = (param) => {
      const d = (param.time && barMapRef.current[timeToDate(param.time)]) || legendCtxRef.current.last
      renderLegend(d, param.time ? param.seriesData.get(s20)?.value : undefined, param.time ? param.seriesData.get(s50)?.value : undefined)
    }
    chart.subscribeCrosshairMove(onMove)

    chartRef.current  = chart
    candleRef.current = candle
    sma20Ref.current  = s20
    sma50Ref.current  = s50
    volRef.current    = vol
    avwapRef.current  = avwap
    return () => {
      chart.unsubscribeCrosshairMove(onMove)
      chart.unsubscribeClick(onClick)
      candle.detachPrimitive(fvgPrim)
      candle.detachPrimitive(fibPrim)
      candle.detachPrimitive(lvlPrim)
      fvgPrimRef.current = null
      fibPrimRef.current = null
      lvlPrimRef.current = null
      lvlLinesRef.current = []
      markersRef.current = null
      chart.remove()
      chartRef.current = null
    }
  }, [])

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

  // ── Set data saat prices/SMA berubah ─────────────────────────────────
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
    sma20Ref.current.setData(sma20)
    sma50Ref.current.setData(sma50)
    volRef.current.setData(bars.map(p => ({
      time: p.date, value: p.volume,
      color: p.close >= p.open ? UP + '55' : DOWN + '55',
    })))
    const last = bars[bars.length - 1]
    legendCtxRef.current = { symbol, tf, last }
    renderLegend(last)
    applyRange(range)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bars, sma20, sma50, adjustments])

  // ── Panel bawah: RSI(14) & MACD(12,26,9) dari bar yang tampil ─────────
  useEffect(() => {
    const chart = chartRef.current
    if (!chart) return
    paneSeriesRef.current.forEach(x => chart.removeSeries(x))
    paneSeriesRef.current = []
    while (chart.panes().length > 1) chart.removePane(chart.panes().length - 1)
    const quiet = { priceLineVisible: false, lastValueVisible: true, crosshairMarkerVisible: false }
    // formatter sendiri: localization.priceFormatter (Rupiah) membulatkan & memberi titik ribuan
    const fmt1 = { type: 'custom', minMove: 0.01, formatter: v => v.toFixed(1) }
    let pane = 0
    if (showRsi) {
      pane++
      const r = chart.addSeries(LineSeries, { ...quiet, color: '#9c6bff', lineWidth: 1.5, priceFormat: fmt1 }, pane)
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
  useEffect(() => { sma20Ref.current?.applyOptions({ visible: showSma20 }) }, [showSma20])
  useEffect(() => { sma50Ref.current?.applyOptions({ visible: showSma50 }) }, [showSma50])
  useEffect(() => { volRef.current?.applyOptions({ visible: showVol }) },     [showVol])

  // ── Fibonacci retracement — horizontal price lines ───────────────────
  useEffect(() => {
    const candle = candleRef.current
    if (!candle) return
    fibLinesRef.current.forEach(l => candle.removePriceLine(l))
    fibLinesRef.current = []
    if (showFib && fib) {
      fibLinesRef.current = FIB_STYLE.map(([key, lbl, color]) => candle.createPriceLine({
        price: fib[key],
        color: color + '80',
        lineWidth: 1,
        lineStyle: LineStyle.Dashed,
        axisLabelVisible: true,
        title: lbl,
      }))
    }
  }, [showFib, fib])

  // ── Garis S/R otomatis: price line (label di sumbu) + zona/teks (primitive) ──
  useEffect(() => {
    const candle = candleRef.current
    if (!candle) return
    lvlLinesRef.current.forEach(l => candle.removePriceLine(l))
    lvlLinesRef.current = []
    const list = showLevels && levels ? levels.levels : null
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
  }, [showLevels, levels])

  // ── FVG/iFVG zone boxes — custom primitive ───────────────────────────
  useEffect(() => {
    fvgPrimRef.current?.updateZones(showFvg && fvgZones ? fvgZones : [])
  }, [showFvg, fvgZones])

  // ── Arsiran discount/premium Fibonacci ───────────────────────────────
  useEffect(() => {
    fibPrimRef.current?.updateFib(showFib && fib ? fib : null)
  }, [showFib, fib])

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
  function renderLegend(d, s20v, s50v) {
    const el = legendRef.current
    if (!el || !d) return
    const { symbol: sym, tf: t } = legendCtxRef.current
    const clr = d.close >= d.open ? UP : DOWN
    const chg = d.close - d.open
    const pct = d.open ? (chg / d.open * 100).toFixed(2) : '0.00'
    const kv = (k, v, c = clr) => `<span style="color:#787b86">${k}</span><b style="color:${c}">${v}</b>`
    el.innerHTML =
      '<div style="display:flex;flex-wrap:wrap;align-items:baseline;gap:4px 8px">' +
        `<b style="color:#d1d4dc;font-size:12px">${sym ?? ''}</b>` +
        `<span style="color:#787b86">${TFS.find(x => x[0] === t)?.[1] ?? ''} · ${d.date}</span>` +
        kv('O', fmt.price(d.open)) + kv('H', fmt.price(d.high)) + kv('L', fmt.price(d.low)) + kv('C', fmt.price(d.close)) +
        `<b style="color:${clr}">${fmt.chg(chg)} (${chg >= 0 ? '+' : ''}${pct}%)</b>` +
        kv('Vol', fmt.vol(d.volume), '#d1d4dc') +
      '</div>' +
      ((s20v != null || s50v != null)
        ? '<div style="display:flex;gap:10px;margin-top:2px">' +
            (s20v != null ? `<span style="color:#ffc107">SMA20 <b>${fmt.price(Math.round(s20v))}</b></span>` : '') +
            (s50v != null ? `<span style="color:#9c6bff">SMA50 <b>${fmt.price(Math.round(s50v))}</b></span>` : '') +
          '</div>'
        : '')
  }

  const panes = (showRsi ? 1 : 0) + (showMacd ? 1 : 0)
  const yesterday = prices.length >= 2 ? prices[prices.length - 2] : null
  const today     = prices.length >= 1 ? prices[prices.length - 1] : null

  return (
    <div className={compact ? 'px-3 sm:px-5 py-3 space-y-2' : 'p-4 space-y-3'}>

      {/* ── Range selector + SMA legend ───────────────────────────── */}
      <div className="flex flex-wrap items-center gap-1.5">
        <div className="flex rounded-md border border-tv-border overflow-hidden mr-1" title="Timeframe candle: D = harian, W = mingguan, M = bulanan">
          {TFS.map(([k, lbl]) => (
            <button key={k} onClick={() => setTf(k)}
              className={`px-2 py-1 text-xs font-bold transition-colors ${tf === k ? 'bg-tv-purple/20 text-tv-purple' : 'text-tv-muted bg-tv-card hover:text-tv-text'}`}>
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
          onClick={() => setShowFib(v => !v)}
          title="Fibonacci retracement (swing high–low 100 bar terakhir)"
          className={`px-2.5 sm:px-3 py-1 text-xs font-semibold rounded-md transition-all
            ${showFib
              ? 'bg-tv-yellow/15 text-tv-yellow border border-tv-yellow/40 shadow-[0_0_12px_rgba(245,185,80,0.25)]'
              : 'text-tv-muted bg-tv-card border border-tv-border hover:text-tv-text'}`}
        >
          𝜑 Fib
        </button>
        <button
          onClick={() => setAvwapOn(v => !v)}
          disabled={!daily}
          title="Anchored VWAP — aktifkan lalu klik candle untuk set anchor, atau pakai preset"
          className={`px-2.5 sm:px-3 py-1 text-xs font-semibold rounded-md transition-all disabled:opacity-30 disabled:pointer-events-none
            ${avwapOn
              ? 'bg-tv-blue/15 text-tv-blue border border-tv-blue/40 shadow-[0_0_12px_rgba(41,182,246,0.25)]'
              : 'text-tv-muted bg-tv-card border border-tv-border hover:text-tv-text'}`}
        >
          ⚓ AVWAP
        </button>
        <button
          onClick={() => setShowFvg(v => !v)}
          disabled={!daily}
          title="Fair Value Gap zones — gap 3-candle; kotak amber = iFVG (inverted)"
          className={`px-2.5 sm:px-3 py-1 text-xs font-semibold rounded-md transition-all disabled:opacity-30 disabled:pointer-events-none
            ${showFvg
              ? 'bg-tv-purple/15 text-tv-purple border border-tv-purple/40 shadow-[0_0_12px_rgba(167,139,250,0.25)]'
              : 'text-tv-muted bg-tv-card border border-tv-border hover:text-tv-text'}`}
        >
          ▦ FVG
        </button>
        <button
          onClick={() => setShowLevels(v => !v)}
          title="Garis support/resistance otomatis: trigger, konsolidasi, gap, low terbaru, basis harga, low 52 minggu"
          className={`px-2.5 sm:px-3 py-1 text-xs font-semibold rounded-md transition-all
            ${showLevels
              ? 'bg-tv-red/15 text-tv-red border border-tv-red/40 shadow-[0_0_12px_rgba(239,83,80,0.25)]'
              : 'text-tv-muted bg-tv-card border border-tv-border hover:text-tv-text'}`}
        >
          ☰ S/R Auto
        </button>
        <button
          onClick={() => setShowProj(v => !v)}
          disabled={!daily}
          title="Proyeksi: jalur rencana Decision Engine (entry → TP) + kerucut terukur dari kasus historis serupa. Skenario, bukan ramalan harga."
          className={`px-2.5 sm:px-3 py-1 text-xs font-semibold rounded-md transition-all disabled:opacity-30 disabled:pointer-events-none
            ${showProj
              ? 'bg-tv-green/15 text-tv-green border border-tv-green/40 shadow-[0_0_12px_rgba(38,166,154,0.25)]'
              : 'text-tv-muted bg-tv-card border border-tv-border hover:text-tv-text'}`}
        >
          ⤳ Projection
        </button>
        {showProj && <HorizonToggle value={projH} onChange={setProjH} />}
        {showProj && proj && proj.signal !== 'BUY' && proj.take_profit?.length > 0 && (
          <span className="text-[10px] text-tv-yellow" title="Jalur dan Stop digambar memakai rencana ATR, padahal syarat Tren naik belum terpenuhi.">
            Saran {signalLabel(proj.signal)} — jalur hanya ukuran risiko kalau tetap masuk, bukan ajakan beli
          </span>
        )}
        {avwapOn && (
          <span className="flex items-center gap-1 text-[10px]">
            {[['low', 'Low'], ['high', 'High'], ['vol', 'Vol×']].map(([k, lbl]) => (
              <button key={k} onClick={() => presetAnchor(k)}
                className="px-2 py-0.5 rounded border border-tv-border text-tv-muted hover:text-tv-blue hover:border-tv-blue/40 transition-colors">
                {lbl}
              </button>
            ))}
            <span className="text-tv-muted ml-1">
              {avwapAnchor ? <>⚓ <span style={{ color: AVWAP_COLOR }}>{avwapAnchor}</span></> : 'click candle'}
            </span>
          </span>
        )}
        <div className="ml-auto flex items-center gap-2">
          <IndicatorToggle color="#ffc107" label="SMA20" dashed={false} active={showSma20} onClick={() => setShowSma20(v => !v)} />
          <IndicatorToggle color="#9c6bff" label="SMA50" dashed={true}  active={showSma50} onClick={() => setShowSma50(v => !v)} />
          <IndicatorToggle color="#8a8f98" label="Vol"   dashed={false} active={showVol}   onClick={() => setShowVol(v => !v)} />
          <IndicatorToggle color="#9c6bff" label="RSI"   dashed={false} active={showRsi}   onClick={() => setShowRsi(v => !v)} />
          <IndicatorToggle color="#2196f3" label="MACD"  dashed={false} active={showMacd}  onClick={() => setShowMacd(v => !v)} />
          <button onClick={() => setLogScale(v => !v)} title="Skala logaritmik — jarak % yang sama terlihat sama tinggi (berguna untuk rentang bertahun-tahun)"
            className={`px-2 py-1 rounded-md border text-[10px] font-bold transition-all ${logScale ? 'border-tv-border bg-tv-card text-tv-text' : 'border-transparent text-tv-muted opacity-60 hover:opacity-90'}`}>
            LOG
          </button>
          <span className="text-[10px] text-tv-muted tabular-nums ml-2">{sliced.length} hari</span>
        </div>
      </div>

      {/* ── Range performance stats bar ───────────────────────────── */}
      <RangeStats range={range} sliced={sliced} />

      {/* ── Yesterday session card (visible only on 1W range) ─────── */}
      {!compact && range === '1W' && yesterday && today && (
        <YesterdayCard yesterday={yesterday} today={today} />
      )}

      {/* ── Chart card: candlestick + SMA + volume dalam satu canvas ── */}
      <div className="bg-tv-card border border-tv-border rounded-xl overflow-hidden chart-scan p-2 sm:p-3">
        <div
          className={compact ? 'relative h-[200px] sm:h-[clamp(240px,34vh,380px)]' : 'relative'}
          style={{
            ...(compact ? {} : { height: 500 }),
            // panel RSI/MACD menambah tinggi, bukan memeras chart harga
            ...(panes ? { height: `calc(${compact ? 'clamp(240px,34vh,380px)' : '500px'} + ${panes * PANE_H}px)` } : {}),
          }}
        >
          <div ref={containerRef} className="absolute inset-0" />
          <div
            ref={legendRef}
            style={{
              position: 'absolute', top: 4, left: 6, right: 70, zIndex: 20, pointerEvents: 'none',
              fontSize: 11, fontFamily: 'Inter, sans-serif', lineHeight: 1.5, color: '#d1d4dc',
              textShadow: '0 0 4px #131722',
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

      {showLevels && levels && <KeyLevelList data={levels} />}

      {!compact && <ChartGlossary />}
    </div>
  )
}

// ── Glosarium istilah chart ──────────────────────────────────────────────────
// Ditulis untuk pemula: apa artinya, lalu cara bacanya. Sengaja tidak memberi
// instruksi beli/jual — indikator memberi konteks, bukan keputusan.
const GLOSSARY = [
  {
    icon: '𝜑', color: 'text-tv-yellow', term: 'Fibonacci Retracement',
    what: 'Garis-garis mendatar antara titik tertinggi dan terendah dalam 100 hari terakhir, dibagi pada rasio 23,6% · 38,2% · 50% · 61,8% · 78,6%.',
    how: 'Setelah harga bergerak jauh, biasanya ia mundur dulu sebagian sebelum lanjut. Level-level ini adalah tempat harga sering berhenti mundur.',
  },
  {
    icon: '▬', color: 'text-tv-green', term: 'Discount (arsiran hijau)',
    what: 'Area di bawah level 50% — harga sedang berada di paruh bawah rentangnya.',
    how: 'Dianggap "relatif murah" dibanding pergerakan terakhir. Bukan berarti pasti naik — saham yang jatuh terus juga selalu terlihat murah.',
  },
  {
    icon: '▬', color: 'text-tv-red', term: 'Premium (arsiran merah)',
    what: 'Area di atas level 50% — harga di paruh atas rentangnya.',
    how: 'Dianggap "relatif mahal". Pembeli yang masuk di sini menanggung risiko lebih besar karena jarak ke titik tertinggi makin dekat.',
  },
  {
    icon: '▬', color: 'text-tv-yellow', term: 'Golden Pocket (61,8–78,6%)',
    what: 'Pita kuning pekat di dalam area discount.',
    how: 'Bagian yang paling banyak diperhatikan trader. Karena banyak yang menaruh order di situ, harga sering bereaksi di area ini.',
  },
  {
    icon: '⚓', color: 'text-tv-blue', term: 'AVWAP (Anchored VWAP)',
    what: 'Harga rata-rata sejak satu tanggal yang kamu pilih, dibobot volume — jadi hari bervolume besar lebih berpengaruh.',
    how: 'Kira-kira "rata-rata modal" orang yang masuk sejak tanggal itu. Harga di atas garis = mayoritas mereka untung; di bawah = mayoritas rugi.',
  },
  {
    icon: '▦', color: 'text-tv-purple', term: 'FVG (Fair Value Gap)',
    what: 'Celah harga dari tiga candle berurutan yang melompat tanpa transaksi bertemu di tengahnya. Ditampilkan zona yang masih aktif dari ±1 tahun terakhir (maksimal 12 terdekat), memanjang ke kanan sampai area kosong setelah candle terakhir.',
    how: 'Menandai lompatan yang terlalu cepat. Harga cukup sering kembali "mengisi" celah ini sebelum melanjutkan arah.',
  },
  {
    icon: '▦', color: 'text-tv-yellow', term: 'iFVG (inverted FVG)',
    what: 'Kotak amber — FVG yang sudah ditembus harga (ditutup melewatinya). Kotaknya dimulai dari candle yang menembus, karena sejak saat itulah perannya berbalik.',
    how: 'Setelah ditembus, celah itu berganti peran: yang tadinya menahan dari bawah kini menekan dari atas, dan sebaliknya.',
  },
  {
    icon: '☰', color: 'text-tv-red', term: 'S/R Auto',
    what: 'Garis support (hijau) dan resistance (merah) yang dihitung otomatis: trigger konfirmasi (oranye, close yang berulang di atas harga), area konsolidasi, gap yang belum tertutup, low terbaru, basis harga lama, dan low 52 minggu (biru).',
    how: 'Peta tempat harga dulu berhenti atau berbalik — bukan sinyal beli/jual. Close di atas trigger = tanda pertama penurunan berhenti; close di bawah support terdekat = penurunan berlanjut.',
  },
  {
    icon: '⤳', color: 'text-tv-green', term: 'Proyeksi',
    what: 'Garis hijau putus-putus: harga sekarang → area entry → target 1 → target 2, memakai rencana dari Decision Engine. Garis merah = stop loss.',
    how: 'Ini skenario, BUKAN ramalan. Artinya "kalau rencana ini berjalan, jalurnya kira-kira begini" — bukan "harga akan ke sini".',
  },
  {
    icon: '⋯', color: 'text-tv-muted', term: 'Kerucut proyeksi',
    what: 'Garis abu-abu yang melebar ke kanan, diukur dari kasus historis dengan skor & kondisi IHSG serupa. Titik-titik luar = 8 dari 10 kasus berakhir di dalamnya, garis dalam = separuh kasus, putus-putus tengah = nilai tengah.',
    how: 'Menunjukkan ke mana harga biasanya bergerak dalam 5/10/20 hari bursa — bukan ke mana harga PASTI pergi. Kalau nilai tengahnya miring ke bawah, kasus serupa dulu lebih sering turun.',
  },
]

function ChartGlossary() {
  const [open, setOpen] = useState(false)
  return (
    <div className="bg-tv-card border border-tv-border rounded-xl overflow-hidden">
      <button
        onClick={() => setOpen(v => !v)}
        className="w-full flex items-center gap-2 px-4 py-2.5 text-left hover:bg-tv-hover transition-colors"
      >
        <span className="text-xs font-bold text-tv-text">📖 Arti Istilah di Chart</span>
        <span className="text-[10px] text-tv-muted">untuk yang baru mulai</span>
        <span className={`ml-auto text-tv-muted text-xs transition-transform ${open ? 'rotate-90' : ''}`}>›</span>
      </button>

      {open && (
        <div className="border-t border-tv-border divide-y divide-tv-border/60">
          {GLOSSARY.map(g => (
            <div key={g.term} className="px-4 py-3">
              <div className="flex items-center gap-2 mb-1">
                <span className={`${g.color} text-sm w-4 text-center`}>{g.icon}</span>
                <span className="text-xs font-bold text-tv-text">{g.term}</span>
              </div>
              <div className="pl-6 space-y-1">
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

  const RANGE_LABELS = { '1W': '1 Week', '1M': '1 Month', '3M': '3 Months', '6M': '6 Months', '1Y': '1 Year', '3Y': '3 Years', 'All': 'All data' }

  return (
    <div key={range} className="flex flex-wrap items-center gap-x-5 gap-y-1.5 px-4 py-2.5 bg-tv-card border border-tv-border rounded-lg text-xs animate-slide-down">
      {/* Label periode */}
      <span className="text-tv-muted font-medium">{RANGE_LABELS[range]}</span>
      <span className="text-tv-border">|</span>

      {/* Perubahan harga */}
      <div className="flex items-center gap-1.5">
        <span className="text-tv-muted">Change</span>
        <span className={`font-bold tabular-nums ${pos ? 'text-tv-green' : 'text-tv-red'}`}>
          {pos ? '+' : ''}{fmt.price(chg)} ({pos ? '+' : ''}{pct.toFixed(2)}%)
        </span>
      </div>

      {/* Range harga */}
      <div className="flex items-center gap-1.5">
        <span className="text-tv-muted">High</span>
        <span className="font-semibold tabular-nums text-tv-green">{fmt.price(hi)}</span>
      </div>
      <div className="flex items-center gap-1.5">
        <span className="text-tv-muted">Low</span>
        <span className="font-semibold tabular-nums text-tv-red">{fmt.price(lo)}</span>
      </div>

      {/* Avg volume */}
      <div className="flex items-center gap-1.5">
        <span className="text-tv-muted">Avg Vol</span>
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
  const sign = (v) => v > 0 ? '+' : ''

  return (
    <div className="bg-tv-card border border-tv-border rounded-xl p-4">
      <div className="flex items-center gap-2 mb-3">
        <span className="text-[10px] font-bold text-tv-muted uppercase tracking-wider">Session Comparison</span>
        <span className="text-[10px] text-tv-muted/60">yesterday vs latest</span>
      </div>

      <div className="grid grid-cols-2 gap-3">
        {/* Yesterday */}
        <div className="bg-tv-bg rounded-lg p-3 border border-tv-border/50">
          <div className="flex items-center justify-between mb-2">
            <span className="text-[10px] text-tv-muted">Yesterday</span>
            <span className="text-[10px] text-tv-muted">{y.date}</span>
          </div>
          {/* Mini candle visual */}
          <div className="flex items-center gap-2 mb-2">
            <CandleVisual p={y} />
            <div>
              <div className={`text-base font-bold tabular-nums ${cls(yUp)}`}>{fmt.price(y.close)}</div>
              <div className={`text-[11px] font-semibold tabular-nums ${cls(yUp)}`}>
                {sign(yChg)}{fmt.price(yChg)} ({sign(yPct)}{yPct.toFixed(2)}%)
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
            <span className="text-[10px] text-tv-muted">Latest</span>
            <span className="text-[10px] text-tv-muted">{t.date}</span>
          </div>
          <div className="flex items-center gap-2 mb-2">
            <CandleVisual p={t} />
            <div>
              <div className={`text-base font-bold tabular-nums ${cls(tUp)}`}>{fmt.price(t.close)}</div>
              <div className={`text-[11px] font-semibold tabular-nums ${cls(tUp)}`}>
                {sign(tChg)}{fmt.price(tChg)} ({sign(tPct)}{tPct.toFixed(2)}%)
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
          <span className="text-tv-muted">Gap Open (prev close → today open)</span>
          <span className={`font-bold tabular-nums ${gap > 0 ? 'text-tv-green' : 'text-tv-red'}`}>
            {sign(gap)}{fmt.price(gap)} ({sign(gapPct)}{gapPct.toFixed(2)}%)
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
function IndicatorToggle({ color, label, dashed, active, onClick }) {
  return (
    <button
      onClick={onClick}
      title={`${active ? 'Sembunyikan' : 'Tampilkan'} ${label}`}
      className={`flex items-center gap-1.5 px-2 py-1 rounded-md border transition-all duration-200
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
function KeyLevelList({ data }) {
  const res = data.levels.filter(l => l.side === 'resistance').reverse()
  const sup = data.levels.filter(l => l.side === 'support')
  const pct = p => ((p - data.close) / data.close * 100).toFixed(1)
  const Row = ({ l }) => (
    <div className="flex items-center gap-2 text-xs py-0.5">
      <span className="w-2.5 h-0.5 rounded shrink-0" style={{ background: levelColor(l) }} />
      <span className="text-tv-text truncate">{levelText(l)}</span>
      <span className="ml-auto tabular-nums text-tv-muted">{pct(l.price) > 0 ? '+' : ''}{pct(l.price)}%</span>
    </div>
  )
  return (
    <div className="bg-tv-card border border-tv-border rounded-xl px-4 py-3">
      <div className="flex items-baseline gap-2 mb-1.5">
        <span className="text-xs font-semibold text-tv-text">Support / Resistance otomatis</span>
        <span className="text-[10px] text-tv-muted">data s/d {data.date} · ATR {fmt.price(data.atr)}</span>
      </div>
      {res.map(l => <Row key={l.name} l={l} />)}
      <div className="flex items-center gap-2 text-xs py-1 my-0.5 border-y border-dashed border-tv-border text-tv-muted">
        ▸ Harga sekarang <span className="ml-auto tabular-nums text-tv-text font-semibold">{fmt.price(data.close)}</span>
      </div>
      {sup.map(l => <Row key={l.name} l={l} />)}
      {!data.levels.length && <div className="text-xs text-tv-muted">Data belum cukup untuk menentukan level.</div>}
    </div>
  )
}
