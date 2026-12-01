import { UNITS } from '../data/units'
import type { Ship } from './types'

/** 护甲减伤：armor=12 时约 33% */
export function armorMultiplier(armor: number): number {
  if (armor <= 0) return 1
  return 1 - 6 / (6 + armor)
}

/** 目标优先级：value / hp，血量用定点值换算成"点" */
export function targetScore(target: Ship): number {
  const hpPoints = Math.max(0.01, target.hp / 100)
  return UNITS[target.typeId].value / hpPoints
}

export function damageOf(atk: number, critChance: number, roll: number): number {
  const crit = roll < critChance
  return crit ? atk * 2 : atk
}
