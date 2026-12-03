import { describe, expect, it } from 'vitest'
import { applySoftCap } from '../src/data/stats'
import { UNITS } from '../src/data/units'
import { accumulate, resolveStats } from '../src/sim/resolve'

describe('道具 → 属性解析', () => {
  it('同一件重装骨架在铁壁与蜂群上的收益天差地别', () => {
    const mods = accumulate([{ id: 'heavy-frame', count: 1 }])

    const guard = resolveStats('guard', 1, mods)
    // 0.25 × 2.0 = +50%
    expect(guard.hp).toBeCloseTo(UNITS.guard.hp * 1.5, 4)
    // 护甲 1 × 2.0 = +2
    expect(guard.armor).toBeCloseTo(2, 4)

    const drone = resolveStats('drone', 1, mods)
    // 0.25 × 0.08 = +2%
    expect(drone.hp).toBeCloseTo(UNITS.drone.hp * 1.02, 4)
    // 护甲 1 × 0.05 = 0.05 → 低于平坦阈值被抹零
    expect(drone.armor).toBe(0)
  })

  it('软上限：超出的部分只按 30% 折算', () => {
    // 30 件等离子弹头：攻击原始增量 5.4，乘歼击系数 1.5 = 8.1
    const mods = accumulate([{ id: 'plasma', count: 30 }])
    const striker = resolveStats('striker', 1, mods)
    const capped = 2.5 + (8.1 - 2.5) * 0.3
    expect(striker.atk).toBeCloseTo(UNITS.striker.atk * (1 + capped), 3)
  })

  it('抹零阈值：小于 1% 的增量直接为 0', () => {
    expect(applySoftCap(0.005, 'hp')).toBe(0)
    expect(applySoftCap(-0.004, 'atk')).toBe(0)
    expect(applySoftCap(0.02, 'hp')).toBeCloseTo(0.02, 6)
  })

  it('阶数成长与道具增益相乘', () => {
    const mods = accumulate([{ id: 'heavy-frame', count: 1 }])
    const tier4 = resolveStats('guard', 4, mods)
    // 基础 1 × (1 + 1.0×3) × (1 + 0.5)
    expect(tier4.hp).toBeCloseTo(UNITS.guard.hp * (1 + UNITS.guard.growth.hp * 3) * 1.5, 4)
  })

  it('混编协同协议需要至少 2 种机型', () => {
    const single = accumulate([{ id: 'mixed-protocol', count: 1 }], 1)
    const mixed = accumulate([{ id: 'mixed-protocol', count: 1 }], 2)
    const alone = resolveStats('striker', 1, single)
    const together = resolveStats('striker', 1, mixed)
    expect(alone.atk).toBeCloseTo(UNITS.striker.atk, 4)
    expect(together.atk).toBeCloseTo(UNITS.striker.atk * 1.25, 4)
    expect(together.hp).toBeCloseTo(UNITS.striker.hp * 1.25, 4)
  })

  it('蜂巢催化只提升分裂代数，不影响其他机型', () => {
    const mods = accumulate([{ id: 'hive-catalyst', count: 1 }])
    expect(resolveStats('drone', 1, mods).splitGen).toBe(1)
    expect(resolveStats('striker', 1, mods).splitGen).toBe(0)
  })

  it('分裂代数收益递减并封顶 +2，堆道具不会回到 16 架', () => {
    const one = resolveStats('drone', 1, accumulate([{ id: 'hive-catalyst', count: 1 }]))
    const two = resolveStats('drone', 1, accumulate([{ id: 'hive-catalyst', count: 2 }]))
    const four = resolveStats('drone', 1, accumulate([{ id: 'hive-catalyst', count: 4 }]))
    const twelve = resolveStats('drone', 1, accumulate([{ id: 'hive-catalyst', count: 12 }]))
    expect(one.splitGen).toBe(1)
    expect(two.splitGen).toBe(1)
    expect(four.splitGen).toBe(2)
    expect(twelve.splitGen).toBe(2)
  })

  it('护盾是平坦值，所有机型同样生效', () => {
    const mods = accumulate([{ id: 'shield-cap', count: 1 }])
    expect(resolveStats('guard', 1, mods).shield).toBe(1)
    expect(resolveStats('scout', 1, mods).shield).toBe(1)
  })

  it('负增益会实际降低属性，但倍率不会压到 0 以下', () => {
    const mods = accumulate([{ id: 'warp-engine', count: 1 }])
    const colony = resolveStats('colony', 1, mods)
    // 生命 −10% × 殖民系数 1.2 = −12%
    expect(colony.hp).toBeCloseTo(UNITS.colony.hp * (1 - 0.12), 4)
    expect(colony.hp).toBeGreaterThan(0)

    // 叠满 6 层后也不会变成负数
    const stacked = resolveStats('colony', 1, accumulate([{ id: 'warp-engine', count: 6 }]))
    expect(stacked.hp).toBeGreaterThan(0)
  })

  it('重装道具增加质量，转向与加速下降，射界不变', () => {
    const mods = accumulate([{ id: 'heavy-frame', count: 2 }])
    expect(mods.mass).toBe(4)

    const bare = resolveStats('guard', 1, accumulate([]))
    const heavy = resolveStats('guard', 1, mods)
    expect(heavy.mass).toBeGreaterThan(bare.mass)
    expect(heavy.turnRate).toBeLessThan(bare.turnRate)
    expect(heavy.accel).toBeLessThan(bare.accel)
    expect(heavy.firingArc).toBe(bare.firingArc)
  })
})
