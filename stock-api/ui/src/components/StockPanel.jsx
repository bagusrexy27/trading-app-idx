import { IconWarning } from './icons'
import { useState, useEffect, useLayoutEffect, useCallback, useRef, lazy, Suspense, memo } from 'react'
import { api } from '../api'
import { RR_NOTE, fmt, colorOf, signalLabel, regimeLabel, regimeDetail, showPlan, noPlanText, fmtDateId, liquidityText, freshnessInfo, updatedStamp } from '../utils'
import { getRiskProfile, setRiskProfile, planBlock } from '../money'
import UjiStatus from './UjiStatus'
import RiskCalc from './RiskCalc'
import ReportUpload from './ReportUpload'
import Advisor from './Advisor'

// Chart history: everything stored (daily bars since 2020 ≈ 1.650).
const CHART_BARS = 2000

// Chart selalu ter-mount di atas panel — lazy sekali, jangan unmount saat ganti tab.
const ChartTab   = lazy(() => import('./ChartTab'))

const PANELS = [
  { id: 'decision',   label: 'Saran' },
  { id: 'risk',       label: 'Risiko' },
  { id: 'reports',    label: 'Laporan' },
]

// ChartPane dibungkus memo; hanya terima prices/symbol (SMA dihitung ChartTab).
// Jangan tambahkan prop baru yang dibuat inline (object/array literal).
const ChartPane = memo(function ChartPane({ prices, symbol, adjustments }) {
  return (
    <Suspense fallback={<TabLoading />}>
      <ChartTab data={{ prices, adjustments }} symbol={symbol} compact />
    </Suspense>
  )
})

export default function StockPanel({ symbol, onDeleted, onUpdated, showToast }) {
  const [tab, setTab]         = useState('decision')
  const [data, setData]       = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError]     = useState(null)
  const [updating, setUpdating] = useState(false)
  const [aiResult, setAiResult]   = useState(null)
  const [aiLoading, setAiLoading] = useState(false)
  const [aiOpen, setAiOpen]       = useState(false)
  const [autoRefresh, setAutoRefresh] = useState(false)
  const [lastRefresh, setLastRefresh] = useState(null)
  const hasDataRef = useRef(false)

  // The tab bar sticks directly under the header, whose height changes as it
  // wraps on narrow screens. Measured on every commit + on resize rather than
  // with a ResizeObserver: RO delivery is tied to a rendering opportunity, so it
  // goes stale in embedded/background frames.
  const headerRef = useRef(null)
  const [headerH, setHeaderH] = useState(0)
  const measureHeader = useCallback(() => setHeaderH(headerRef.current?.offsetHeight ?? 0), [])
  // Re-measure every commit (no dep array) — but register the listener once,
  // or every render tears it down and re-adds it.
  useLayoutEffect(measureHeader)
  useEffect(() => {
    window.addEventListener('resize', measureHeader)
    return () => window.removeEventListener('resize', measureHeader)
  }, [])

  // Core + SMA untuk chart permanen di-load awal.
  // Jangan set loading=true kalau data sudah ada — itu unmount ChartPane & reset zoom.
  const load = async () => {
    const cold = !hasDataRef.current
    if (cold) setLoading(true)
    setError(null)
    try {
      const [summary, pricesResp, decision] = await Promise.all([
        api.analysis.summary(symbol),
        api.stocks.get(symbol, CHART_BARS),
        api.analysis.decision(symbol),
      ])
      setData(d => ({
        ...(d || {}),
        summary,
        prices: pricesResp?.prices || [],
        adjustments: pricesResp?.adjustments || [],
        decision,
      }))
      hasDataRef.current = true
    } catch (e) {
      setError(e.message)
    } finally {
      if (cold) setLoading(false)
      setLastRefresh(new Date())
    }
  }

  useEffect(() => { hasDataRef.current = false; setData(null); load() }, [symbol])

  // Prefetch menyusut: chart (sma) sudah di awal; sisa hanya risk.
  const TAB_NEEDS = {
    risk:       ['atr'],
  }

  useEffect(() => {
    if (!data) return
    const needs = (TAB_NEEDS[tab] || []).filter(k => data[k] === undefined)
    if (!needs.length) return
    const fetchers = {
      atr:  () => api.analysis.atr(symbol, 300).then(r => r?.data || []),
    }
    let alive = true
    Promise.all(needs.map(k => fetchers[k]().catch(() => [])))
      .then(vals => {
        if (!alive) return
        setData(d => d ? { ...d, ...Object.fromEntries(needs.map((k, i) => [k, vals[i]])) } : d)
      })
    return () => { alive = false }
  }, [tab, data, symbol])

  useEffect(() => { setAiResult(null); setAiOpen(false); setTab('decision') }, [symbol])

  useEffect(() => {
    if (!autoRefresh) return
    const id = setInterval(() => load(), 15 * 60 * 1000)
    return () => clearInterval(id)
  }, [autoRefresh, symbol])

  const handleAI = async () => {
    setAiOpen(true)
    if (aiResult) return
    setAiLoading(true)
    try {
      const r = await api.analysis.ai(symbol)
      setAiResult(r)
    } catch (e) {
      showToast(e.message, 'error')
      setAiOpen(false)
    } finally {
      setAiLoading(false)
    }
  }

  const refreshAI = async () => {
    setAiLoading(true)
    try {
      const r = await api.analysis.ai(symbol)
      setAiResult(r)
    } catch (e) {
      showToast(e.message, 'error')
    } finally {
      setAiLoading(false)
    }
  }

  const handleUpdate = async () => {
    setUpdating(true)
    try {
      const r = await api.stocks.update(symbol)
      showToast(`${symbol}: ${r.added} candle baru`)
      await load()
      onUpdated?.()
    } catch (e) {
      showToast(e.message, 'error')
    } finally {
      setUpdating(false)
    }
  }

  const handleDelete = async () => {
    if (!confirm(`Hapus ${symbol} dari daftar pantau?`)) return
    try {
      await api.stocks.delete(symbol)
      onDeleted?.()
    } catch (e) {
      showToast(e.message, 'error')
    }
  }

  if (loading) return (
    <div className="flex items-center justify-center h-full">
      <div className="flex flex-col items-center gap-3 text-tv-muted">
        <div className="w-8 h-8 border-2 border-tv-border border-t-tv-blue rounded-full animate-spin" />
        <span className="text-sm">Memuat {symbol}…</span>
      </div>
    </div>
  )

  if (error) return (
    <div className="flex items-center justify-center h-full">
      <div className="text-center text-tv-red">
        <p className="text-sm font-medium">{error}</p>
        <button onClick={load} className="mt-4 px-4 py-2 text-xs bg-tv-card border border-tv-border rounded-lg hover:border-tv-blue transition-colors text-tv-text">
          Coba lagi
        </button>
      </div>
    </div>
  )

  const { summary } = data
  const p = summary.price
  const c = summary.changes['1d']
  const dec = data.decision?.decision
  const signalNow = dec?.signal
  const buyish = signalNow === 'BUY'
  const avoidish = signalNow === 'SELL'
  const verdictLabel = signalLabel(signalNow || 'WAIT')
  const verdictTone = buyish
    ? { wrap: 'bg-tv-green/5 border-tv-green/20', text: 'text-tv-green' }
    : avoidish
      ? { wrap: 'bg-tv-red/5 border-tv-red/20', text: 'text-tv-red' }
      : { wrap: 'bg-tv-yellow/5 border-tv-yellow/20', text: 'text-tv-yellow' }

  return (
    <div className="flex flex-col min-h-full">
      {/* ── Header ─────────────────────────────────────────────── */}
      <div ref={headerRef} className="sticky top-0 z-20 glass border-b border-tv-border">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 px-3 sm:px-5 py-2.5 sm:py-3">
          <div className="flex items-center gap-2">
            <span className="text-xl font-medium">{symbol}</span>
            <span className="text-[10px] text-tv-muted bg-tv-bg border border-tv-border px-2 py-0.5 rounded">
              {summary.exchange}
            </span>
            {data.decision?.syariah && (
              <span className="text-[10px] font-medium px-2 py-0.5 rounded bg-tv-green/10 text-tv-green border border-tv-green/30">Syariah</span>
            )}
          </div>

          <div className="flex items-baseline gap-2">
            <span className="text-2xl font-medium tabular-nums">{fmt.price(p.close)}</span>
            <div className={`text-sm font-semibold tabular-nums ${colorOf(c.pct)}`}>
              {fmt.chg(c.change)} ({fmt.pct(c.pct)})
            </div>
          </div>

          <div className="hidden xl:flex items-center gap-3 text-[11px] text-tv-muted border-l border-tv-border pl-4">
            <span>O <b className="text-tv-text">{fmt.price(p.open)}</b></span>
            <span>H <b className="text-tv-green">{fmt.price(p.high)}</b></span>
            <span>L <b className="text-tv-red">{fmt.price(p.low)}</b></span>
            <span>V <b className="text-tv-text">{fmt.vol(p.volume)}</b></span>
          </div>

          <div className="ml-auto flex items-center gap-2">
            <div className="hidden lg:flex flex-col items-end text-[11px] text-tv-muted leading-tight">
              <span>{p.date}</span>
              {lastRefresh && (
                <span>{updatedStamp(lastRefresh)}</span>
              )}
            </div>
            <button
              onClick={() => setAutoRefresh(v => !v)}
              title={autoRefresh ? 'Matikan muat ulang otomatis' : 'Muat ulang otomatis tiap 15 menit'}
              className={`hidden sm:flex items-center gap-1 px-2.5 py-1.5 text-xs rounded-lg border transition
                ${autoRefresh
                  ? "bg-tv-green/10 border-tv-green/30 text-tv-green"
                  : "bg-tv-bg border-tv-border text-tv-muted hover:text-tv-text"}`}
            >
              Auto
            </button>
            <button
              onClick={handleAI}
              disabled={aiLoading}
              className="px-3 py-1.5 text-xs font-medium rounded-lg bg-tv-purple/10 border border-tv-purple/30
                text-tv-purple hover:bg-tv-purple/20 transition disabled:opacity-40 hidden sm:flex"
            >
              {aiLoading ? 'Menganalisa…' : 'Ulasan otomatis'}
            </button>
            <button
              onClick={handleUpdate}
              disabled={updating}
              className="px-3 py-1.5 text-xs font-medium rounded-lg bg-tv-bg border border-tv-border
                text-tv-muted hover:text-tv-blue hover:border-tv-blue/40 transition disabled:opacity-40"
            >
              {updating ? '…' : 'Perbarui'}
            </button>
            <a
              href={api.stocks.exportUrl(symbol)}
              download
              title="Ekspor CSV"
              className="px-3 py-1.5 text-xs font-medium rounded-lg bg-tv-bg border border-tv-border
                text-tv-muted hover:text-tv-green hover:border-tv-green/40 transition"
            >
              CSV
            </a>
            <MoreMenu onDelete={handleDelete} onAI={handleAI} />
          </div>
        </div>
      </div>

        {/* Panel keputusan: 3 baris. Sengaja tidak sticky: panel ini ikut alur
            halaman (header → rencana → chart) supaya tidak menutupi legend chart
            saat di-scroll. Hanya baris identitas di atas yang sticky. */}
        {dec && (() => {
          const d = data.decision
          const cal = d?.calibration
          const reg = cal?.regime ?? (dec.note ? 'down' : null)
          const lbl = regimeLabel(dec.signal, reg)
          const fresh = freshnessInfo(d?.freshness)
          const liq = liquidityText(d)
          const passN = dec.components?.filter(c => c.score === 100).length ?? 0
          return (
            <div data-testid="decision-panel" className={`px-3 sm:px-5 py-2 sm:py-2.5 border-b space-y-1 ${verdictTone.wrap}`}>
              <div className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5">
                <span className={`text-sm font-medium ${verdictTone.text}`}>{verdictLabel}</span>
                <span className="text-xs text-tv-muted">{passN}/4 syarat</span>
                {!showPlan(dec.signal) && noPlanText(dec.signal) && <span className="text-xs text-tv-muted">{noPlanText(dec.signal)}</span>}
                {dec.as_of && <span className="ml-auto font-mono text-xs text-tv-muted tabular-nums">per close {fmtDateId(dec.as_of, true)}</span>}
              </div>
              <div className="flex flex-wrap items-center gap-x-4 gap-y-0.5">
                {dec.signal === 'BUY'
                  ? (lbl
                    ? <span className="text-xs text-tv-yellow flex items-center gap-1.5" title={regimeDetail(dec.signal, reg, cal)}><IconWarning size={14} />{lbl}</span>
                    : (dec.note && <span className="text-xs text-tv-yellow flex items-center gap-1.5"><IconWarning size={14} />{dec.note}</span>))
                  : (reg === 'down' || reg === 'up') && <span className="text-xs text-tv-muted">{reg === 'down' ? 'IHSG < MA50' : 'IHSG ≥ MA50'}</span>}
                <UjiStatus />
              </div>
              <div className="flex flex-wrap items-center gap-x-4 gap-y-0.5 text-xs text-tv-muted tabular-nums">
                {liq && <span>{liq}</span>}
                {fresh && <span className={fresh.stale ? 'text-tv-yellow' : ''}>{fresh.text}</span>}
              </div>
            </div>
          )
        })()}

      {dec && showPlan(dec.signal) && <PlanBlock dec={dec} />}

      {aiOpen && (
        <AIPanel result={aiResult} loading={aiLoading} onClose={() => setAiOpen(false)} onRefresh={refreshAI} />
      )}

      {/* Chart permanen — tidak unmount saat ganti panel */}
      {/* isolate: z-index legend/toolbar chart tetap di dalam blok chart,
          tidak bersaing dengan header sticky */}
      <div className="isolate border-b border-tv-border flex-shrink-0">
        <ChartPane
          prices={data.prices}
          adjustments={data.adjustments}
          symbol={symbol}
        />
      </div>

      {/* Panel tabs */}
      <div
        className="sticky z-10 flex border-b border-tv-border px-2 sm:px-4 glass overflow-x-auto"
        style={{ top: headerH }}
      >
        {PANELS.map(t => (
          <button
            key={t.id}
            onClick={() => setTab(t.id)}
            className={`px-4 py-2.5 text-xs font-semibold border-b-2 transition-colors
              ${tab === t.id
                ? 'text-tv-blue border-tv-blue'
                : 'text-tv-muted border-transparent hover:text-tv-text'}`}
          >
            {t.label}
          </button>
        ))}
      </div>

      <div className="flex-1">
        <div key={tab} className="animate-slide-up">
          {(() => {
            const extrasReady = (TAB_NEEDS[tab] || []).every(k => data[k] !== undefined)
            return (
              <Suspense fallback={<TabLoading />}>
                {tab === 'decision'   && <Advisor symbol={symbol} decisionData={data.decision} />}
                {tab === 'risk'    && (extrasReady ? <RiskCalc data={data} /> : <TabLoading />)}
                {tab === 'reports' && <ReportUpload symbol={symbol} showToast={showToast} />}
              </Suspense>
            )
          })()}
        </div>
      </div>
    </div>
  )
}

function MoreMenu({ onDelete, onAI }) {
  const [open, setOpen] = useState(false)
  const ref = useRef(null)
  useEffect(() => {
    if (!open) return
    const onDoc = e => { if (!ref.current?.contains(e.target)) setOpen(false) }
    const onKey = e => { if (e.key === 'Escape') { setOpen(false); ref.current?.querySelector('button')?.focus() } }
    document.addEventListener('mousedown', onDoc)
    document.addEventListener('keydown', onKey)
    return () => { document.removeEventListener('mousedown', onDoc); document.removeEventListener('keydown', onKey) }
  }, [open])
  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        aria-label="Menu lainnya"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen(v => !v)}
        className="px-2.5 py-1.5 text-xs font-medium rounded-lg bg-tv-bg border border-tv-border text-tv-muted hover:text-tv-text transition"
      >
        ⋯
      </button>
      {open && (
        <div role="menu" className="absolute right-0 top-full mt-1 z-30 min-w-[9rem] rounded-lg border border-tv-border bg-tv-card p-1 shadow-[0_8px_24px_rgba(0,0,0,0.35)]">
          {/* Layar < sm: tombol header "Ulasan otomatis" tersembunyi, jadi tersedia di sini */}
          <button
            type="button"
            role="menuitem"
            onClick={() => { setOpen(false); onAI() }}
            className="sm:hidden w-full text-left px-3 py-1.5 text-xs rounded-md text-tv-text hover:bg-tv-hover"
          >
            Ulasan otomatis
          </button>
          <button
            type="button"
            role="menuitem"
            onClick={() => { setOpen(false); onDelete() }}
            className="w-full text-left px-3 py-1.5 text-xs rounded-md text-tv-red hover:bg-tv-hover"
          >
            Hapus dari daftar
          </button>
        </div>
      )}
    </div>
  )
}

const rp = n => fmt.idr(n).replace('Rp', 'Rp ')

function PlanBlock({ dec }) {
  const [profile, setProfile] = useState(() => getRiskProfile())
  const [editing, setEditing] = useState(false)
  const b = planBlock(dec, profile)
  if (!b) return null
  const update = (k, v) => {
    const n = parseFloat(String(v).replace(',', '.'))
    const next = { ...profile, [k]: Number.isFinite(n) && n > 0 ? n : profile[k] }
    setProfile(next); setRiskProfile(next)
  }
  const inputCls = 'bg-tv-input border border-tv-border rounded-md px-2 py-1 text-xs outline-none focus:border-tv-blue tabular-nums'
  return (
    <div className="px-3 sm:px-5 py-3 border-b border-tv-border space-y-1.5">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <div className="text-xs font-medium text-tv-sub">Rencana ATR — hasil aturan, bukan peluang</div>
        <div className="text-xs text-tv-muted tabular-nums flex flex-wrap items-center gap-x-2 gap-y-1">
          {editing ? (
            <>
              <label className="flex items-center gap-1">Modal Rp
                <input aria-label="Modal (Rp)" inputMode="numeric" defaultValue={profile.modal} onBlur={e => update('modal', e.target.value)} className={`${inputCls} w-28`} />
              </label>
              <label className="flex items-center gap-1">risiko
                <input aria-label="Risiko per trade (%)" inputMode="decimal" defaultValue={profile.riskPct} onBlur={e => update('riskPct', e.target.value)} className={`${inputCls} w-14`} />%
              </label>
              <button type="button" onClick={() => setEditing(false)} className="text-tv-blue hover:underline">selesai</button>
            </>
          ) : (
            <>
              <span>Modal {rp(profile.modal)} · risiko {fmt.num(profile.riskPct, 1)}%</span>
              <button type="button" onClick={() => setEditing(true)} className="text-tv-blue hover:underline">[ubah]</button>
            </>
          )}
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-tv-muted tabular-nums">
        <span>Acuan <b className="text-tv-text">{fmt.price(b.entry)}</b></span>
        <span className="text-tv-border">·</span>
        <span>Stop <b className="text-tv-red">{fmt.price(b.stop)}</b> ({fmt.pct(b.stopPct, 1)})</span>
        <span className="text-tv-border">·</span>
        <span>Target <b className="text-tv-green">{fmt.price(b.target)}</b> ({fmt.pct(b.targetPct, 1)})</span>
        <span className="text-tv-border">·</span>
        <span title={RR_NOTE}>R:R <b className="text-tv-text">{fmt.rr(dec.risk_reward)}</b></span>
      </div>
      <div className="text-xs text-tv-muted tabular-nums">
        {b.lots > 0
          ? `${b.lots} lot (${b.shares.toLocaleString('id-ID')} lbr) · modal pakai ${rp(b.modalUsed)} · rugi nyata kalau stop kena ${rp(b.actualRisk)} (anggaran ${rp(b.riskBudget)})`
          : 'Modal belum cukup untuk 1 lot dengan risiko ini'}
      </div>
      {b.resistance != null && (
        <div className="text-xs text-tv-muted tabular-nums">
          Resistance terdekat {fmt.price(b.resistance)} ({fmt.pct(b.resistancePct, 1)})
          {b.resistanceBelowTarget && <span className="text-tv-yellow"> — di bawah target</span>}
        </div>
      )}
    </div>
  )
}

function TabLoading() {
  return (
    <div className="flex items-center justify-center h-40 text-tv-muted">
      <div className="w-6 h-6 border-2 border-tv-border border-t-tv-blue rounded-full animate-spin" />
    </div>
  )
}

function AIPanel({ result, loading, onClose, onRefresh }) {
  const renderMarkdown = (text) => {
    const parts = text.split(/(\*\*[^*]+\*\*)/g)
    return parts.map((part, i) => {
      if (part.startsWith('**') && part.endsWith('**')) {
        return <strong key={i} className="text-tv-text font-semibold">{part.slice(2, -2)}</strong>
      }
      return part
    })
  }

  return (
    <div className="animate-slide-down border-b border-tv-purple/20 bg-tv-purple/5">
      <div className="px-5 py-4">
        <div className="flex items-center justify-between mb-3">
          <div className="flex items-center gap-2">
            <span className="text-tv-purple font-medium text-sm">Ulasan otomatis</span>
            <span className="text-[10px] text-tv-muted bg-tv-purple/10 border border-tv-purple/20 px-2 py-0.5 rounded">
              berbasis aturan
            </span>
            {result && (
              <span className="text-[10px] text-tv-muted">Dibuat {result.generated}</span>
            )}
          </div>
          <div className="flex items-center gap-2">
            {result && !loading && (
              <button onClick={onRefresh} className="text-[11px] text-tv-muted hover:text-tv-purple transition-colors">
                Muat ulang
              </button>
            )}
            <button onClick={onClose} className="text-tv-muted hover:text-tv-text transition-colors text-lg leading-none">×</button>
          </div>
        </div>
        {loading ? (
          <div className="flex items-center gap-3 py-3">
            <div className="w-5 h-5 border-2 border-tv-purple/20 border-t-tv-purple rounded-full animate-spin" />
            <span className="text-sm text-tv-muted">Menganalisa data teknikal…</span>
          </div>
        ) : result ? (
          <div className="text-sm text-tv-muted leading-relaxed whitespace-pre-line animate-fade-in">
            {renderMarkdown(result.analysis)}
          </div>
        ) : null}
      </div>
    </div>
  )
}
