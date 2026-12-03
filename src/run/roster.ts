import type { UnitTypeId } from '../sim/types'

export const MAX_SLOTS = 6
export const MAX_TIER = 4

/** 编队里的一个机体实例：同机型不同阶可以并存 */
export interface UnitSlot {
  typeId: UnitTypeId
  tier: number
  /** 该实例累计投入的积分，出售时返还 50% */
  invested: number
}

export interface Roster {
  slots: UnitSlot[]
}

export interface AddResult {
  ok: boolean
  merged: boolean
  /** 成交后这张卡落在几阶（合成过则为升阶后的阶数） */
  tier: number
  reason?: 'full' | 'maxed'
}

export function createRoster(typeId?: UnitTypeId): Roster {
  return {
    slots: typeId ? [{ typeId, tier: 1, invested: 0 }] : [],
  }
}

/**
 * 买入一张机型卡（对齐 RaidenRoguelike 的武器入包规则）：
 * - 还有空槽：直接放入新实例，同名同阶也不合并，可以多带几架；
 * - 6 槽已满：只能拿「同名同阶」的卡与已有实例合成升一阶来腾位置；
 * - 找不到可合成的对象就拒收。
 */
export function addCard(
  roster: Roster,
  typeId: UnitTypeId,
  cardTier: number,
  cost: number,
): AddResult {
  const tier = Math.min(MAX_TIER, Math.max(1, cardTier))

  if (roster.slots.length < MAX_SLOTS) {
    roster.slots.push({ typeId, tier, invested: cost })
    return { ok: true, merged: false, tier }
  }

  let current = tier
  let invested = cost
  let merged = false

  for (;;) {
    if (current >= MAX_TIER) break
    const index = roster.slots.findIndex((slot) => slot.typeId === typeId && slot.tier === current)
    if (index < 0) break

    const absorbed = roster.slots.splice(index, 1)[0]
    if (absorbed) invested += absorbed.invested
    current += 1
    merged = true
    if (roster.slots.length < MAX_SLOTS) break
  }

  if (!merged) {
    return { ok: false, merged: false, tier, reason: tier >= MAX_TIER ? 'maxed' : 'full' }
  }

  roster.slots.push({ typeId, tier: current, invested })
  return { ok: true, merged: true, tier: current }
}

/** 把一张卡排到编队最前：它将成为没有手动指定生产的星球的默认生产卡 */
export function moveToFront(roster: Roster, index: number): boolean {
  if (index <= 0 || index >= roster.slots.length) return false
  const [slot] = roster.slots.splice(index, 1)
  if (!slot) return false
  roster.slots.unshift(slot)
  return true
}

/** 是否还能与另一个同名同阶实例手动合成（返回合成后的阶数） */
export function mergeTierOf(roster: Roster, index: number): number | null {
  const target = roster.slots[index]
  if (!target || target.tier >= MAX_TIER) return null
  const other = roster.slots.some(
    (slot, i) => i !== index && slot.typeId === target.typeId && slot.tier === target.tier,
  )
  return other ? target.tier + 1 : null
}

/** 手动合并两个同名同阶实例，返回新阶数；不可合并返回 null */
export function mergeSlots(roster: Roster, index: number): number | null {
  const target = roster.slots[index]
  if (!target || target.tier >= MAX_TIER) return null

  const other = roster.slots.findIndex(
    (slot, i) => i !== index && slot.typeId === target.typeId && slot.tier === target.tier,
  )
  if (other < 0) return null

  const a = Math.min(index, other)
  const b = Math.max(index, other)
  const invested = (roster.slots[a]?.invested ?? 0) + (roster.slots[b]?.invested ?? 0)
  const typeId = target.typeId
  const tier = target.tier + 1

  roster.slots.splice(b, 1)
  roster.slots.splice(a, 1)
  roster.slots.push({ typeId, tier, invested })
  return tier
}

export function canSell(roster: Roster): boolean {
  return roster.slots.length > 1
}

/** 卖掉一个实例，返还该实例投入的 50% */
export function sellSlot(roster: Roster, index: number): number {
  const slot = roster.slots[index]
  if (!slot || !canSell(roster)) return 0
  const refund = Math.floor(slot.invested * 0.5)
  roster.slots.splice(index, 1)
  return refund
}

/** 该机型在编队里的最高阶（战斗出兵用） */
export function highestTierOf(roster: Roster, typeId: UnitTypeId): number {
  let best = 0
  for (const slot of roster.slots) {
    if (slot.typeId === typeId && slot.tier > best) best = slot.tier
  }
  return best
}

/** 按机型汇总的最高阶列表（兵种轮盘用） */
export function ownedTypes(roster: Roster): { typeId: UnitTypeId; tier: number }[] {
  const best = new Map<UnitTypeId, number>()
  for (const slot of roster.slots) {
    best.set(slot.typeId, Math.max(best.get(slot.typeId) ?? 0, slot.tier))
  }
  return [...best.entries()].map(([typeId, tier]) => ({ typeId, tier }))
}

/** 机型卡价格：阶数越高越贵，且随关卡上涨 */
export function cardPrice(tier: number, level: number): number {
  const base = [40, 90, 200, 430][tier - 1] ?? 430
  return Math.round(base * (1 + 0.15 * (level - 1)))
}
