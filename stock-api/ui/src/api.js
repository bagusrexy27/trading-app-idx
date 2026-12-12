const BASE = '/api'

async function req(path, options = {}) {
  const res = await fetch(BASE + path, {
    headers: options.body ? { 'Content-Type': 'application/json' } : {},
    ...options,
  })
  const text = await res.text()
  let json
  try {
    json = JSON.parse(text)
  } catch {
    // Non-JSON response (e.g. "404 page not found" from an old server build)
    throw new Error(
      res.status === 404
        ? `Endpoint ${path} tidak ditemukan — restart backend (rebuild stock-api.exe) untuk memuat route baru`
        : `Server mengembalikan respons tak terduga (${res.status}): ${text.slice(0, 80)}`
    )
  }
  if (!json.success) throw new Error(json.message || 'Terjadi kesalahan pada server')
  return json.data
}

export const api = {
  analysis: {
    summary:    (s)    => req(`/analysis/${s}/summary`),
    atr:        (s, n)    => req(`/analysis/${s}/atr?limit=${n ?? 300}`),
    ai:         (s)       => req(`/analysis/${s}/ai`),
    levels:     (s)       => req(`/analysis/${s}/levels`),
    decision:        (s) => req(`/analysis/${s}/decision`),
    decisionBacktest:(s) => req(`/analysis/${s}/decision-backtest`),
  },
  stocks: {
    list:      ()             => req('/stocks'),
    add:       (symbol, from) => req('/stocks', { method: 'POST', body: JSON.stringify({ symbol, from: from || '' }) }),
    get:       (symbol, n)    => req(`/stocks/${symbol}?limit=${n ?? 300}`),
    update:    (symbol)       => req(`/stocks/${symbol}/update`, { method: 'POST' }),
    updateAll: ()             => req('/stocks/update-all', { method: 'POST' }),
    delete:    (symbol)       => req(`/stocks/${symbol}`, { method: 'DELETE' }),
    exportUrl:     (symbol)     => `/api/stocks/${symbol}/export.csv`,
    listReports:   (symbol)     => req(`/stocks/${symbol}/reports`),
    deleteReport:  (symbol, id) => req(`/stocks/${symbol}/reports/${encodeURIComponent(id)}`, { method: 'DELETE' }),
    analyzeReport: (symbol, id) => req(`/stocks/${symbol}/reports/${encodeURIComponent(id)}/analyze`, { method: 'POST' }),
    fundamental:        (symbol) => req(`/stocks/${symbol}/fundamental`),
    uploadReport:  (symbol, file) => {
      const form = new FormData()
      form.append('file', file)
      return fetch(`${BASE}/stocks/${symbol}/reports`, { method: 'POST', body: form })
        .then(r => r.json())
        .then(j => { if (!j.success) throw new Error(j.message || 'Upload gagal'); return j.data })
    },
  },
  overview: () => req('/overview'),
  advisorScreen: (opts = {}) => {
    const p = new URLSearchParams()
    p.set('mode', opts.mode ?? 'buy')
    p.set('min_turnover', String(opts.minTurnover ?? 2))
    if (opts.syariah) p.set('syariah', 'true')
    if (opts.index) p.set('index', opts.index)
    if (opts.undervalue) p.set('undervalue', 'true')
    // server-side filter/sort/paging (Hari ini infinite scroll); no limit = every row
    for (const [k, v] of [['q', opts.q], ['max_price', opts.maxPrice], ['trend', opts.trend], ['sort', opts.sort], ['h', opts.h], ['offset', opts.offset], ['limit', opts.limit]]) {
      if (v) p.set(k, String(v))
    }
    return req(`/advisor/screen?${p}`)
  },
  session:  () => req('/session'),
  ihsg:     () => req('/ihsg'),
  calibration: () => req('/calibration'),
  systemStatus: () => req('/system-status'),
  rapor:    (universe = '') => req(`/research/rapor${universe ? `?universe=${universe}` : ''}`),
  researchStatus: () => req('/research/status'),
  portofolio: () => req('/research/portofolio'),
  dividends: {
    list: (refresh) => req(`/dividends${refresh ? '?refresh=1' : ''}`),
    save: (list) => req('/dividends', { method: 'POST', body: JSON.stringify(list) }),
  },
}
