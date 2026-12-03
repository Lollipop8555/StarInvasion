import { resolveUnitStats } from '../data/units'
import { FP } from './math'
import type { Planet, UnitTypeId } from './types'
import type { Rng } from './rng'

export function unitHp(typeId: UnitTypeId, tier: number): number {
  return Math.round(resolveUnitStats(typeId, tier).hp * FP)
}

export function garrisonCount(planet: Planet): number {
  let total = 0
  for (const stack of planet.stacks) total += stack.count
  return total
}

/** 总血池（定点），用于显示与判断 */
export function garrisonHp(planet: Planet): number {
  let total = 0
  for (const stack of planet.stacks) {
    total += (stack.count - 1) * unitHp(stack.typeId, stack.tier) + stack.topHp
  }
  return total
}

export function addUnit(planet: Planet, typeId: UnitTypeId, tier: number, count = 1): void {
  for (const stack of planet.stacks) {
    if (stack.typeId === typeId && stack.tier === tier) {
      stack.count += count
      return
    }
  }
  planet.stacks.push({ typeId, tier, count, topHp: unitHp(typeId, tier) })
}

/** 把驻军压到上限以内，从栈尾开始移除多余单位；返回移除数量 */
export function trimGarrison(planet: Planet, cap: number): number {
  let overflow = garrisonCount(planet) - cap
  if (overflow <= 0) return 0
  const removed = overflow
  while (overflow > 0 && planet.stacks.length > 0) {
    const stack = planet.stacks[planet.stacks.length - 1] as (typeof planet.stacks)[number]
    const cut = Math.min(overflow, stack.count)
    stack.count -= cut
    overflow -= cut
    if (stack.count <= 0) planet.stacks.pop()
  }
  return removed
}

/** 最低血量的栈（最快能清掉的那一栈） */
function frontStack(planet: Planet) {
  let best = null as (typeof planet.stacks)[number] | null
  for (const stack of planet.stacks) {
    if (!best || stack.topHp < best.topHp) best = stack
  }
  return best
}

export function damagePlanet(planet: Planet, damage: number): number {
  let remaining = damage
  let killed = 0
  while (remaining > 0) {
    const stack = frontStack(planet)
    if (!stack) break
    if (stack.topHp > remaining) {
      stack.topHp -= remaining
      return killed
    }
    remaining -= stack.topHp
    stack.count -= 1
    killed += 1
    if (stack.count <= 0) {
      const index = planet.stacks.indexOf(stack)
      if (index >= 0) planet.stacks.splice(index, 1)
    } else {
      stack.topHp = unitHp(stack.typeId, stack.tier)
    }
  }
  return killed
}

/** 按驻军构成加权抽出 n 个单位 */
export function takeUnits(
  planet: Planet,
  count: number,
  rng: Rng,
): Array<{ typeId: UnitTypeId; tier: number }> {
  const picked: Array<{ typeId: UnitTypeId; tier: number }> = []
  for (let i = 0; i < count; i++) {
    const total = garrisonCount(planet)
    if (total <= 0) break
    let roll = rng.range(0, total)
    let chosen: (typeof planet.stacks)[number] | null = null
    for (const stack of planet.stacks) {
      roll -= stack.count
      if (roll <= 0) {
        chosen = stack
        break
      }
    }
    if (!chosen) continue

    chosen.count -= 1
    if (chosen.count <= 0) {
      const index = planet.stacks.indexOf(chosen)
      if (index >= 0) planet.stacks.splice(index, 1)
    } else {
      chosen.topHp = unitHp(chosen.typeId, chosen.tier)
    }
    picked.push({ typeId: chosen.typeId, tier: chosen.tier })
  }
  return picked
}
