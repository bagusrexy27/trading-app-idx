// Garis tren buatan pengguna — lightweight-charts v5 ISeriesPrimitive.
// Satu instance menggambar semua garis (segmen antara dua titik waktu/harga);
// garis terpilih berwarna cobalt dengan pegangan di ujung, preview = garis
// putus-putus dari titik pertama ke kursor. Pola mengikuti KeyLevelsPrimitive.

export const DRAW_COLOR = '#aab0bc'
export const DRAW_SELECTED = '#2f6fde'

class TLRenderer {
  constructor() { this._items = [] }
  update(items) { this._items = items }
  draw(target) {
    target.useMediaCoordinateSpace(({ context: ctx }) => {
      for (const it of this._items) {
        ctx.strokeStyle = it.selected ? DRAW_SELECTED : DRAW_COLOR
        ctx.fillStyle = ctx.strokeStyle
        ctx.lineWidth = it.selected ? 2 : 1.5
        ctx.setLineDash(it.preview ? [4, 4] : [])
        if (it.x2 != null) {
          ctx.beginPath(); ctx.moveTo(it.x1, it.y1); ctx.lineTo(it.x2, it.y2); ctx.stroke()
        }
        if (it.selected || it.preview) {
          ctx.setLineDash([])
          for (const [x, y] of [[it.x1, it.y1], [it.x2, it.y2]]) {
            if (x == null) continue
            ctx.beginPath(); ctx.arc(x, y, 3.5, 0, Math.PI * 2); ctx.fill()
          }
        }
      }
    })
  }
}

class TLPaneView {
  constructor(source) { this._source = source; this._renderer = new TLRenderer() }
  update() {
    const { _series: series, _chart: chart, _lines: lines, _sel: sel, _preview: pv } = this._source
    const items = []
    if (series && chart) {
      const ts = chart.timeScale()
      const pt = (t, p) => [t == null ? null : ts.timeToCoordinate(t), p == null ? null : series.priceToCoordinate(p)]
      lines.forEach((l, i) => {
        const [x1, y1] = pt(l.t1, l.p1), [x2, y2] = pt(l.t2, l.p2)
        if ([x1, y1, x2, y2].every(v => v != null)) items.push({ x1, y1, x2, y2, selected: i === sel })
      })
      if (pv) {
        const [x1, y1] = pt(pv.t1, pv.p1), [x2, y2] = pt(pv.t2, pv.p2)
        if (x1 != null && y1 != null) items.push({ x1, y1, x2: x2 == null || y2 == null ? null : x2, y2, preview: true })
      }
    }
    this._renderer.update(items)
  }
  renderer() { return this._renderer }
  zOrder() { return 'top' }
}

export class TrendLinePrimitive {
  constructor() {
    this._lines = []; this._sel = null; this._preview = null
    this._series = null; this._chart = null; this._requestUpdate = null
    this._paneView = new TLPaneView(this)
  }
  attached({ chart, series, requestUpdate }) { this._chart = chart; this._series = series; this._requestUpdate = requestUpdate }
  detached() { this._chart = null; this._series = null; this._requestUpdate = null }
  // lines = [{t1,p1,t2,p2}], sel = indeks terpilih atau null
  setLines(lines, sel = null) { this._lines = lines; this._sel = sel; this._requestUpdate?.() }
  // preview = {t1,p1,t2?,p2?} atau null
  setPreview(pv) { this._preview = pv; this._requestUpdate?.() }
  updateAllViews() { this._paneView.update() }
  paneViews() { return [this._paneView] }
}
