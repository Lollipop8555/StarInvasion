import { describe, expect, it } from 'vitest'
import { Rng, mulberry32 } from '../src/sim/rng'

describe('mulberry32', () => {
  it('同种子产生完全相同的序列', () => {
    const a = mulberry32(12345)
    const b = mulberry32(12345)
    for (let i = 0; i < 200; i++) {
      expect(a()).toBe(b())
    }
  })

  it('输出始终落在 [0, 1)', () => {
    const next = mulberry32(7)
    for (let i = 0; i < 2000; i++) {
      const v = next()
      expect(v).toBeGreaterThanOrEqual(0)
      expect(v).toBeLessThan(1)
    }
  })
})

describe('Rng', () => {
  it('int 落在指定区间内', () => {
    const rng = new Rng(42)
    for (let i = 0; i < 2000; i++) {
      const v = rng.int(3, 9)
      expect(v).toBeGreaterThanOrEqual(3)
      expect(v).toBeLessThan(9)
    }
  })

  it('range 落在指定区间内', () => {
    const rng = new Rng(99)
    for (let i = 0; i < 2000; i++) {
      const v = rng.range(-5, 5)
      expect(v).toBeGreaterThanOrEqual(-5)
      expect(v).toBeLessThan(5)
    }
  })

  it('shuffle 不丢元素也不重复', () => {
    const rng = new Rng(1)
    const shuffled = rng.shuffle([1, 2, 3, 4, 5, 6, 7, 8])
    expect(shuffled.slice().sort((x, y) => x - y)).toEqual([1, 2, 3, 4, 5, 6, 7, 8])
  })
})
