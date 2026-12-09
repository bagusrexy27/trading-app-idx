import { describe, it, expect } from 'vitest'
import { fmt } from './utils'

describe('fmt (id-ID)', () => {
  it('price: ribuan titik', () => expect(fmt.price(5925)).toBe('5.925'))
  it('pct: minus sungguhan, plus, koma', () => {
    expect(fmt.pct(-9.2)).toBe('−9,20%')
    expect(fmt.pct(1.46)).toBe('+1,46%')
  })
  it('vol: rb / jt / M', () => {
    expect(fmt.vol(31_200_000)).toBe('31,2 jt')
    expect(fmt.vol(219_500_000)).toBe('220 jt')
    expect(fmt.vol(2_500_000_000)).toBe('2,5 M')
    expect(fmt.vol(4_000)).toBe('4 rb')
  })
  it('idr: M / T', () => {
    expect(fmt.idr(2e9)).toBe('Rp2 M')
    expect(fmt.idr(1.05e12)).toBe('Rp1,05 T')
  })
  it('rr / mult', () => {
    expect(fmt.rr(2)).toBe('1:2,0')
    expect(fmt.mult(0.95)).toBe('0,95×')
  })
})
