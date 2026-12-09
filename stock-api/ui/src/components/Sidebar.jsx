import { useEffect, useState } from 'react'
import { fmt, colorOf } from '../utils'
import {
  IconToday, IconMarket, IconPortfolio, IconPractice, IconBook, IconCoin, IconRapor,
  IconAlerts, IconPlus, IconChevronLeft, IconChevronRight, IconWatchlist, IconSearch,
} from './icons'

const PANEL_KEY = 'idx-panel-open'
const RAIL_W = 60
const PANEL_W = 232

// Rail ikon 60px selalu terlihat; panel watchlist 232px dibuka/tutup via chevron
// (disimpan di localStorage). Di mobile panel jadi drawer lewat tombol topbar.
export default function Sidebar({
  stocks, selected, activeView, loading, panelOpen, onPanelOpenChange,
  onSelect, onAdd, onUpdateAll, onOpenAlerts,
  onViewToday, onViewOverview, onViewPortfolio, onViewDividends, onViewPractice, onViewGlossary, onViewRapor,
  mobileDrawer, onCloseMobile,
}) {
  const [search, setSearch] = useState('')
  const filtered = (stocks || []).filter(s =>
    !search || s.symbol.toLowerCase().includes(search.toLowerCase())
  )

  const open = mobileDrawer ? true : panelOpen

  return (
    <>
      {/* Mobile drawer backdrop */}
      {mobileDrawer && (
        <div className="fixed inset-0 z-40 bg-black/50 md:hidden" onClick={onCloseMobile} />
      )}

      {/* Off-canvas on mobile via transform, so `invisible` too — a translated
          drawer is still focusable and still read by screen readers. visibility
          transitions discretely, so it flips only once the slide-out ends. */}
      <aside
        className={`flex flex-shrink-0 glass border-r border-tv-border z-40
          transition-[transform,visibility] duration-200
          fixed inset-y-0 left-0 md:relative md:translate-x-0 md:visible
          ${mobileDrawer ? "translate-x-0" : "-translate-x-full invisible"}`}
        style={{ width: open ? RAIL_W + PANEL_W : RAIL_W }}
      >
        {/* ── Icon rail (selalu 60px) ─────────────────────────────── */}
        <div className="w-[60px] flex-shrink-0 flex flex-col border-r border-tv-border">
          <div className="h-12 flex items-center justify-center border-b border-tv-border">
            <span className="text-[10px] font-medium text-fin-accent">IDX</span>
          </div>

          <nav className="flex-1 py-2 flex flex-col gap-0.5">
            <RailBtn icon={<IconToday size={20} />} label="Hari ini" active={activeView === 'today'} onClick={() => { onViewToday(); onCloseMobile?.() }} />
            <RailBtn icon={<IconMarket size={20} />} label="Pasar" active={activeView === 'overview'} onClick={() => { onViewOverview(); onCloseMobile?.() }} />
            <RailBtn icon={<IconPortfolio size={20} />} label="Portofolio" active={activeView === 'portfolio'} onClick={() => { onViewPortfolio(); onCloseMobile?.() }} />
            <RailBtn icon={<IconCoin size={20} />} label="Dividen" active={activeView === 'dividends'} onClick={() => { onViewDividends(); onCloseMobile?.() }} />
            <RailBtn icon={<IconPractice size={20} />} label="Latihan" active={activeView === 'practice'} onClick={() => { onViewPractice(); onCloseMobile?.() }} />
            <RailBtn icon={<IconRapor size={20} />} label="Rapor" active={activeView === 'rapor'} onClick={() => { onViewRapor(); onCloseMobile?.() }} />
            <RailBtn icon={<IconBook size={20} />} label="Kamus" active={activeView === 'kamus'} onClick={() => { onViewGlossary(); onCloseMobile?.() }} />
          </nav>

          <div className="py-2 flex flex-col items-center gap-1 border-t border-tv-border">
            <RailBtn icon={<IconAlerts size={20} />} label="Alarm" onClick={onOpenAlerts} />
            <RailBtn icon={<IconPlus size={20} />} label="Tambah" onClick={onAdd} />
            <button
              onClick={() => {
                if (mobileDrawer) { onCloseMobile?.(); return }
                onPanelOpenChange?.(!panelOpen)
              }}
              title={open ? 'Sembunyikan daftar' : 'Tampilkan daftar'}
              className="w-10 h-10 flex flex-col items-center justify-center rounded-lg text-tv-muted hover:text-tv-text hover:bg-fin-grey transition-colors"
            >
              {open ? <IconChevronLeft /> : <IconChevronRight />}
              <span className="text-[8px] mt-0.5 leading-none">Daftar</span>
            </button>
          </div>
        </div>

        {/* ── Watchlist panel (232px) ─────────────────────────────── */}
        {open && (
          <div className="w-[232px] flex-shrink-0 flex flex-col min-w-0">
            <div className="h-12 flex items-center gap-2 px-3 border-b border-tv-border">
              <IconWatchlist className="text-tv-muted flex-shrink-0" />
              <span className="text-xs font-medium">Daftar pantau</span>
              <span className="ml-auto text-[10px] text-tv-muted tabular-nums">{stocks?.length || 0}</span>
              {mobileDrawer && (
                <button onClick={onCloseMobile} className="text-tv-muted hover:text-tv-text text-lg leading-none md:hidden">×</button>
              )}
            </div>

            <div className="px-3 py-2 border-b border-tv-border">
              {/* same field as "Cari kode" in the Hari ini floating bar */}
              <div className="relative">
                <IconSearch size={14} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-fin-sub pointer-events-none" />
                <input
                  value={search}
                  onChange={e => setSearch(e.target.value)}
                  placeholder="Cari"
                  aria-label="Cari saham di daftar pantau"
                  className="w-full h-9 bg-black/25 border border-white/35 rounded-lg pl-8 pr-2.5 text-xs
                    text-fin-text caret-fin-text placeholder:text-fin-sub outline-none focus:border-fin-accent transition-colors"
                />
              </div>
            </div>

            <div className="flex-1 overflow-y-auto py-1">
              {loading ? (
                <div className="px-3 py-6 text-center text-[11px] text-tv-muted">Memuat</div>
              ) : filtered.length === 0 ? (
                <div className="px-3 py-6 text-center text-[11px] text-tv-muted">
                  {stocks?.length ? 'Tidak ada hasil' : 'Kosong, tambahkan kode saham'}
                </div>
              ) : (
                filtered.map(s => {
                  const pct = s.change_pct
                  const active = selected === s.symbol && activeView === 'stock'
                  return (
                    <button
                      key={s.symbol}
                      onClick={() => { onSelect(s.symbol); onCloseMobile?.() }}
                      className={`w-full flex items-center gap-2 px-3 py-2 text-left transition-colors
                        ${active ? 'bg-fin-grey border-l-2 border-l-fin-accent' : 'border-l-2 border-l-transparent hover:bg-fin-grey/60'}`}
                    >
                      <div className="min-w-0 flex-1">
                        <div className={`text-xs font-medium truncate ${active ? 'text-white' : 'text-tv-text'}`}>{s.symbol}</div>
                        <div className="text-[10px] text-tv-muted tabular-nums truncate">
                          {s.last_close != null ? fmt.price(s.last_close) : '—'}
                        </div>
                      </div>
                      {pct != null && (
                        <span className={`text-[10px] font-semibold tabular-nums ${colorOf(pct)}`}>
                          {fmt.pct(pct, 1)}
                        </span>
                      )}
                    </button>
                  )
                })
              )}
            </div>

            {stocks?.length > 0 && (
              <div className="px-3 py-2 border-t border-tv-border">
                <button
                  onClick={onUpdateAll}
                  className="w-full py-2 text-[11px] font-medium rounded-lg border border-tv-border
                    text-tv-muted hover:text-tv-blue hover:border-tv-blue/40 transition"
                >
                  Perbarui semua ({stocks.length})
                </button>
              </div>
            )}
          </div>
        )}
      </aside>
    </>
  )
}

function RailBtn({ icon, label, active, onClick }) {
  return (
    <button
      onClick={onClick}
      title={label}
      className={`mx-1 w-[52px] py-2 flex flex-col items-center gap-0.5 rounded-lg transition-colors
        ${active
          ? 'bg-fin-accent text-white'
          : 'text-tv-muted hover:text-tv-text hover:bg-fin-grey'}`}
    >
      <span className="flex items-center justify-center">{icon}</span>
      <span className="text-[8px] font-semibold leading-none">{label}</span>
    </button>
  )
}

// Hook helper: persist panel open state (desktop). Dipakai App.jsx.
export function usePanelOpen() {
  const [panelOpen, setPanelOpen] = useState(() => {
    try { return localStorage.getItem(PANEL_KEY) !== '0' } catch { return true }
  })
  useEffect(() => {
    try { localStorage.setItem(PANEL_KEY, panelOpen ? '1' : '0') } catch { /* ignore */ }
  }, [panelOpen])
  return [panelOpen, setPanelOpen]
}
