import { test, expect } from '@playwright/test'

// Hari ini (batch 3 part 2). No fixed symbols, no market numbers pinned.
// Never clicks "Hapus" or "Analisa dengan Claude". Set SHOTS=<dir> to also save screenshots.

async function openToday(page) {
  await page.goto('/')
  await expect(page.getByText(/saham diperiksa/).first()).toBeVisible({ timeout: 30_000 })
  await expect(page.locator('main .grid > *').first()).toBeVisible()
}

async function noHorizontalScroll(page) {
  const over = await page.evaluate(() => {
    const els = [document.documentElement, ...document.querySelectorAll('.page-gradient')]
    return els.map(e => e.scrollWidth - e.clientWidth).filter(d => d > 1)
  })
  expect(over, 'horizontal overflow (px)').toEqual([])
}

const icon = (page) => page.getByRole('button', { name: 'Buka cari dan filter' })
const markerBottom = (page) => page.getByTestId('summary-end').evaluate(e => e.getBoundingClientRect().bottom)
const inViewport = (b, vh) => !!b && b.y < vh && b.y + b.height > 0
const overlap = (a, b) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height
const shot = (page, name) => process.env.SHOTS
  ? page.screenshot({ path: `${process.env.SHOTS}/${name}-${page.viewportSize().width}.png` })
  : null

const scroller = () => document.querySelector('[data-testid=summary-end]').closest('.overflow-auto')
async function scrollTo(page, top) {
  await page.evaluate(([t, fn]) => { const el = new Function(`return (${fn})()`)(); el.scrollTo(0, t) }, [top, scroller.toString()])
  await page.waitForTimeout(250)
}

test('urutan: "Selisih perkiraan tertinggi", tanpa kata terbaik/rekomendasi', async ({ page }) => {
  await openToday(page)
  const bad = /terbaik|rekomendasi/i
  expect(await page.locator('main').innerText()).not.toMatch(bad)
  await icon(page).evaluate(b => b.scrollIntoView())
  await icon(page).click()
  await page.getByRole('button', { name: 'Filter', exact: true }).click()
  const dlg = page.getByRole('dialog', { name: 'Filter saham' })
  await expect(dlg).toBeVisible()
  const sel = dlg.locator('select').filter({ hasText: 'Selisih perkiraan tertinggi' })
  if (await sel.count()) await sel.selectOption({ label: 'Selisih perkiraan tertinggi' })
  else {
    await dlg.getByText('Urutkan').click()
    await page.getByText('Selisih perkiraan tertinggi').first().click()
  }
  await page.keyboard.press('Escape')
  await page.keyboard.press('Escape')
  await expect(page.getByText(/selisih perkiraan naik/).first()).toBeVisible()
  expect(await page.locator('main').innerText()).not.toMatch(bad)
  await page.getByRole('button', { name: 'Jangka panjang' }).click()
  await page.waitForTimeout(1500)
  expect(await page.locator('main').innerText()).not.toMatch(bad)
})

test('PBV: tanpa kata murah, label jarak ke rata-rata 3 tahun', async ({ page }) => {
  await openToday(page)
  const chips = await page.locator('main .grid span[title^="PBV"]').allInnerTexts()
  test.skip(!chips.length, 'tidak ada data valuasi di kartu')
  for (const c of chips) expect(c).not.toMatch(/murah/i)
  expect(chips.some(c => /PBV [\d,]+x\s*·?\s*(jauh )?(di bawah|di atas) rata-rata 3 tahun/.test(c))).toBe(true)
})

test('satu pemberitahuan Uji maju', async ({ page }) => {
  await openToday(page)
  const count = () => page.locator('main').evaluate(m =>
    [...m.querySelectorAll('*')].filter(e => (e.textContent || '').trim().startsWith('Uji maju')
      && ![...e.children].some(c => (c.textContent || '').trim().startsWith('Uji maju'))).length)
  // the status line loads after ~1.5 s: wait for it, then make sure it stays single
  await expect.poll(count, { timeout: 20_000 }).toBe(1)
  await page.waitForTimeout(1000)
  expect(await count()).toBe(1)
  expect(await page.locator('main').innerText()).not.toContain('freeze 30 Nov')
})

test('ikon filter tidak menutupi ringkasan', async ({ page }) => {
  await openToday(page)
  const vh = page.viewportSize().height
  const mb = await markerBottom(page)
  const b0 = await icon(page).boundingBox()
  if (inViewport(b0, vh)) expect(b0.y, 'ikon di bawah ringkasan').toBeGreaterThanOrEqual(mb)
  await shot(page, 'top')

  // summary just scrolled past: icon is visible, below it, clickable
  const top = await page.evaluate(([fn]) => { const el = new Function(`return (${fn})()`)(); return document.querySelector('[data-testid=summary-end]').getBoundingClientRect().top + el.scrollTop }, [scroller.toString()])
  await scrollTo(page, top - 100)
  await expect(icon(page)).toBeVisible()
  const b1 = await icon(page).boundingBox()
  expect(inViewport(b1, vh)).toBe(true)
  expect(b1.y).toBeGreaterThanOrEqual(await markerBottom(page))
  await shot(page, 'scrolled')
  await icon(page).click()
  await expect(page.getByRole('button', { name: 'Ciutkan bar' })).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(icon(page)).toBeVisible()

  // bottom of the list: icon never covers the last card
  const foot = page.getByText('Bukan ajakan beli/jual')
  const atEnd = () => foot.evaluate(e => e.getBoundingClientRect().bottom <= innerHeight)
  for (let i = 0; i < 40 && !(await atEnd()); i++) { await scrollTo(page, 1e7); await page.waitForTimeout(300) }
  expect(await atEnd(), 'ujung daftar tercapai').toBe(true)
  const last = page.locator('main .grid > :not([aria-hidden])').last()
  const lb = await last.boundingBox()
  const ib = await icon(page).boundingBox()
  if (inViewport(ib, vh) && inViewport(lb, vh)) expect(overlap(ib, lb), 'ikon menimpa kartu terakhir').toBe(false)
  await shot(page, 'bottom')
})

test('angka ringkasan netral', async ({ page }) => {
  await openToday(page)
  const box = page.locator('div.rounded-2xl', { hasText: 'Hasil andaian' }).first()
  await expect(box).toBeVisible()
  await expect(box).toContainText('Hasil andaian')
  const info = await box.evaluate(b => {
    const body = getComputedStyle(b).color
    const nums = [...b.querySelectorAll('span.font-finmono')].filter(s => s.nextElementSibling?.textContent.startsWith('/trade'))
    return { body, nums: nums.map(n => ({ cls: n.className, color: getComputedStyle(n).color })) }
  })
  expect(info.nums.length).toBeGreaterThan(0)
  for (const n of info.nums) {
    expect(n.cls).not.toMatch(/tv-green|tv-red/)
    expect(n.color).toBe(info.body)
  }
})

test('Kartu per baris: hanya Jangka pendek (desktop)', async ({ page }, ti) => {
  test.skip(ti.project.name !== 'desktop', 'desktop saja')
  await openToday(page)
  const picker = page.getByRole('group', { name: 'Kartu per baris' })
  await expect(picker).toBeVisible()
  await page.getByRole('button', { name: 'Jangka panjang' }).click()
  await expect(picker).toHaveCount(0)
  await page.getByRole('button', { name: 'Jangka pendek' }).click()
  await expect(picker).toBeVisible()
})

test('tanpa scroll horizontal', async ({ page }) => {
  await openToday(page)
  await noHorizontalScroll(page)
})
