import { describe, expect, it } from 'vitest'
import { armorMultiplier } from '../src/sim/combat'

describe('护甲减伤', () => {
  it('无护甲时承受全额伤害', () => {
    expect(armorMultiplier(0)).toBe(1)
    expect(armorMultiplier(-3)).toBe(1)
  })

  it('按 6/(6+armor) 递减', () => {
    expect(armorMultiplier(2)).toBeCloseTo(0.75, 5)
    expect(armorMultiplier(6)).toBeCloseTo(0.5, 5)
    expect(armorMultiplier(12)).toBeCloseTo(1 / 3, 5)
  })

  it('护甲越高伤害倍率越低，且 0→1 无断崖', () => {
    const values = [0, 0.6, 1, 2, 3, 6, 12, 20].map((armor) => armorMultiplier(armor))
    for (let i = 1; i < values.length; i++) {
      expect(values[i]!).toBeLessThan(values[i - 1]!)
    }
    expect(armorMultiplier(1)).toBeGreaterThan(0.8)
  })
})
