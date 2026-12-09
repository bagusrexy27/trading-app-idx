import { expect, test } from 'vitest'
import { loadDrawings, saveDrawings, addH, addT, removeAt, emptyDrawings, snapToOHLC, hitTest, drawingsKey } from './drawings'

const fakeStorage = () => {
  const m = {}
  return { getItem: k => m[k] ?? null, setItem: (k, v) => { m[k] = v }, removeItem: k => { delete m[k] }, m }
}

test('add / remove / round-trip per symbol', () => {
  const s = fakeStorage()
  let d = addH(emptyDrawings(), 1500)
  d = addT(d, '2026-01-02', 1000, '2026-02-02', 1200)
  saveDrawings('BBCA', d, s)
  expect(loadDrawings('BBCA', s)).toEqual(d)
  expect(loadDrawings('TLKM', s)).toEqual(emptyDrawings())
  d = removeAt(removeAt(d, 'h', 0), 't', 0)
  saveDrawings('BBCA', d, s)
  expect(s.m[drawingsKey('BBCA')]).toBeUndefined() // kosong → kunci dihapus
})

test('load drops malformed entries and survives bad JSON', () => {
  const s = fakeStorage()
  s.setItem(drawingsKey('X'), JSON.stringify({ h: [{ price: 10 }, { price: 'a' }, null], t: [{ t1: 'a', t2: 'b', p1: 1, p2: 2 }, { t1: 1 }] }))
  expect(loadDrawings('X', s)).toEqual({ h: [{ price: 10 }], t: [{ t1: 'a', p1: 1, t2: 'b', p2: 2 }] })
  s.setItem(drawingsKey('Y'), '{oops')
  expect(loadDrawings('Y', s)).toEqual(emptyDrawings())
})

test('snapToOHLC picks nearest of O/H/L/C', () => {
  expect(snapToOHLC(1012, { open: 1000, high: 1020, low: 990, close: 1010 })).toBe(1010)
  expect(snapToOHLC(5, null)).toBe(5)
})

test('hitTest finds nearest drawing within tolerance', () => {
  const map = { x: t => ({ a: 0, b: 100 })[t], y: p => 200 - p }
  const d = addT(addH(emptyDrawings(), 100), 'a', 50, 'b', 150) // h: y=100; t: (0,150)→(100,50)
  expect(hitTest(d, 10, 103, map)).toEqual({ kind: 'h', i: 0 })
  expect(hitTest(d, 90, 99, map)).toEqual({ kind: 'h', i: 0 })
  expect(hitTest(d, 20, 130, map)).toEqual({ kind: 't', i: 0 })
  expect(hitTest(d, 20, 130, map, false)).toBeNull()
  expect(hitTest(d, 20, 20, map)).toBeNull()
})
