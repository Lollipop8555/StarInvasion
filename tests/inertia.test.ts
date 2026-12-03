import { describe, expect, it } from 'vitest'
import { angleDiff, approach, normalizeAngle, rotateTowards, withinArc } from '../src/sim/inertia'

describe('惯性数学', () => {
  it('角度归一化到 [-π, π]', () => {
    expect(normalizeAngle(Math.PI * 3)).toBeCloseTo(Math.PI, 6)
    expect(Math.abs(normalizeAngle(-Math.PI * 3))).toBeCloseTo(Math.PI, 6)
    expect(normalizeAngle(Math.PI * 0.5)).toBeCloseTo(Math.PI * 0.5, 6)
  })

  it('转向受最大角速度限制，且走最短方向', () => {
    const turned = rotateTowards(0, Math.PI * 0.5, 0.2)
    expect(turned).toBeCloseTo(0.2, 6)

    // 从 0 转向 350°（等价 -10°），应往负方向走
    const short = rotateTowards(0, -Math.PI / 18, 0.05)
    expect(short).toBeLessThan(0)

    // 一步足够时直接对齐
    expect(rotateTowards(0, 0.1, 1)).toBeCloseTo(0.1, 6)
  })

  it('角差取最短路径', () => {
    expect(angleDiff(Math.PI * 1.9, 0)).toBeCloseTo(-Math.PI * 0.1, 6)
    expect(angleDiff(-Math.PI * 1.9, 0)).toBeCloseTo(Math.PI * 0.1, 6)
  })

  it('加速度逼近目标且不过冲', () => {
    expect(approach(0, 10, 3)).toBe(3)
    expect(approach(0, 2, 3)).toBe(2)
    expect(approach(5, 0, 2)).toBe(3)
  })

  it('射界判定：正前方可打，背后不可打', () => {
    const half = Math.PI / 9 // ±20°
    expect(withinArc(0, 0.1, half)).toBe(true)
    expect(withinArc(0, Math.PI, half)).toBe(false)
    expect(withinArc(0, Math.PI, Math.PI)).toBe(true)
  })
})
