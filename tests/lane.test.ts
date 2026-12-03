import { describe, expect, it } from 'vitest'
import { interceptionBand } from '../src/sim/lane'

describe('拦截带宽', () => {
  it('按航道长度 20% 计算，并夹在 45~120', () => {
    expect(interceptionBand(100)).toBe(45)
    expect(interceptionBand(290)).toBeCloseTo(58, 5)
    expect(interceptionBand(500)).toBeCloseTo(100, 5)
    expect(interceptionBand(1000)).toBe(120)
  })
})
