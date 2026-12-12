// Logika murni untuk tab "Status uji maju" (Rapor) dan badge "Harga disesuaikan" (Chart).
import { fmt } from './utils'

export const STATUS = {
  'belum mulai':    { cls: 'border-tv-border text-tv-muted bg-tv-bg', hint: 'Belum ada data yang dikumpulkan.' },
  'berjalan':       { cls: 'border-tv-blue text-tv-blue bg-tv-blue/10', hint: 'Data masih dikumpulkan. Belum ada vonis.' },
  'menunggu vonis': { cls: 'border-tv-yellow text-tv-yellow bg-tv-yellow/10', hint: 'Data cukup, tinggal menunggu penilaian akhir.' },
  'lulus':          { cls: 'border-tv-green text-tv-green bg-tv-green/10', hint: 'Lulus uji — akan dipakai di aplikasi.' },
  'gagal':          { cls: 'border-tv-red text-tv-red bg-tv-red/10', hint: 'Gagal uji — TIDAK dipakai sebagai rekomendasi.' },
  'diperpanjang':   { cls: 'border-tv-purple text-tv-purple bg-tv-purple/10', hint: 'Belum cukup bukti, pengujian diperpanjang.' },
  'dihentikan':     { cls: 'border-tv-border text-tv-muted bg-tv-bg', hint: 'Dihentikan pemilik sebelum vonis — bukan gagal, tapi tidak dipakai.' },
}
// Uji yang tidak lagi berjalan dan tidak dipakai: tampil di bagian lipat "Arsip Uji" (BRD FR-01).
export const isArchived = (t) => t.status === 'gagal' || t.status === 'dihentikan'
export const statusInfo = (s) => STATUS[s] || STATUS['belum mulai']

// Kalimat tentang pemakaian hasil; null kalau belum ada vonis.
export function usageNote(status) {
  if (status === 'lulus') return 'Lulus: hasil ini akan dipakai di aplikasi.'
  if (status === 'gagal') return 'Gagal: tidak dipakai sebagai rekomendasi.'
  if (status === 'dihentikan') return 'Dihentikan sebelum vonis: tidak dipakai sebagai rekomendasi.'
  return null
}

// Angka dengan sampel kosong tampil "–", bukan 0.
export const dash = (n, v, digits = 2, suffix = '') =>
  !n || v == null || !Number.isFinite(v) ? '–' : `${v.toFixed(digits).replace('.', ',')}${suffix}`

// Ringkasan kemajuan satu tes: [{label, text}].
export function progressOf(t) {
  const fr = t.freezes || []
  const planned = (t.planned || []).length
  const out = []
  if (t.id === 'saran' || t.id === 'bigmove') {
    out.push({ label: 'Freeze', text: `${fr.length} dari ${fr.length + planned}` })
    const f = fr[fr.length - 1]
    if (t.id === 'saran' && f && !f.done) out.push({ label: 'Bar sejak freeze', text: `${f.bars_elapsed} dari 20` })
  }
  if (t.id === 'rapor_log') {
    const d = Math.max(t.interim?.semua?.days || 0, t.interim?.sehat?.days || 0)
    out.push({ label: 'Log', text: `${d} hari tercatat (target ≥ 3 bulan)` })
  }
  if (t.id === 'portofolio') out.push({ label: 'Freeze', text: `${fr.length} kuartal dibekukan` })
  return out
}

// Log uji maju yang ditulis setelah open hari bursa berikutnya (DECISIONS 2026-12-12):
// dilaporkan, tetapi tidak dihitung untuk konfirmasi indikator.
export function backfillText(i) {
  const a = i?.semua, s = i?.sehat
  if (!a?.days) return '–'
  const part = (x) => (x?.days ? `${x.backfill ?? 0} dari ${x.days}` : null)
  return [part(a) && `semua ${part(a)}`, part(s) && `sehat ${part(s)}`].filter(Boolean).join(' · ')
}

// Blok deskriptif Saran (tidak mengubah vonis): per rezim IHSG + rentang 90%.
function descriptiveRows(d) {
  if (!d) return []
  const out = []
  for (const [k, name] of [['up', 'IHSG ≥ MA50'], ['down', 'IHSG < MA50']]) {
    const r = d.by_regime?.[k]
    if (r) out.push([name, `Tren naik ${dash(r.n_buy, r.avg_pnl_pct, 2, '%')} (n = ${r.n_buy}) vs acak ${dash(r.n_base, r.base_avg_pnl_pct, 2, '%')} (n = ${r.n_base})`])
  }
  const c = d.ci90
  if (c) {
    const rg = ([a, b]) => `${a.toFixed(2).replace('.', ',')} … ${b.toFixed(2).replace('.', ',')}%`
    out.push(['Rentang 90% (deskriptif)', `${rg(c.avg_pnl_pct)}; selisih vs acak ${rg(c.diff_vs_base_pct)}`])
  }
  if (d.note) out.push(['Catatan', d.note])
  if (d.label) out.push(['', d.label])
  return out
}

// Baris interim: selalu menyertakan n.
export function interimRows(t) {
  const i = t.interim
  if (!i) return []
  if (t.id === 'saran') return [
    ['Jumlah tren naik dibekukan', `${i.s1_buys_total} (syarat ≥ ${i.s1_min})`],
    ['Sudah dinilai', `n = ${i.n_buy_scored}${i.n_buy_open ? `, ${i.n_buy_open} masih berjalan` : ''}`],
    ['Rata-rata hasil/trade', i.n_buy_scored ? `${dash(i.n_buy_scored, i.avg_pnl_pct, 2, '%')} (n = ${i.n_buy_scored})` : '–'],
    ['Pembanding (entry acak)', i.n_base ? `${dash(i.n_base, i.base_avg_pnl_pct, 2, '%')} (n = ${i.n_base})` : '–'],
    ...descriptiveRows(t.descriptive),
  ]
  if (t.id === 'bigmove') return [
    ['Freeze selesai', `${i.freezes_done}`],
    ['Tingkat kena — daftar', i.n_flagged ? `${dash(i.n_flagged, i.flagged_rate, 0, '%')} (n = ${i.n_flagged})` : '–'],
    ['Tingkat kena — semua saham', i.n_all ? `${dash(i.n_all, i.all_rate, 2, '%')} (n = ${i.n_all})` : '–'],
    ['Lift (daftar ÷ semua)', i.n_flagged && i.n_all ? `${dash(1, i.lift, 2, 'x')} (syarat ≥ ${i.pass_lift}x)` : '–'],
  ]
  if (t.id === 'rapor_log') return [
    ['Log semua saham likuid', i.semua?.days ? `${i.semua.days} hari (${i.semua.first} – ${i.semua.last})` : '–'],
    ['Log saham sehat', i.sehat?.days ? `${i.sehat.days} hari (${i.sehat.first} – ${i.sehat.last})` : '–'],
    ['Diisi belakangan (tidak dihitung untuk konfirmasi)', backfillText(i)],
    ['Indikator dengan ≥ 30 sinyal', `${i.indikator_n_ge_30} dari ${i.indikator_total}`],
  ]
  return Object.entries(i).filter(([k]) => k !== 'label').map(([k, v]) => [k, String(v)])
}

// ── Uji B / B′ (exit persen) ─────────────────────────────────────────
export const isUjiB = (t) => t.id === 'uji_b' || t.id === 'uji_b_prime'
export const UJI_B_FIRST = 'kohort pertama 31 Des 2026'

// Rentang 90%: "−1,20 … 0,80%"; "–" kalau belum ada (butuh ≥ 2 kohort).
export const ciText = (ci) => (Array.isArray(ci) && ci.length === 2 ? `${fmt.num(ci[0])} … ${fmt.num(ci[1])}%` : '–')

// Gerbang: ok true = lulus, false = gagal, null = belum/tidak bisa dinilai.
export function gateInfo(g) {
  if (g?.ok === true) return { label: 'lulus', cls: 'text-tv-green' }
  if (g?.ok === false) return { label: 'gagal', cls: 'text-tv-red' }
  return { label: 'belum dinilai', cls: 'text-tv-muted' }
}
export const gateList = (t) => Object.keys(t.gates || {}).sort()
  .map(k => ({ key: k.toUpperCase(), note: t.gates[k].note || '', ...gateInfo(t.gates[k]) }))

// Satu baris kohort; kohort yang masih berjalan tidak dihitung.
export function cohortSummary(c) {
  const base = `${c.buys} tren naik, ${c.finished} selesai`
  if (!c.counted) return { date: c.date, running: true, text: `${base}, ${c.open} berjalan — belum dihitung` }
  return { date: c.date, running: false, text: `${base} · rata-rata ${fmt.pct(c.avg_pnl_pct)} (n = ${c.finished})` }
}

const regimeText = (r) => ['up', 'down'].filter(k => r?.[k])
  .map(k => `${k === 'up' ? 'IHSG ≥ MA50' : 'IHSG < MA50'} ${fmt.pct(r[k].avg_pct)} (n = ${r[k].n})`).join('; ') || '–'

// Baris interim Uji B / B′; n selalu menyertai angka.
export function ujiBRows(t) {
  const i = t.interim
  if (!i) return []
  const n = `(n = ${i.n})`
  if (t.id === 'uji_b') return [
    ['Rata-rata hasil/trade', i.n ? `${fmt.pct(i.avg_pnl_pct)} ${n}` : '–'],
    ['Rentang 90%', `${ciText(i.ci90)} ${n}`],
    ['Selisih vs Uji A (berpasangan)', i.paired?.n ? `${fmt.pct(i.paired.avg_diff_vs_uji_a)} (n = ${i.paired.n}); ${ciText(i.paired.ci90)}` : '–'],
    ['Pembanding A (IHSG + kas)', i.baseline_a_pct == null ? '–' : `${fmt.pct(i.baseline_a_pct)} ${n}`],
    ['Pembanding B (p90 entry acak)', i.baseline_b_p90_pct == null ? '–' : `${fmt.pct(i.baseline_b_p90_pct)} ${n}`],
    ['Rugi beruntun terpanjang', i.n ? `${i.longest_losing_streak} trade ${n}` : '–'],
    ['Per rezim (deskriptif)', regimeText(i.by_regime)],
  ]
  return [
    ['Rata-rata hasil/trade', i.n ? `${fmt.pct(i.avg_pnl_pct)} ${n}` : '–'],
    ['Rata-rata selisih vs pasar', i.n ? `${fmt.pct(i.avg_e_pct)} ${n}` : '–'],
    ['Rentang 90% selisih', `${ciText(i.ci90_e)} ${n}`],
    [`Per rezim (${i.by_regime_label || 'deskriptif'})`, regimeText(i.by_regime)],
  ]
}

// ── Harga disesuaikan ───────────────────────────────────────────────
// ratio = close/prev_close pada hari itu: < 1 harga jatuh, > 1 harga melonjak.
export function describeAdjustment(a) {
  const r = a.ratio
  // 2 decimals, Indonesian comma: 0.655 is "1 : 1,53", not "1 : 2"
  const x = (r < 1 ? 1 / r : r).toLocaleString('id-ID', { maximumFractionDigits: 2 })
  return {
    date: a.date,
    ratio: r < 1 ? `1 : ${x}` : `${x} : 1`,
    raw: a.prev_close && a.close ? `${fmt.price(a.prev_close)} → ${fmt.price(a.close)}` : '–',
    direction: r < 1
      ? 'harga turun tajam — kemungkinan split atau right issue'
      : 'harga naik tajam — kemungkinan reverse split',
    method: a.method === 'ratio' ? 'disesuaikan rasio' : 'data Yahoo',
    note: a.note || '',
  }
}
export const ADJ_EXPLAIN = 'Harga sebelum tanggal ini sudah diskalakan supaya indikator dan support/resistance tetap konsisten, tidak terlihat seperti jatuh/melonjak mendadak.'

// Satu baris status uji maju di dekat "Tren naik" (BRD FR-03). null kalau data kosong.
export function ujiLine(tests) {
  const st = (id) => (tests || []).find(t => t.id === id)?.status
  const a = st('saran'), b = st('uji_b_prime')
  if (!a && !b) return null
  return `Uji maju: Uji A ${a || 'belum mulai'} · Uji B′ ${b || 'belum mulai'}`
}
