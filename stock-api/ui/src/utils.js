// Satu format angka (id-ID): ribuan ".", desimal ",", minus sungguhan (U+2212).
const MINUS = '−'
const dec = (n, d) => Math.abs(n).toLocaleString('id-ID', { minimumFractionDigits: d, maximumFractionDigits: d })
const signed = (n, d, plus) => `${n < 0 && Number(dec(n, d).replace(/[.,0]/g, '')) !== 0 ? MINUS : n > 0 && plus ? '+' : ''}${dec(n, d)}`
// satuan Indonesia: rb (ribu), jt (juta), M (miliar), T (triliun); 3 angka berarti
const scaled = (n, units) => {
  for (const [div, u] of units) if (n >= div) { const v = n / div; return `${(+v.toPrecision(3)).toLocaleString('id-ID', { maximumFractionDigits: 2 })} ${u}` }
  return null
}
export const fmt = {
  // max 2 decimals: split-adjusted history is fractional (30,296 read like thirty thousand)
  price: (n) => (n == null ? '-' : (n < 0 ? MINUS : '') + Math.abs(n).toLocaleString('id-ID', { maximumFractionDigits: 2 })),
  pct:   (n, d = 2) => (n == null ? '-' : `${signed(n, d, true)}%`),
  chg:   (n) => (n == null ? '-' : (n > 0 ? '+' : n < 0 ? MINUS : '') + Math.abs(n).toLocaleString('id-ID')),
  // lembar saham / volume
  vol:   (n) => (n == null ? '-' : scaled(n, [[1e9, 'M'], [1e6, 'jt'], [1e3, 'rb']]) ?? String(n)),
  // omzet rupiah: Rp1,05 T, Rp2 M, Rp350 jt
  idr:   (n) => (n == null ? '-' : 'Rp' + (scaled(n, [[1e12, 'T'], [1e9, 'M'], [1e6, 'jt'], [1e3, 'rb']]) ?? String(n))),
  num:   (n, d = 2) => (n == null ? '-' : signed(n, d, false)),
  mult:  (n, d = 2) => (n == null ? '-' : `${dec(n, d)}×`),
  rr:    (n, d = 1) => (n == null ? '-' : `1:${dec(n, d)}`),
}

export const colorOf = (n) =>
  n > 0 ? 'text-tv-green' : n < 0 ? 'text-tv-red' : 'text-tv-muted'

export const bgOf = (n) =>
  n > 0 ? 'bg-tv-green/10 text-tv-green' : n < 0 ? 'bg-tv-red/10 text-tv-red' : 'bg-tv-muted/10 text-tv-muted'

// Label tampilan saran (analysis.Saran): menggambarkan tren, bukan perintah
// beli/jual. API mengirim BUY | WAIT | SELL; STRONG_* hanya ada di payload lama.
const SIGNAL_LABEL = { STRONG_BUY: 'Tren naik kuat', BUY: 'Tren naik', WAIT: 'Tunggu', SELL: 'Tren turun', STRONG_SELL: 'Tren turun kuat' }
export const signalLabel = (s) => {
  const u = (s || '').toUpperCase().replace(/ /g, '_')
  return SIGNAL_LABEL[u] ?? u.replace(/_/g, ' ')
}

export const signalStyle = (s) => {
  const u = (s || '').toUpperCase().replace(/ /g, '_')
  if (!u) return 'bg-tv-muted/10 text-tv-muted border-tv-muted/20'
  if (u === 'STRONG_BUY')  return 'bg-tv-green text-white border-tv-green'
  if (u === 'BUY')         return 'bg-tv-green/15 text-tv-green border-tv-green/30'
  if (u === 'STRONG_SELL') return 'bg-tv-red text-white border-tv-red'
  if (u === 'SELL')        return 'bg-tv-red/15 text-tv-red border-tv-red/30'
  return 'bg-tv-muted/10 text-tv-muted border-tv-muted/20'
}

// Shared lightweight-charts base options (dark theme) for the indicator and
// practice charts. ChartTab keeps its own richer config.
export const LW_BASE = {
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
    horzLines: { color: '#ededed10', style: 2 }, // LineStyle.Dashed
  },
  crosshair: {
    vertLine: { color: '#787b86', width: 1, style: 2, labelBackgroundColor: '#232325' },
    horzLine: { color: '#787b86', width: 1, style: 2, labelBackgroundColor: '#232325' },
  },
  rightPriceScale: { borderVisible: false },
  timeScale: { borderVisible: false },
  // charts sit in the page's scroll flow: don't trap the wheel / vertical swipe
  handleScale: { mouseWheel: false },
  handleScroll: { mouseWheel: false, vertTouchDrag: false },
}

// Rekam jejak historis Decision Engine (dari /api/calibration, terlampir di
// decision & screen). Frekuensi nyata dari replay historis, bukan rumus skor.
export const REGIME_LABEL = { up: 'IHSG di atas MA50', down: 'IHSG di bawah MA50', unknown: 'kondisi IHSG tidak diketahui' }

// Rata-rata hasil di depan: win rate tinggi tetap rugi kalau target lebih dekat dari stop.
export const calibShort = (c) =>
  c?.samples ? `Historis rata-rata ${fmt.pct(c.avg_pnl_pct)}/trade · kena TP ${fmt.num(c.win_rate, 0)}% (n = ${c.samples.toLocaleString('id-ID')})` : null

// Rencana entry (Acuan/Stop/Target/R:R) hanya untuk Tren naik (DECISIONS 2026-12-13): angka entry
// di Tunggu/Tren turun terbaca sebagai saran walau diberi label. Selain BUY → satu baris fakta.
export const showPlan = (signal) => signal === 'BUY'
export function noPlanText(signal) {
  if (signal === 'WAIT') return 'Belum ada rencana karena statusnya Tunggu'
  if (signal === 'SELL') return 'Belum ada rencana karena statusnya Tren turun'
  return null
}

// Basis angka label regime down (DECISIONS 2026-12-12): hasil realistis satu
// posisi per saham dari riset ketahanan Saran (research/saransens, DECISIONS
// 2026-12-09), BUKAN kalibrasi app — kalibrasi menghitung tiap hari Tren naik
// sebagai trade baru (tumpang tindih) sehingga lebih ringan. Perbarui angka ini
// hanya dari run saransens baru yang dicatat di DECISIONS.
export const REALISTIC_DOWN = { pct: -1.65, n: 3440, asOf: '9 Des 2026' }

// Label wajib di setiap rencana Tren naik (DECISIONS 2026-12-12, posisi produk tanpa klaim sinyal):
// regime down → angka rugi realistis; selain itu → "belum terbukti", supaya tidak adanya label
// tidak terbaca sebagai lampu hijau (regime naik historis ≈ −0,04%/trade, basis sama). null bila bukan BUY.
export function regimeLabel(signal, regime) {
  if (signal !== 'BUY') return null
  if (regime === 'down') return `baru untuk dicoba tanpa uang asli — historis ${fmt.pct(REALISTIC_DOWN.pct)}/trade saat IHSG < MA50`
  return 'belum terbukti, sedang diuji dengan data baru'
}

// Zona PBV dari backend (string tetap, dipakai filter) -> kata untuk layar. Satu tempat.
const ZONE_LABEL = {
  'sangat murah': 'jauh di bawah rata-rata 3 tahun (>2 SD)',
  'sangat mahal': 'jauh di atas rata-rata 3 tahun (>2 SD)',
  murah: 'jauh di bawah rata-rata 3 tahun',
  'di bawah rata-rata': 'di bawah rata-rata 3 tahun',
  'di atas rata-rata': 'di atas rata-rata 3 tahun',
  mahal: 'jauh di atas rata-rata 3 tahun',
}
export const zoneLabel = (z) => ZONE_LABEL[z] ?? z

// Ringkas posisi harga terhadap MA20/50/200 untuk kartu (ma = {above20, above50, has200, above200}).
export function maText(ma) {
  if (!ma) return 'MA -'
  const side = (on) => (on ? 'di atas' : 'di bawah')
  const parts = ma.above20 === ma.above50
    ? [`${side(ma.above20)} MA20 · MA50`]
    : [`${side(ma.above20)} MA20`, `${side(ma.above50)} MA50`]
  parts.push(ma.has200 ? `${side(ma.above200)} MA200` : 'MA200 belum ada')
  return parts.join(', ')
}

// Keterangan basis angka: riset satu posisi per saham vs kalibrasi app (tumpang tindih).
export function regimeDetail(signal, regime, calib) {
  if (signal !== 'BUY' || regime !== 'down') return null
  const base = `Satu posisi per saham, setelah biaya (riset ${REALISTIC_DOWN.asOf}, n = ${REALISTIC_DOWN.n.toLocaleString('id-ID')}).`
  const v = calib?.avg_pnl_pct
  return Number.isFinite(v) && calib?.samples
    ? `${base} Rekam jejak app ${fmt.pct(v)}/trade lebih ringan karena menghitung trade yang tumpang tindih.`
    : base
}

// Tooltip for every R:R figure drawn from the Saran ATR plan.
// Backend notes are built with Go's %.1f ("0.9 ATR", "syarat 0–1.5", "3.7%").
// Show them with the id-ID decimal comma. Only a dot with exactly one or two
// digits after it is a decimal; "7.200" (3 digits) is a thousands separator
// and stays.
export const idDecimal = s =>
  typeof s === 'string' ? s.replace(/(\d)\.(\d{1,2})(?!\d)/g, '$1,$2') : s

export const RR_NOTE ='R:R terpasang rencana ATR (stop 1,5 ATR, target 3 ATR) — selalu ≈ 1:2 karena aturan, bukan ukuran peluang.'

// ── Checklist "Syarat tren naik" (checks_detail dari /decision) ──
export const fmtDateId = (iso, year = false) =>
  iso ? new Date(iso + 'T00:00:00').toLocaleDateString('id-ID', { day: 'numeric', month: 'short', ...(year ? { year: 'numeric' } : {}) }) : ''

// "gagal kalau close ≈ 7.175 (−0,35%)" / "lulus kalau …" / "—"; tooltip = asumsi + catatan perkiraan.
export function triggerText(c) {
  const tip = `${c?.assumption ? c.assumption + ' ' : ''}Perkiraan, satu candle ke depan.`
  if (!c || c.trigger_price == null) return { text: '—', tip: c?.assumption || 'Tidak ada satu harga yang mengubah syarat ini.' }
  const pct = c.trigger_pct != null ? ` (${fmt.pct(c.trigger_pct)})` : ''
  return { text: `${c.pass ? 'gagal kalau' : 'lulus kalau'} close ≈ ${fmt.price(c.trigger_price)}${pct}`, tip }
}

export function marginText(c) {
  if (!c || c.margin == null) return ''
  // margin > 0 = inside the passing side; the distance is the same either way.
  const where = c.margin >= 0 ? 'ke batas' : 'di luar batas'
  const m = Math.abs(c.margin)
  if (c.margin_unit === 'pct') return `${fmt.num(m, 1)}% ${where}`
  if (c.margin_unit === 'atr') return `${fmt.num(m, 1)} ATR ${where}`
  if (c.margin_unit === 'rsi') return `${fmt.num(m, 1)} poin ${where}`
  return ''
}

const px = v => fmt.price(Math.round(v))

export function valuesText(c) {
  const v = c?.values
  if (!v) return ''
  if (v.rsi != null) return `RSI ${fmt.num(v.rsi, 1)}`
  if (v.ext_atr != null) return `${fmt.num(Math.abs(v.ext_atr), 1)} ATR di ${v.ext_atr >= 0 ? 'atas' : 'bawah'} EMA20`
  // Saran's "Bullish" needs close > fast EMA AND fast > slow by more than 0,5%:
  // show both comparisons so a failing row says which part fails.
  const trend = (fastName, fast, slowName, slow) => {
    const gap = v.gap_pct ?? (fast - slow) / slow * 100
    const cmp = v.close != null ? `close ${px(v.close)} ${v.close > fast ? '>' : '≤'} ${fastName} ${px(fast)} · ` : ''
    return `${cmp}${fastName} ${gap >= 0 ? 'di atas' : 'di bawah'} ${slowName} ${px(slow)} (${fmt.pct(gap, 1)})`
  }
  if (v.ema50 != null) return trend('EMA20', v.ema20, 'EMA50', v.ema50)
  if (v.ema10 != null) return trend('EMA10', v.ema10, 'EMA20', v.ema20)
  return ''
}

export function statusDriverText(sd, checks) {
  if (!sd) return null
  if (sd.kind === 'single') {
    const c = checks?.[sd.index]
    return c ? `Syarat terdekat yang mengubah status: ${c.name}${c.trigger_price != null ? ` (close ≈ ${fmt.price(c.trigger_price)})` : ''}` : null
  }
  if (sd.kind === 'multiple_failing') return `${sd.failing} syarat belum terpenuhi — satu harga saja tidak cukup mengubah status`
  return null
}

// Baris bawah header: likuiditas + kesegaran data.
export function liquidityText(d) {
  if (!(d?.adtv20 > 0)) return null
  return `Likuid: ${fmt.idr(d.adtv20).replace('Rp', 'Rp ')}/hari (ADTV20)${d.adtv20_bars < 20 ? ` · ${d.adtv20_bars} hari` : ''}`
}
export function freshnessInfo(f) {
  if (!f) return null
  const date = fmtDateId(f.last_bar || f.as_of)
  return f.stale ? { stale: true, text: `Data basi — final terakhir ${fmtDateId(f.as_of || f.last_bar)}` } : { stale: false, text: `Data final ${date}` }
}

// Stempel "Diperbarui hh.mm" — tambah tanggal bila bukan hari ini.
export function updatedStamp(d, now = new Date()) {
  const time = d.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })
  const same = d.toDateString() === now.toDateString()
  return `Diperbarui ${same ? '' : d.toLocaleDateString('id-ID', { day: 'numeric', month: 'short' }) + ' '}${time}`
}
