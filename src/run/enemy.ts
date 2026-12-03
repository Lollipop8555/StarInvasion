import type { ItemStack, Rarity } from '../data/items'
import { UNIT_ORDER } from '../data/units'
import { difficultyConfig } from '../difficulty'
import type { Galaxy } from '../game/galaxy'
import { galaxyStats } from '../game/galaxy'
import { enemyIncome } from '../sim/economy'
import { Rng } from '../sim/rng'
import type { UnitTypeId } from '../sim/types'
import { OWNER } from '../sim/types'
import type { Roster } from './roster'
import {
  addCard,
  createRoster,
  mergeSlots,
  mergeTierOf,
} from './roster'
import type { ShopOffer } from './shop'
import { rollStock } from './shop'

/**
 * 红方的独立军工体系。
 *
 * 和玩家共用同一套规则（商店出卡、同名合并、道具叠加、价格随关卡上涨），
 * 但账本、货架、编队、道具全是红方自己的：
 * - 不读取玩家的仓库或商店；
 * - 收入来自它实际控制的星球（帝国税基），不是凭空加属性；
 * - 每场战斗结束后按自己的种子刷一次货架并消费。
 */
export interface EnemyState {
  credits: number
  roster: Roster
  items: ItemStack[]
}

/** 每场战斗后最多采购几件商品 */
const MAX_PURCHASES = 3
/** 红方不会无脑铺满 6 个兵种：集中培养几支主力，才有机会升到高阶 */
const MAX_TYPES = 4

const RARITY_RANK: Record<Rarity, number> = { common: 0, rare: 1, epic: 2 }

/** 红方开局机型：由种子决定，玩家看不到也选不了 */
export function enemyStarterFor(seed: number): UnitTypeId {
  const rng = new Rng((seed ^ 0x27d4eb2d) >>> 0)
  return UNIT_ORDER[rng.int(0, UNIT_ORDER.length)] as UnitTypeId
}

export function createEnemyState(starter: UnitTypeId): EnemyState {
  return {
    credits: 0,
    roster: createRoster(starter),
    items: [],
  }
}

/** 红方各机型的最高阶，供战斗出兵使用 */
export function enemyTiers(roster: Roster): Partial<Record<UnitTypeId, number>> {
  const tiers: Partial<Record<UnitTypeId, number>> = {}
  for (const slot of roster.slots) {
    const current = tiers[slot.typeId] ?? 0
    if (slot.tier > current) tiers[slot.typeId] = slot.tier
  }
  return tiers
}

/**
 * 把红方的编队机型铺到它控制的星球上。
 * 红方生产什么完全取决于它在自己商店里买到过什么，不会出现“没买过却在用”的机型。
 */
export function applyEnemyTypes(galaxy: Galaxy, roster: Roster): void {
  if (roster.slots.length === 0) return
  const ordered = [...roster.slots].sort(
    (a, b) => b.tier - a.tier || a.typeId.localeCompare(b.typeId),
  )
  let index = 0
  for (const planet of galaxy.planets) {
    if (planet.owner !== OWNER.enemy) continue
    planet.activeType = (ordered[index % ordered.length] as { typeId: UnitTypeId }).typeId
    index += 1
  }
}

function ownedTypesOf(state: EnemyState): Set<UnitTypeId> {
  return new Set(state.roster.slots.map((slot) => slot.typeId))
}

/**
 * 机型卡的采购优先级：能直接合成升阶的最优先，其次是已有主力机型，再看卡阶。
 * 这样红方会和玩家一样把资源集中在几支舰队上，而不是每个兵种各买一张。
 */
function unitOfferValue(state: EnemyState, offer: Extract<ShopOffer, { kind: 'unit' }>): number {
  let bestTier = 0
  let sameTier = false
  for (const slot of state.roster.slots) {
    if (slot.typeId !== offer.typeId) continue
    if (slot.tier > bestTier) bestTier = slot.tier
    if (slot.tier === offer.tier) sameTier = true
  }
  let value = offer.tier * 12 - offer.price * 0.08
  if (bestTier > 0) value += 40
  if (sameTier) value += 120
  return value
}

function buyUnit(state: EnemyState, offer: Extract<ShopOffer, { kind: 'unit' }>): boolean {
  if (state.credits < offer.price) return false
  const result = addCard(state.roster, offer.typeId, offer.tier, offer.price)
  if (!result.ok) return false
  state.credits -= offer.price
  return true
}

function buyItem(state: EnemyState, offer: Extract<ShopOffer, { kind: 'item' }>): boolean {
  if (state.credits < offer.price) return false
  const stack = state.items.find((item) => item.id === offer.itemId)
  if (stack) stack.count += 1
  else state.items.push({ id: offer.itemId, count: 1 })
  state.credits -= offer.price
  return true
}

/** 同名同阶立即合成，红方和玩家一样可以把 6 个槽位滚成高阶舰队 */
function compactRoster(roster: Roster): void {
  for (let guard = 0; guard < 12; guard += 1) {
    let merged = false
    for (let index = 0; index < roster.slots.length; index += 1) {
      if (mergeTierOf(roster, index) === null) continue
      mergeSlots(roster, index)
      merged = true
      break
    }
    if (!merged) return
  }
}

/**
 * 一场战斗结束后的红方回合：按控制区结算军工预算，在自己的商店消费，
 * 再把买到的机型铺回星球。整个过程没有额外补贴或直接加属性。
 */
export function runEnemyTurn(
  state: EnemyState,
  galaxy: Galaxy,
  seed: number,
  completedBattles: number,
): void {
  const stats = galaxyStats(galaxy)
  state.credits += Math.round(enemyIncome(stats.enemy, completedBattles) * difficultyConfig().incomeScale)

  const level = completedBattles + 1
  const rng = new Rng((seed ^ Math.imul(completedBattles + 1, 0x9e3779b1) ^ 0x51ed270b) >>> 0)
  const stock = rollStock(rng, level, state.roster)

  for (let bought = 0; bought < MAX_PURCHASES; bought += 1) {
    const owned = ownedTypesOf(state)
    const units = stock.filter(
      (offer): offer is Extract<ShopOffer, { kind: 'unit' }> =>
        offer.kind === 'unit' &&
        !offer.sold &&
        offer.price <= state.credits &&
        (owned.has(offer.typeId) || owned.size < MAX_TYPES),
    )
    const items = stock.filter(
      (offer): offer is Extract<ShopOffer, { kind: 'item' }> =>
        offer.kind === 'item' && !offer.sold && offer.price <= state.credits,
    )
    if (units.length === 0 && items.length === 0) break

    // 前两笔优先补舰队，之后优先补道具，保证两条线都在长
    const preferItem = bought >= 2 || units.length === 0
    if (preferItem && items.length > 0) {
      const offer = [...items].sort(
        (a, b) => RARITY_RANK[b.rarity] - RARITY_RANK[a.rarity] || a.price - b.price,
      )[0] as Extract<ShopOffer, { kind: 'item' }>
      if (!buyItem(state, offer)) {
        offer.sold = true
        continue
      }
      offer.sold = true
      continue
    }

    const offer = [...units].sort(
      (a, b) => unitOfferValue(state, b) - unitOfferValue(state, a),
    )[0] as Extract<ShopOffer, { kind: 'unit' }>
    if (!buyUnit(state, offer)) {
      offer.sold = true
      continue
    }
    offer.sold = true
  }

  compactRoster(state.roster)
  applyEnemyTypes(galaxy, state.roster)
}
