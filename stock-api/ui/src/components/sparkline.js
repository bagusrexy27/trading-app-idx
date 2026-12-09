// Skala + path untuk sparkline SVG. Seri datar → garis di tengah.
export function sparkPath(values, w, h, pad = 2) {
  const min = Math.min(...values), max = Math.max(...values)
  const span = max - min
  const y = (v) => (span === 0 ? h / 2 : pad + (1 - (v - min) / span) * (h - 2 * pad))
  const step = values.length > 1 ? w / (values.length - 1) : 0
  const pts = values.map((v, i) => `${+(i * step).toFixed(2)},${+y(v).toFixed(2)}`)
  const line = 'M' + pts.join(' L')
  const area = `${line} L${+((values.length - 1) * step).toFixed(2)},${h} L0,${h} Z`
  return { line, area, y, min, max }
}
