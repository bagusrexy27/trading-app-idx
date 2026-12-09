// Gambar pengguna di chart (garis horizontal + garis tren), disimpan per saham
// di localStorage. Koordinat waktu = tanggal harian 'YYYY-MM-DD'. Logika murni —
// ChartTab hanya memanggil fungsi di sini.

export const drawingsKey = symbol => `chart-drawings:${symbol}`
export const emptyDrawings = () => ({ h: [], t: [] })

const num = v => typeof v === 'number' && Number.isFinite(v)
const str = v => typeof v === 'string' && v.length > 0

// Baca dari storage; data rusak / bentuk salah → entri dibuang, bukan error.
export function loadDrawings(symbol, storage = globalThis.localStorage) {
  try {
    const raw = JSON.parse(storage.getItem(drawingsKey(symbol)))
    return {
      h: (raw?.h ?? []).filter(d => num(d?.price)).map(d => ({ price: d.price })),
      t: (raw?.t ?? []).filter(d => str(d?.t1) && str(d?.t2) && num(d?.p1) && num(d?.p2))
        .map(({ t1, p1, t2, p2 }) => ({ t1, p1, t2, p2 })),
    }
  } catch { return emptyDrawings() }
}

export function saveDrawings(symbol, d, storage = globalThis.localStorage) {
  try {
    if (!d.h.length && !d.t.length) storage.removeItem(drawingsKey(symbol))
    else storage.setItem(drawingsKey(symbol), JSON.stringify(d))
  } catch { /* storage penuh / diblokir — gambar tetap ada selama sesi */ }
}

export const addH = (d, price) => ({ ...d, h: [...d.h, { price }] })
export const addT = (d, t1, p1, t2, p2) => ({ ...d, t: [...d.t, { t1, p1, t2, p2 }] })
// kind 'h' | 't'
export const removeAt = (d, kind, i) => ({ ...d, [kind]: d[kind].filter((_, j) => j !== i) })

// Magnet: harga klik menempel ke O/H/L/C terdekat dari bar di bawah kursor.
export function snapToOHLC(price, bar) {
  if (!bar) return price
  return [bar.open, bar.high, bar.low, bar.close]
    .reduce((best, v) => Math.abs(v - price) < Math.abs(best - price) ? v : best)
}

export function distToSegment(px, py, x1, y1, x2, y2) {
  const dx = x2 - x1, dy = y2 - y1
  const len2 = dx * dx + dy * dy
  const k = len2 ? Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / len2)) : 0
  return Math.hypot(px - (x1 + k * dx), py - (y1 + k * dy))
}

// Gambar terdekat dari titik (x,y) layar dalam radius `tol` px, atau null.
// map = { x: tanggal → px | null, y: harga → px | null }. Garis tren
// hanya dihitung bila withTrend (timeframe harian).
export function hitTest(d, x, y, map, withTrend = true, tol = 6) {
  let best = null, bestD = tol
  d.h.forEach((l, i) => {
    const yy = map.y(l.price)
    if (yy != null && Math.abs(y - yy) <= bestD) { bestD = Math.abs(y - yy); best = { kind: 'h', i } }
  })
  if (withTrend) d.t.forEach((l, i) => {
    const x1 = map.x(l.t1), x2 = map.x(l.t2), y1 = map.y(l.p1), y2 = map.y(l.p2)
    if ([x1, x2, y1, y2].some(v => v == null)) return
    const dist = distToSegment(x, y, x1, y1, x2, y2)
    if (dist <= bestD) { bestD = dist; best = { kind: 't', i } }
  })
  return best
}
