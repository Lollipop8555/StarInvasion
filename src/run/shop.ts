import type { ItemDef, Rarity } from '../data/items'
import { ITEMS } from '../data/items'
import type { Rng } from '../sim/rng'
import type { UnitTypeId } from '../sim/types'
import { UNIT_ORDER } from '../data/units'
import type { Roster } from './roster'
import { cardPrice } from './roster'

export type ShopOffer =
  | { kind: 'unit'; typeId: UnitTypeId; tier: number; price: number; locked: boolean; sold: boolean }
  | { kind: 'item'; itemId: string; price: number; rarity: Rarity; locked: boolean; sold: boolean }

/** 红方货架的软加权：只影响出现概率，不保证出装 */
export interface StockBias {
  item?: (itemId: string) => number
  unit?: (typeId: UnitTypeId) => number
}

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

/**
 * 道具稀有度的关卡权重：
 * - 前期只想要便宜货，普通权重拉高、稀有压低；
 * - 中期平均；
 * - 后期转成“先出贵的”，稀有/史诗权重上调。
 */
function itemRarityWeight(rarity: Rarity, level: number): number {
  if (level <= 2) {
    if (rarity === 'common') return 1.6
    if (rarity === 'rare') return 0.45
    return 0.15
  }
  if (level <= 5) {
    if (rarity === 'common') return 1
    if (rarity === 'rare') return 1
    return 0.6
  }
  if (rarity === 'common') return 0.5
  if (rarity === 'rare') return 1.25
  return 1.5
}

function pickWeightedItem(
  pool: readonly ItemDef[],
  level: number,
  rng: Rng,
  bias?: (itemId: string) => number,
): ItemDef {
  const weights = pool.map(
    (item) => item.weight * itemRarityWeight(item.rarity, level) * Math.max(0.01, bias?.(item.id) ?? 1),
  )
  const total = weights.reduce((sum, weight) => sum + weight, 0)
  let roll = rng.float() * total
  for (let i = 0; i < pool.length; i++) {
    roll -= weights[i] as number
    if (roll <= 0) return pool[i] as ItemDef
  }
  return pool[pool.length - 1] as ItemDef
}

/** 生成 4 个货架商品：固定 2 张机型卡 + 2 件道具，避免整页全是武器 */
export function rollStock(
  rng: Rng,
  level: number,
  roster: Roster,
  bias?: StockBias,
): ShopOffer[] {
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

  const makeUnit = (): ShopOffer => {
    // 卡阶随机：买低阶卡也是合法的，多出来的同名实例可以共存或合成
    let typeId: UnitTypeId
    if (bias?.unit) {
      const weights = UNIT_ORDER.map((id) => Math.max(0.01, bias.unit?.(id) ?? 1))
      const total = weights.reduce((sum, weight) => sum + weight, 0)
      let roll = rng.float() * total
      typeId = UNIT_ORDER[UNIT_ORDER.length - 1] as UnitTypeId
      for (let i = 0; i < weights.length; i++) {
        roll -= weights[i] as number
        if (roll <= 0) {
          typeId = UNIT_ORDER[i] as UnitTypeId
          break
        }
      }
    } else {
      typeId = UNIT_ORDER[rng.int(0, UNIT_ORDER.length)] as UnitTypeId
    }
    const tier = rollCardTier(level, rng)
    return {
      kind: 'unit',
      typeId,
      tier,
      price: cardPrice(tier, level),
      locked: false,
      sold: false,
    }
  }

  const units: ShopOffer[] = [makeUnit(), makeUnit()]
  const items: ShopOffer[] = []
  const itemPool = [...pool]
  for (let i = 0; i < 2 && itemPool.length > 0; i++) {
    const item = pickWeightedItem(itemPool, level, rng, bias?.item)
    itemPool.splice(itemPool.indexOf(item), 1)
    items.push({
      kind: 'item',
      itemId: item.id,
      price: itemPrice(item.rarity, level),
      rarity: item.rarity,
      locked: false,
      sold: false,
    })
  }

  // 前期便宜的排前面，后期贵的排前面；中期保持抽出的顺序
  if (level <= 2) items.sort((a, b) => a.price - b.price)
  else if (level >= 6) items.sort((a, b) => b.price - a.price)

  const offers: ShopOffer[] = []
  for (let i = 0; i < 2; i++) {
    offers.push(units[i] as ShopOffer)
    if (items[i]) offers.push(items[i] as ShopOffer)
  }
  // 兜底：道具池异常为空时用机型卡补满 4 格
  while (offers.length < 4) offers.push(makeUnit())
  return offers
}
