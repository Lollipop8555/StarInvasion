import type { Rarity } from '../data/items'
import { ITEMS } from '../data/items'
import type { Rng } from '../sim/rng'
import type { UnitTypeId } from '../sim/types'
import { UNIT_ORDER } from '../data/units'
import type { Roster } from './roster'
import { cardPrice } from './roster'

export type ShopOffer =
  | { kind: 'unit'; typeId: UnitTypeId; tier: number; price: number; locked: boolean; sold: boolean }
  | { kind: 'item'; itemId: string; price: number; rarity: Rarity; locked: boolean; sold: boolean }

const ITEM_PRICE: Record<Rarity, number> = {
  common: 48,
  rare: 86,
  epic: 150,
}

export function itemPrice(rarity: Rarity, level: number): number {
  return Math.round(ITEM_PRICE[rarity] * (1 + 0.12 * (level - 1)))
}

export function rerollPrice(rerolls: number): number {
  return 10 + rerolls * 5
}

/** 关卡 → 可能出现的机型卡阶数权重（越高关卡越容易出高阶） */
function tierWeights(level: number): number[] {
  if (level <= 2) return [80, 20]
  if (level <= 4) return [65, 25, 10]
  if (level <= 6) return [55, 30, 15]
  return [45, 30, 18, 7]
}

function rollCardTier(level: number, rng: Rng): number {
  const weights = tierWeights(level)
  const total = weights.reduce((sum, w) => sum + w, 0)
  let roll = rng.float() * total
  for (let i = 0; i < weights.length; i++) {
    roll -= weights[i] as number
    if (roll <= 0) return i + 1
  }
  return weights.length
}

/** 生成 4 个货架商品：机型卡与道具混出 */
export function rollStock(rng: Rng, level: number, roster: Roster): ShopOffer[] {
  const offers: ShopOffer[] = []
  // 专属道具只在玩家编队里有该机型时才可能出现，避免货架被用不上的东西稀释
  const owned = new Set(roster.slots.map((slot) => slot.typeId))
  const pool = ITEMS.filter((item) => {
    if (item.rarity === 'common') {
      // 通用道具不挑机型
    } else if (item.rarity === 'rare') {
      if (level < 2) return false
    } else if (level < 3) return false

    const match = /^spec-([a-z]+)-\d+$/.exec(item.id)
    if (match && !owned.has(match[1] as UnitTypeId)) return false
    return true
  })

  for (let i = 0; i < 4; i++) {
    // 前两张优先给机型卡，保证构筑推进
    const wantsUnit = i < 2 ? rng.chance(0.75) : rng.chance(0.4)

    if (wantsUnit) {
      // 卡阶随机：买低阶卡也是合法的，多出来的同名实例可以共存或合成
      const typeId = UNIT_ORDER[rng.int(0, UNIT_ORDER.length)] as UnitTypeId
      const tier = rollCardTier(level, rng)
      offers.push({ kind: 'unit', typeId, tier, price: cardPrice(tier, level), locked: false, sold: false })
    } else {
      const item = pool[rng.int(0, pool.length)]
      if (!item) continue
      offers.push({
        kind: 'item',
        itemId: item.id,
        price: itemPrice(item.rarity, level),
        rarity: item.rarity,
        locked: false,
        sold: false,
      })
    }
  }

  return offers
}
