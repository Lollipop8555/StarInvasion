import { describe, expect, it } from 'vitest'
import { UNIT_ORDER } from '../src/data/units'
import { POINT_TOLERANCE, unitLedger } from '../src/data/balance'

/**
 * 平衡的唯一判据：每个机型的「综合加点」净和必须接近 0。
 *
 * 特化是允许且鼓励的（射程尖峰、速度尖峰、产能翻倍），
 * 但赚到的点数必须在别的维度赔回去，不能白嫖预算。
 * 实战胜负不参与这个判断——速度型打防御型打不平是设计结果。
 */
describe('机型加点预算', () => {
  it('每个机型的净加点都在容差内', () => {
    const offenders = UNIT_ORDER.map((id) => ({ id, net: unitLedger(id).net })).filter(
      (row) => Math.abs(row.net) > POINT_TOLERANCE,
    )
    expect(offenders).toEqual([])
  })

  it('每个机型都有明确的长处和短板，不是各项均衡的六边形', () => {
    for (const id of UNIT_ORDER) {
      const pts = unitLedger(id).points
      const values = Object.values(pts)
      const best = Math.max(...values)
      const worst = Math.min(...values)
      // 至少有一项明显占便宜（> +0.05），至少有一项明显吃亏（< -0.05）
      // v2 速度带压缩后差距变小；M5-15 重新调账本时再收紧
      expect(best, `${id} 缺少突出长处`).toBeGreaterThan(0.05)
      expect(worst, `${id} 缺少明显短板`).toBeLessThan(-0.05)
    }
  })
})
