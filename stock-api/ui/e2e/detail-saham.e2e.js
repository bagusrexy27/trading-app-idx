import { test, expect } from '@playwright/test'

// Batch 2 detail page + main regressions. Stocks are picked by verdict at run
// time (no fixed names, no market numbers pinned). Never clicks "Hapus" or
// "Analisa dengan Claude".

let pick = {}
test.beforeAll(async ({ request }) => {
  const r = await (await request.get('/api/advisor/screen?mode=all&min_turnover=0')).json()
  const rows = r.data.rows ?? r.data.results ?? r.data
  for (const sig of ['BUY', 'WAIT', 'SELL']) pick[sig] = rows.find(x => (x.signal ?? x.decision?.signal) === sig)?.symbol
})

async function openStock(page, sym) {
  await page.goto('/')
  const drawer = page.getByRole('button', { name: 'Daftar pantau', exact: true })
  if (await drawer.isVisible()) await drawer.click()
  // Sidebar row name = "BBCA 5.900 −2,1%": filter with the search box, then
  // click the row whose name starts with the symbol.
  const side = page.locator('aside').filter({ has: page.getByLabel('Cari saham di daftar pantau') })
  await side.getByLabel('Cari saham di daftar pantau').fill(sym)
  await side.getByRole('button', { name: new RegExp(`^${sym}\\b`) }).first().click()
  await expect(page.getByText(/per close \d+ \w+ \d{4}/).first()).toBeVisible()
}

async function noHorizontalScroll(page) {
  const over = await page.evaluate(() => {
    const els = [document.documentElement, ...document.querySelectorAll('.page-gradient')]
    const wide = [...document.querySelectorAll('main *')].filter(e => e.getBoundingClientRect().right > innerWidth + 1).slice(-3).map(e => e.tagName + '.' + String(e.className).slice(0, 60))
    return els.map(e => e.scrollWidth - e.clientWidth).filter(d => d > 1).map(d => `${d}px: ${wide.join(' | ')}`)
  })
  expect(over, 'horizontal overflow (px)').toEqual([])
}

test('Tren naik: header 3 baris + blok rencana = tab Risiko', async ({ page }) => {
  test.skip(!pick.BUY, 'tidak ada saham Tren naik di data')
  await openStock(page, pick.BUY)
  await expect(page.getByText(/\d\/4 syarat/).first()).toBeVisible()
  await expect(page.getByText(/Uji A/).first()).toBeVisible()
  await expect(page.getByText(/Likuid: Rp/).first()).toBeVisible()
  await expect(page.getByText(/Data (final|basi)/).first()).toBeVisible()
  await expect(page.getByText(/tanpa uang asli|belum terbukti/).first()).toBeVisible()
  await expect(page.getByText('Rencana ATR — hasil aturan, bukan peluang')).toBeVisible()
  await expect(page.getByText(/rugi nyata kalau stop kena|Modal belum cukup/)).toBeVisible()

  const header = await page.locator('main').innerText()
  const stop = header.match(/Stop\s+([\d.]+)/)[1]
  await page.getByRole('button', { name: 'Risiko', exact: true }).click()
  await expect(page.getByText('Stop Loss').first()).toBeVisible()
  const risk = await page.locator('main').innerText()
  expect(risk).toContain(stop)
  await noHorizontalScroll(page)
})

for (const sig of ['WAIT', 'SELL']) {
  test(`${sig}: tidak ada rencana`, async ({ page }) => {
    test.skip(!pick[sig], `tidak ada saham ${sig} di data`)
    await openStock(page, pick[sig])
    await expect(page.getByText(/Belum ada rencana karena statusnya/).first()).toBeVisible()
    await expect(page.getByText('Rencana ATR — hasil aturan, bukan peluang')).toHaveCount(0)
    await expect(page.getByText(/Uji A/).first()).toBeVisible()
    await noHorizontalScroll(page)
  })
}

test('checklist: harga pemicu atau "—", penentu status', async ({ page }) => {
  const sym = pick.WAIT ?? pick.BUY
  test.skip(!sym)
  await openStock(page, sym)
  const card = page.locator('div', { hasText: /^Syarat tren naik/ }).first()
  await expect(card).toContainText(/(gagal|lulus) kalau close ≈|—/)
  await expect(card).not.toContainText(/\d+\.\d{3},\d{2}/)   // EMA shown as whole rupiah
})

test('chart EMA, bukan SMA; toolbar muat di layar', async ({ page }) => {
  await openStock(page, pick.BUY ?? pick.WAIT)
  for (const n of ['EMA10', 'EMA20', 'EMA50']) await expect(page.getByRole('button', { name: new RegExp(n) }).first()).toBeVisible()
  await expect(page.getByText('SMA20')).toHaveCount(0)
  const tb = await page.getByRole('button', { name: 'S/R Auto' }).boundingBox()
  expect(tb.x + tb.width).toBeLessThanOrEqual(page.viewportSize().width)
  await noHorizontalScroll(page)
})

test('panel keputusan tidak menimpa legend chart, juga saat di-scroll', async ({ page }, info) => {
  test.skip(info.project.name === 'sempit', 'diminta: desktop + 390 px')
  await openStock(page, pick.BUY ?? pick.WAIT)
  const panel = page.getByTestId('decision-panel')
  const legend = page.getByTestId('chart-legend')
  await expect(legend).toContainText(/EMA10/)
  const overlap = (a, b) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height
  // Scroll the page in steps until the legend reaches the top; check at each step.
  for (let step = 0; step < 12; step++) {
    const [p, l] = [await panel.boundingBox(), await legend.boundingBox()]
    if (p && l) {
      expect(overlap(p, l), `panel ${JSON.stringify(p)} vs legend ${JSON.stringify(l)} (step ${step})`).toBe(false)
      expect(p.y + p.height, 'panel di atas chart').toBeLessThanOrEqual(l.y)
    }
    if (!l || l.y < 0) break
    // Scroll the page's scroll container (a wheel over the chart would zoom it).
    await legend.evaluate(el => {
      let s = el.parentElement
      while (s && !(s.scrollHeight > s.clientHeight && /auto|scroll/.test(getComputedStyle(s).overflowY))) s = s.parentElement
      ;(s ?? document.scrollingElement).scrollBy(0, 120)
    })
    await page.waitForTimeout(50)
  }
})

test('Ulasan otomatis tanpa rekomendasi', async ({ page }) => {
  await openStock(page, pick.BUY ?? pick.WAIT)
  const aiBtn = page.getByRole('button', { name: 'Ulasan otomatis', exact: true }).first()
  if (await aiBtn.isVisible()) await aiBtn.click()
  else { await page.getByRole('button', { name: 'Menu lainnya' }).click(); await page.getByRole('menuitem', { name: 'Ulasan otomatis' }).click() }
  await expect(page.getByText('Kondisi tren').first()).toBeVisible()
  await expect(page.getByText(/Outlook|Rekomendasi|Indikator Klasik/)).toHaveCount(0)
})

test('menu ⋯ dengan keyboard (tanpa klik Hapus)', async ({ page }) => {
  await openStock(page, pick.WAIT ?? pick.BUY)
  const btn = page.getByRole('button', { name: 'Menu lainnya' })
  await btn.focus()
  await page.keyboard.press('Enter')
  const item = page.getByText('Hapus dari daftar')
  await expect(item).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(item).toBeHidden()
})

test('tab Laporan saham berlaporan tidak crash', async ({ page, request }) => {
  const r = await (await request.get('/api/stocks/BUVA/reports')).json().catch(() => null)
  test.skip(!r?.data?.length, 'BUVA tanpa laporan di salinan data')
  await openStock(page, 'BUVA')
  await page.getByRole('button', { name: 'Laporan', exact: true }).click()
  await expect(page.getByText('Laporan tersimpan')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Analisa dengan Claude' }).first()).toBeVisible()
})

test('legend chart ringkas di layar sempit, lengkap di layar lebar', async ({ page }, info) => {
  await openStock(page, pick.BUY ?? pick.WAIT)
  const legend = page.getByTestId('chart-legend')
  await expect(legend).toContainText('EMA10')
  const narrow = page.viewportSize().width < 640
  if (narrow) {
    await expect(legend).not.toContainText('Vol')
    await expect(legend).not.toContainText('%')
    const box = await legend.boundingBox()
    expect(box.height, `tinggi legend ${box.height}px (${info.project.name})`).toBeLessThanOrEqual(40)
  } else {
    await expect(legend).toContainText('Vol')
    await expect(legend).toContainText('%')
  }
})

test('kartu "Kalau masuk" menunjuk blok Rencana ATR', async ({ page }) => {
  test.skip(!pick.BUY, 'tidak ada saham Tren naik di data')
  await openStock(page, pick.BUY)
  await expect(page.getByText('ada di blok Rencana ATR di atas chart')).toBeVisible()
  await expect(page.getByText('baris atas halaman')).toHaveCount(0)
})
