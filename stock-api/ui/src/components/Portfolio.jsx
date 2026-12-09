import { useState, useEffect, useCallback } from 'react'
import { api } from '../api'
import { fmt, colorOf } from '../utils'
import { IconWarning, IconArrowUp, IconArrowDown, IconEdit, IconTrash } from './icons'
import MoneyInput from './MoneyInput'
import { positionPnL, portfolioTotals } from '../money'

const STORAGE_KEY = 'idx_portfolio_v1'

function loadPositions() {
  try { return JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]') } catch { return [] }
}
function savePositions(p) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(p))
}

export default function Portfolio({ showToast }) {
  const [positions, setPositions] = useState(loadPositions)
  const [prices, setPrices]       = useState({})
  const [showAdd, setShowAdd]     = useState(false)
  const [editing, setEditing]     = useState(null)

  // Fetch latest prices for all held symbols
  const refreshPrices = useCallback(async () => {
    if (positions.length === 0) return
    try {
      const data = await api.stocks.list()
      const map = {}
      ;(data || []).forEach(s => { map[s.symbol] = s.last_close })
      setPrices(map)
    } catch (e) {
      showToast(e.message, 'error')
    }
  }, [positions, showToast])

  useEffect(() => { refreshPrices() }, [refreshPrices])

  const addPosition = (pos) => {
    const next = [...positions, { ...pos, id: Date.now() }]
    setPositions(next)
    savePositions(next)
    setShowAdd(false)
    showToast(`${pos.symbol} ditambahkan ke portofolio`)
  }

  const updatePosition = (pos) => {
    const next = positions.map(p => p.id === editing.id ? { ...p, ...pos } : p)
    setPositions(next)
    savePositions(next)
    setEditing(null)
    showToast(`${pos.symbol} diperbarui`)
  }

  const removePosition = (pos) => {
    if (!confirm(`Hapus ${pos.symbol} dari portofolio?`)) return
    const next = positions.filter(p => p.id !== pos.id)
    setPositions(next)
    savePositions(next)
  }

  // Compute derived values
  const enriched = positions.map(pos => ({ ...pos, ...positionPnL(pos, prices[pos.symbol] ?? pos.buyPrice) }))
  const breached = enriched.filter(p => p.stopHit)

  const { invest: totalInvest, cur: totalCur, pnl: totalPnl, pct: totalPct } = portfolioTotals(enriched)
  const best  = enriched.reduce((b, p) => (!b || p.pnlPct > b.pnlPct) ? p : b, null)
  const worst = enriched.reduce((w, p) => (!w || p.pnlPct < w.pnlPct) ? p : w, null)

  return (
    <div className="p-5 space-y-5 animate-fade-in">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-base font-medium">Portofolio</h2>
          <p className="text-xs text-tv-muted mt-0.5">Posisi saham dan untung rugi kamu</p>
        </div>
        <button
          onClick={() => setShowAdd(true)}
          className="px-4 py-2 text-xs font-semibold bg-tv-blue rounded-lg text-white hover:bg-tv-blue/80 transition-colors"
        >
          Tambah posisi
        </button>
      </div>

      {/* Summary cards */}
      {positions.length > 0 && (
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          {[
            { label: 'Total modal',  value: fmt.price(totalInvest), color: 'text-tv-text' },
            { label: 'Nilai sekarang',   value: fmt.price(totalCur),    color: 'text-tv-text' },
            { label: 'Total untung rugi',       value: `${fmt.price(totalPnl)} (${fmt.pct(totalPct)})`, color: colorOf(totalPnl) },
            { label: 'Posisi',          value: `${positions.length} saham`, color: 'text-tv-text' },
          ].map((c, i) => (
            <div key={c.label}
              className="border border-tv-border rounded-2xl shadow-[0_8px_24px_rgba(0,0,0,0.35)] p-4 animate-slide-up"
              style={{ animationDelay: `${i * 0.07}s` }}
            >
              <div className="text-[10px] text-tv-muted font-medium mb-1.5">{c.label}</div>
              <div className={`text-sm font-medium tabular-nums ${c.color}`}>{c.value}</div>
            </div>
          ))}
        </div>
      )}

      {/* Stop-loss breach warning */}
      {breached.length > 0 && (
        <div className="border border-tv-red/40 bg-tv-red/5 rounded-xl p-4 animate-fade-in">
          <div className="flex items-center gap-2 mb-1.5">
            <IconWarning size={16} className="text-tv-red" />
            <span className="text-sm font-medium text-tv-red">Stop loss tertembus ({breached.length} posisi)</span>
          </div>
          <p className="text-xs text-tv-muted leading-relaxed">
            {breached.map(p => `${p.symbol} (${fmt.pct(p.pnlPct, 1)})`).join(' · ')} sudah turun lebih dari batas -7%.
            Aturan disiplin: <b className="text-tv-text">potong kecil sebelum jadi besar</b> — evaluasi keluar, jangan average down.
          </p>
        </div>
      )}

      {/* Best/Worst */}
      {best && worst && best.symbol !== worst.symbol && (
        <div className="grid grid-cols-2 gap-3">
          <div className="border border-tv-green/20 rounded-2xl shadow-[0_8px_24px_rgba(0,0,0,0.35)] p-3 flex items-center gap-3">
            <IconArrowUp size={18} className="text-tv-green" />
            <div>
              <div className="text-[10px] text-tv-muted">Kinerja terbaik</div>
              <div className="text-sm font-medium">{best.symbol}</div>
              <div className="text-xs text-tv-green font-semibold">{fmt.pct(best.pnlPct)}</div>
            </div>
          </div>
          <div className="border border-tv-red/20 rounded-2xl shadow-[0_8px_24px_rgba(0,0,0,0.35)] p-3 flex items-center gap-3">
            <IconArrowDown size={18} className="text-tv-red" />
            <div>
              <div className="text-[10px] text-tv-muted">Kinerja terburuk</div>
              <div className="text-sm font-medium">{worst.symbol}</div>
              <div className={`text-xs font-semibold ${colorOf(worst.pnlPct)}`}>{fmt.pct(worst.pnlPct)}</div>
            </div>
          </div>
        </div>
      )}

      {/* Positions table */}
      {positions.length === 0 ? (
        <div className="text-center py-20 text-tv-muted">
          <p className="text-sm font-medium">Belum ada posisi</p>
          <p className="text-xs mt-1">Klik "Tambah posisi" untuk mulai mencatat portofolio</p>
        </div>
      ) : (
        <div className="border border-tv-border rounded-2xl shadow-[0_8px_24px_rgba(0,0,0,0.35)] overflow-hidden">
          <div className="flex items-center justify-between px-4 py-2.5 border-b border-tv-border">
            <span className="text-[10px] font-medium text-tv-muted">Posisi ({positions.length})</span>
            <button onClick={refreshPrices} className="text-[10px] text-tv-muted hover:text-tv-blue transition-colors">Muat ulang harga</button>
          </div>
          <table className="w-full">
            <thead>
              <tr className="border-b border-tv-border">
                {['Saham', 'Lot', 'Rata-rata', 'Harga kini', 'Modal', 'Nilai', 'Untung rugi', '%', ''].map(h => (
                  <th key={h} className="text-[10px] text-tv-muted font-medium px-3 py-2 text-left">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {enriched.map((pos, i) => (
                <tr key={pos.id}
                  className={`border-b border-tv-border/50 last:border-0 hover:bg-tv-hover transition-colors animate-slide-up ${pos.stopHit ? 'bg-tv-red/5' : ''}`}
                  style={{ animationDelay: `${i * 0.04}s` }}
                >
                  <td className="px-3 py-2.5">
                    <div className="flex items-center gap-1.5">
                      <span className="font-medium text-sm text-tv-text">{pos.symbol}</span>
                      {pos.stopHit && (
                        <span className="text-[9px] font-medium px-1.5 py-0.5 rounded-full bg-tv-red/15 text-tv-red border border-tv-red/40">
                          STOP LOSS
                        </span>
                      )}
                    </div>
                    {pos.buyDate && <div className="text-[10px] text-tv-muted">{pos.buyDate}</div>}
                  </td>
                  <td className="px-3 py-2.5 text-xs tabular-nums">{fmt.num(pos.lots, 0)}</td>
                  <td className="px-3 py-2.5 text-xs tabular-nums">{fmt.price(pos.buyPrice)}</td>
                  <td className="px-3 py-2.5 text-xs tabular-nums">{fmt.price(pos.cur)}</td>
                  <td className="px-3 py-2.5 text-xs tabular-nums text-tv-muted">{fmt.price(pos.invest)}</td>
                  <td className="px-3 py-2.5 text-xs tabular-nums font-semibold">{fmt.price(pos.curVal)}</td>
                  <td className={`px-3 py-2.5 text-xs tabular-nums font-semibold ${colorOf(pos.pnl)}`}>{fmt.chg(pos.pnl)}</td>
                  <td className={`px-3 py-2.5 text-xs tabular-nums font-medium ${colorOf(pos.pnlPct)}`}>
                    {fmt.pct(pos.pnlPct)}
                  </td>
                  <td className="px-3 py-2.5 whitespace-nowrap">
                    <button onClick={() => setEditing(pos)} title="Ubah" className="text-tv-muted hover:text-tv-blue transition-colors px-1"><IconEdit size={14} /></button>
                    <button onClick={() => removePosition(pos)} title="Hapus" className="text-tv-muted hover:text-tv-red transition-colors px-1"><IconTrash size={14} /></button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {showAdd && <PositionModal onSave={addPosition} onClose={() => setShowAdd(false)} />}
      {editing && <PositionModal initial={editing} onSave={updatePosition} onClose={() => setEditing(null)} />}
    </div>
  )
}

function PositionModal({ initial, onSave, onClose }) {
  const [symbol, setSymbol] = useState(initial?.symbol ?? '')
  const [lots,   setLots]   = useState(initial ? String(initial.qty / 100) : '')
  const [avg,    setAvg]    = useState(initial ? String(initial.buyPrice) : '')

  const handle = (e) => {
    e.preventDefault()
    if (!symbol.trim() || !(+lots > 0) || !(+avg > 0)) return
    // 1 lot = 100 lembar; avg price boleh desimal (mis. 615.02)
    onSave({ symbol: symbol.trim().toUpperCase(), qty: +lots * 100, buyPrice: +avg })
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 animate-fade-in"
      onClick={e => e.target === e.currentTarget && onClose()}>
      <div className="bg-tv-card border border-tv-border rounded-2xl p-6 w-80 animate-slide-up shadow-2xl">
        <div className="text-sm font-medium mb-4">{initial ? 'Ubah posisi' : 'Tambah posisi'}</div>
        <form onSubmit={handle} className="space-y-3">
          {[
            { label: 'Kode saham',            value: symbol, set: setSymbol, type: 'text',   ph: 'BBCA' },
            { label: 'Jumlah (lot)',         value: lots,   set: setLots,   type: 'number', ph: '39' },
            { label: 'Harga rata-rata', value: avg,    set: setAvg,    type: 'money',  ph: '615,02' },
          ].map(f => (
            <div key={f.label}>
              <label className="text-[10px] text-tv-muted font-medium block mb-1">{f.label}</label>
              {f.type === 'money' ? (
                <MoneyInput decimals value={f.value} onChange={f.set} placeholder={f.ph}
                  className="w-full bg-tv-input border border-tv-border rounded-lg px-3 py-2 text-sm outline-none focus:border-tv-blue transition-colors" />
              ) : (
                <input
                  type={f.type}
                  step={f.type === 'number' ? 'any' : undefined}
                  value={f.value}
                  onChange={e => f.set(e.target.value)}
                  placeholder={f.ph}
                  className="w-full bg-tv-input border border-tv-border rounded-lg px-3 py-2 text-sm outline-none focus:border-tv-blue transition-colors"
                />
              )}
            </div>
          ))}
          <div className="flex gap-2 pt-2">
            <button type="button" onClick={onClose}
              className="flex-1 py-2 text-xs rounded-lg border border-tv-border text-tv-muted hover:text-tv-text transition-colors">
              Batal
            </button>
            <button type="submit"
              className="flex-1 py-2 text-xs rounded-lg bg-tv-blue text-white font-semibold hover:bg-tv-blue/80 transition-colors">
              {initial ? 'Simpan' : 'Tambah'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
