import { describe, expect, it } from 'vitest'
import { battleCredits, battleFloor, enemyIncome } from '../src/sim/economy'

describe('战役保底收益', () => {
  it('保底随场次成长', () => {
    expect(battleFloor(0)).toBe(35)
    expect(battleFloor(3)).toBe(50)
    expect(battleFloor(7)).toBe(70)
  })

  it('玩家失败只拿保底，胜利拿保底 + 表现分', () => {
    expect(battleCredits(false, 4, 70, 1, 0)).toBe(35)
    // 35 + 4*8 + (120-70)*0.5 + 1*30 = 122
    expect(battleCredits(true, 4, 70, 1, 0)).toBe(122)
  })

  it('红方收入 = 共享保底 + 星球税，丢光星球也有保底', () => {
    expect(enemyIncome(0, 1)).toBe(35)
    expect(enemyIncome(0, 8)).toBe(70)
    expect(enemyIncome(27, 1)).toBe(67)
    expect(enemyIncome(30, 5)).toBeGreaterThan(enemyIncome(10, 5))
  })
})
