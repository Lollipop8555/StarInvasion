import { UNITS } from '../data/units'
import type { Ship } from './types'

/** 护甲减伤：伤害倍率 = 6/(6+armor)；armor=12 时约 33% 伤害（67% 减伤） */
export function armorMultiplier(armor: number): number {
  if (armor <= 0) return 1
  return 6 / (6 + armor)
}

/** 目标优先级：value / hp，血量用定点值换算成"点" */
export function targetScore(target: Ship): number {
  const hpPoints = Math.max(0.01, target.hp / 100)
  const base = UNITS[target.typeId].value / hpPoints
  // 还能分裂的蜂群母体优先：点掉它等于整串分裂链（2^代数）一起断掉
  return target.splitLeft > 0 ? base + target.splitLeft * 2.5 : base
}

export function damageOf(atk: number, critChance: number, roll: number): number {
  const crit = roll < critChance
  return crit ? atk * 2 : atk
}
