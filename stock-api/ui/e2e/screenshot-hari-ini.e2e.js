import { test, expect } from '@playwright/test'
import fs from 'node:fs'
import path from 'node:path'

// Guide screenshots for the "Hari ini" view. Only with SHOTS=1.
// Output: docs/panduan-hari-ini/img/*.jpg (+ _raw.txt scratch). Never clicks Hapus / Analisa dengan Claude.
test.skip(process.env.SHOTS !== '1', 'SHOTS=1 only')

const OUT = path.resolve(process.cwd(), '../../docs/panduan-hari-ini/img')
fs.mkdirSync(OUT, { recursive: true })
const RAW = path.join(OUT, '_raw.txt')
const note = (s) => fs.appendFileSync(RAW, s + '\n')
const J = { type: 'jpeg', quality: 80 }
const shot = (target, name, opts = {}) => target.screenshot({ path: path.join(OUT, name + '.jpg'), ...J, ...opts })

let rows = []
test.beforeAll(async ({ request }) => {
  const r = await (await request.get('/api/advisor/screen?mode=all&min_turnover=0&limit=40')).json()
  rows = r.data.results ?? r.data.rows ?? []
})

async function open(page) {
  await page.addInitScript(() => { try { localStorage.removeItem('hari-ini-cols') } catch {} })
  await page.goto('/')
  await expect(page.getByRole('heading', { name: 'Hari ini' })).toBeVisible()
  await expect(page.getByText(/saham diperiksa/)).toBeVisible()
  await page.waitForTimeout(1200)
}
const cardOf = (page, sym) => page.locator('button.rounded-2xl').filter({ has: page.getByText(sym, { exact: true }) }).first()
const bySig = (sig) => rows.find(x => (x.signal ?? x.decision?.signal) === sig)?.symbol
const setCols = async (page, n) => { await page.getByRole('group', { name: 'Kartu per baris' }).getByRole('button', { name: String(n), exact: true }).click(); await page.waitForTimeout(600) }
const openBar = async (page) => {
  const b = page.getByRole('button', { name: 'Buka cari dan filter' })
  if (await b.isVisible()) { await b.click(); await page.waitForTimeout(900) }
}
const cardCount = (page) => page.locator('button.rounded-2xl').count()
const top = (page) => page.evaluate(() => document.querySelector('.page-gradient')?.scrollTo(0, 0))

test('desktop shots', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop')
  await open(page)
  note('MAIN TOP: ' + (await page.locator('main').innerText()).slice(0, 2500))
  const syms = { BUY: bySig('BUY'), WAIT: bySig('WAIT'), SELL: bySig('SELL') }
  note('PICK ' + JSON.stringify(syms))
  note('FIRST ROWS ' + JSON.stringify(rows.slice(0, 8).map(r => [r.symbol, r.signal ?? r.decision?.signal, r.as_of])))
  const meta = await (await page.request.get('/api/advisor/screen?mode=all&limit=1')).json()
  note('REGIME ' + meta.data.regime)

  await top(page)
  await shot(page, '01-ringkasan-atas')

  const names = { BUY: '02-kartu-tren-naik', WAIT: '03-kartu-tunggu', SELL: '04-kartu-tren-turun' }
  for (const sig of ['BUY', 'WAIT', 'SELL']) {
    const s = syms[sig]
    if (!s) { note('SKIP ' + names[sig] + ': no ' + sig + ' in data'); continue }
    if (!(await cardOf(page, s).count())) {
      await openBar(page)
      await page.getByLabel('Cari kode saham').fill(s)
      await page.waitForTimeout(1500)
    }
    const card = cardOf(page, s)
    await card.scrollIntoViewIfNeeded()
    await shot(card, names[sig])
    note('CARD ' + sig + ' ' + s + ': ' + (await card.innerText()).replace(/\n+/g, ' | '))
    const q = page.getByLabel('Cari kode saham')
    if (await q.isVisible().catch(() => false)) { await q.fill(''); await page.waitForTimeout(1500) }
  }

  await top(page)
  await setCols(page, 1); await shot(page, '05-kolom-1-per-baris')
  await setCols(page, 4); await shot(page, '05-kolom-4-per-baris')
  await setCols(page, 2)

  await openBar(page)
  await shot(page, '06-filter-bar')

  await page.getByRole('button', { name: 'Filter', exact: true }).click()
  const dlg = page.getByRole('dialog', { name: 'Filter saham' })
  await expect(dlg).toBeVisible()
  await page.waitForTimeout(500)
  note('POPOVER: ' + (await dlg.innerText()).replace(/\n+/g, ' | '))
  note('SORT OPTIONS: ' + (await dlg.getByLabel('Urutkan').locator('option').allInnerTexts()).join(' / '))
  await shot(page, '07-filter-popover')

  await dlg.getByLabel('Urutkan').selectOption('proj')
  await dlg.getByRole('button', { name: '10 hari' }).click()
  await page.waitForTimeout(2500)
  await page.getByRole('button', { name: 'Tutup filter' }).click()
  await top(page)
  await page.waitForTimeout(500)
  await shot(page, '08-urut-proyeksi')
  note('PROJ top text: ' + (await page.locator('main').innerText()).slice(0, 1500))

  await page.getByRole('button', { name: 'Filter', exact: true }).click()
  await dlg.getByLabel('Urutkan').selectOption('turnover')
  await dlg.getByRole('button', { name: 'Syariah' }).click()
  await dlg.getByRole('button', { name: 'Lolos saringan nilai' }).click()
  await page.waitForTimeout(2500)
  await page.getByRole('button', { name: 'Tutup filter' }).click()
  await top(page)
  await page.waitForTimeout(500)
  await shot(page, '09-filter-syariah-undervalue')
  note('SYARIAH+UNDERVALUE: ' + (await page.locator('main').innerText()).slice(0, 1200))
  await page.getByRole('button', { name: 'Filter', exact: true }).click()
  const reset = dlg.getByRole('button', { name: /Hapus filter/ })
  if (await reset.isVisible()) await reset.click()
  await page.waitForTimeout(2000)
  await page.getByRole('button', { name: 'Tutup filter' }).click().catch(() => {})

  await setCols(page, 2)
  const before = await cardCount(page)
  for (let i = 0; i < 4; i++) {
    await page.evaluate(() => { const e = document.querySelector('.page-gradient'); e.scrollTo(0, e.scrollHeight) })
    await page.waitForTimeout(1500)
  }
  const after = await cardCount(page)
  note(`INFINITE: cards before ${before}, after ${after}`)
  if (after > before) await shot(page, '10-infinite-scroll')
  else note('SKIP 10-infinite-scroll: no extra cards loaded')

  await top(page)
  const uji = page.getByText(/^Uji maju/).first()
  await uji.waitFor({ state: 'visible', timeout: 15000 }).catch(() => {})
  if (await uji.isVisible().catch(() => false)) {
    note('UJI LINE: ' + (await uji.innerText()))
    const title = page.getByText(/^Hasil andaian/).first()
    const bu = await uji.boundingBox()
    const bt = await title.boundingBox()
    const x = Math.max(0, bu.x - 12), y = Math.max(0, bu.y - 14)
    const w = Math.min(page.viewportSize().width - x, 760)
    const h = (bt ? bt.y + bt.height : bu.y + bu.height) + 14 - y
    await shot(page, '12-uji-status', { clip: { x, y, width: w, height: h } })
  } else note('SKIP 12-uji-status: not visible')

  await page.getByRole('button', { name: 'Jangka panjang' }).click()
  await page.waitForTimeout(2500)
  await top(page)
  await shot(page, '11-jangka-panjang')
  note('PANJANG: ' + (await page.locator('main').innerText()).slice(0, 3000))
})

test('hp shots', async ({ page }, info) => {
  test.skip(info.project.name !== 'hp')
  await open(page)
  await shot(page, '20-hp-atas')
  const s = bySig('BUY') ?? rows[0]?.symbol
  const card = cardOf(page, s)
  if (await card.count()) { await card.scrollIntoViewIfNeeded(); await shot(card, '21-hp-kartu') } else note('SKIP 21-hp-kartu: card not on page')
  await top(page)
  await openBar(page)
  await page.getByRole('button', { name: 'Filter', exact: true }).click()
  await expect(page.getByRole('dialog', { name: 'Filter saham' })).toBeVisible()
  await page.waitForTimeout(500)
  await shot(page, '22-hp-filter')
})
