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
  if (signal === 'WAIT') return 'Tidak ada rencana — status Tunggu'
  if (signal === 'SELL') return 'Tidak ada rencana — status Tren turun'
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
  if (regime === 'down') return `paper saja — historis ${fmt.pct(REALISTIC_DOWN.pct)}/trade saat IHSG < MA50`
  return 'belum terbukti — uji maju berjalan'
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
