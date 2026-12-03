import type { ItemStack } from '../data/items'
import { ITEMS_BY_ID } from '../data/items'
import type { StatKey } from '../data/stats'
import { GALAXY_UNIT_ORDER } from '../data/units'
import { difficultyConfig } from '../difficulty'
import type { Galaxy } from '../game/galaxy'
import { galaxyStats } from '../game/galaxy'
import { armorMultiplier } from '../sim/combat'
import { battleFloor } from '../sim/economy'
import { accumulate, resolveStats } from '../sim/resolve'
import { Rng } from '../sim/rng'
import type { UnitTypeId } from '../sim/types'
import { OWNER } from '../sim/types'
import type { Roster } from './roster'
import {
  addCard,
  createRoster,
  MAX_SLOTS,
  MAX_TIER,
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
/** 价格在评分里的权重：让红方在“买卡”和“买装备”之间按性价比比较 */
const PRICE_WEIGHT = 0.002
/** 新兵种即使面板持平，也多一条生产/克制路线，给一点基础价值 */
const NEW_TYPE_BONUS = 0.15
/** 道具加成作用于整支军队（多颗星同时生产），评分时放大一点 */
const ITEM_SPREAD = 1.5

export type EnemyArchetype = 'armor' | 'swarm' | 'firepower' | 'speed' | 'control' | 'balanced'

const ARCHETYPE_BY_TYPE: Record<UnitTypeId, EnemyArchetype> = {
  scout: 'speed',
  guard: 'armor',
  striker: 'firepower',
  drone: 'swarm',
  colony: 'swarm',
  jammer: 'control',
  lancer: 'firepower',
  bastion: 'firepower',
  wraith: 'speed',
  salvager: 'swarm',
  warden: 'armor',
  arc: 'speed',
}

const ARCHETYPE_TYPES: Record<EnemyArchetype, ReadonlySet<UnitTypeId>> = {
  armor: new Set(['guard', 'warden']),
  swarm: new Set(['drone', 'colony', 'salvager']),
  firepower: new Set(['striker', 'lancer', 'bastion']),
  speed: new Set(['scout', 'wraith', 'arc']),
  control: new Set(['jammer']),
  balanced: new Set(),
}

const SUPPORT_TYPES: ReadonlySet<UnitTypeId> = new Set(['colony', 'jammer', 'salvager', 'warden'])

/** 各流派偏好的属性：只作为“同样性价比时优先买什么”的软权重 */
const ARCHETYPE_WEIGHTS: Record<EnemyArchetype, Partial<Record<StatKey, number>>> = {
  armor: { hp: 1, armor: 1, speed: -0.2 },
  swarm: { prod: 1, splitGen: 1, hp: -0.1 },
  firepower: { atk: 1, crit: 0.8, pierce: 0.6, splash: 0.6, atkCd: 0.5 },
  speed: { speed: 1, atkCd: 0.6, crit: 0.5 },
  control: { slow: 1, disable: 1, range: 0.3 },
  balanced: { hp: 0.5, atk: 0.5, speed: 0.5, atkCd: 0.5, range: 0.5, prod: 0.5, armor: 0.5 },
}

/** 红方的流派由它的第一张卡决定，之后保持自己的打法 */
export function enemyArchetype(roster: Roster): EnemyArchetype {
  const first = roster.slots[0]
  return first ? ARCHETYPE_BY_TYPE[first.typeId] ?? 'balanced' : 'balanced'
}

/** 单张卡的综合战力：EHP × DPS × 产能 的几何均值 */
function unitPower(
  typeId: UnitTypeId,
  tier: number,
  items: readonly ItemStack[],
  unitCount: number,
): number {
  const stats = resolveStats(typeId, tier, accumulate(items, unitCount))
  const ehp = stats.hp / armorMultiplier(stats.armor)
  const dps = (stats.atk * (1 + stats.crit)) / stats.atkCd
  // 射程与速度不直接进 DPS，但决定能不能先手/贴脸，给一个温和的权重
  const reach = 1 + stats.range / 120
  const mobility = 1 + stats.speed / 400
  return Math.cbrt(ehp * dps * stats.prod * reach * mobility)
}

function rosterPower(state: EnemyState): number {
  let total = 0
  for (const slot of state.roster.slots) {
    total += unitPower(slot.typeId, slot.tier, state.items, state.roster.slots.length)
  }
  return total
}

function averagePower(state: EnemyState): number {
  const size = state.roster.slots.length
  return size > 0 ? rosterPower(state) / size : 0
}

function withItem(items: readonly ItemStack[], id: string): ItemStack[] {
  const next = items.map((item) => ({ ...item }))
  const stack = next.find((item) => item.id === id)
  if (stack) stack.count += 1
  else next.push({ id, count: 1 })
  return next
}

/** 道具与流派的契合度：只做软加权，不改变道具本身的效果 */
function itemAffinity(itemId: string, archetype: EnemyArchetype): number {
  const item = ITEMS_BY_ID[itemId]
  if (!item) return 1
  const weights = ARCHETYPE_WEIGHTS[archetype]
  let sum = 0
  for (const effect of item.effects) {
    const weight = weights[effect.stat] ?? 0
    if (weight === 0) continue
    const value =
      effect.stat === 'armor' || effect.stat === 'shield' || effect.stat === 'splitGen'
        ? effect.value * 0.15
        : effect.value
    sum += value * weight
  }
  return 1 + Math.max(-0.25, Math.min(0.35, sum))
}

/** 关键词/驻军上限这类不进面板的收益 */
function keywordValue(itemId: string): number {
  const item = ITEMS_BY_ID[itemId]
  if (!item) return 0
  if (item.keyword === 'chain') return 0.08
  if (item.keyword === 'mixed') return 0.1
  if (item.keyword === 'siphon') return 0.08
  if (item.garrisonCap) return item.garrisonCap * 0.01
  return 0
}

/** 支援兵种只在“缺战斗兵种”时值得买，避免红方把前线铺满殖民船 */
function supportMultiplier(typeId: UnitTypeId, state: EnemyState): number {
  if (!SUPPORT_TYPES.has(typeId)) return 1
  const combat = state.roster.slots.filter((slot) => !SUPPORT_TYPES.has(slot.typeId)).length
  const support = state.roster.slots.filter((slot) => SUPPORT_TYPES.has(slot.typeId)).length
  if (combat >= 2) return support >= 1 ? 0.55 : 0.75
  return 1.05
}

/**
 * 机型卡评分：新类型看“比当前平均强多少”，同名同阶看“合成后升多少”，
 * 再乘流派契合与支援兵种修正，减去价格。
 */
function unitScore(
  state: EnemyState,
  offer: Extract<ShopOffer, { kind: 'unit' }>,
  archetype: EnemyArchetype,
): number {
  const owned = state.roster.slots.filter((slot) => slot.typeId === offer.typeId)
  const canMerge = offer.tier < MAX_TIER && owned.some((slot) => slot.tier === offer.tier)
  if (state.roster.slots.length >= MAX_SLOTS && !canMerge) return Number.NEGATIVE_INFINITY

  const power = unitPower(offer.typeId, offer.tier, state.items, state.roster.slots.length)
  const merged = canMerge
    ? unitPower(offer.typeId, offer.tier + 1, state.items, state.roster.slots.length)
    : power
  const marginal = canMerge
    ? merged - power
    : power - averagePower(state) + (owned.length === 0 ? NEW_TYPE_BONUS : 0)
  const affinity = ARCHETYPE_TYPES[archetype].has(offer.typeId) ? 1.15 : 0.95
  return marginal * affinity * supportMultiplier(offer.typeId, state) - offer.price * PRICE_WEIGHT
}

/** 道具评分：对当前整支编队的战力提升 + 关键词收益，再乘流派契合 */
function itemScore(
  state: EnemyState,
  offer: Extract<ShopOffer, { kind: 'item' }>,
  archetype: EnemyArchetype,
): number {
  const before = rosterPower(state)
  const after = rosterPower({ ...state, items: withItem(state.items, offer.itemId) })
  const gain = (after - before) * ITEM_SPREAD + keywordValue(offer.itemId)
  return gain * itemAffinity(offer.itemId, archetype) - offer.price * PRICE_WEIGHT
}

/** 红方开局机型：由种子决定，玩家看不到也选不了 */
export function enemyStarterFor(seed: number): UnitTypeId {
  const rng = new Rng((seed ^ 0x27d4eb2d) >>> 0)
  return GALAXY_UNIT_ORDER[rng.int(0, GALAXY_UNIT_ORDER.length)] as UnitTypeId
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
    const card = ordered[index % ordered.length] as { typeId: UnitTypeId; tier: number }
    planet.activeType = card.typeId
    planet.activeTier = card.tier
    index += 1
  }
}

function ownedTypesOf(state: EnemyState): Set<UnitTypeId> {
  return new Set(state.roster.slots.map((slot) => slot.typeId))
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
  // 共享保底不缩水；难度系数只作用于星球税收
  const floor = battleFloor(completedBattles - 1)
  const tax = Math.round(1.2 * stats.enemy * difficultyConfig().incomeScale)
  state.credits += floor + tax

  const level = completedBattles + 1
  const rng = new Rng((seed ^ Math.imul(completedBattles + 1, 0x9e3779b1) ^ 0x51ed270b) >>> 0)
  const stock = rollStock(rng, level, state.roster)
  const archetype = enemyArchetype(state.roster)

  let unitsBought = 0
  let itemsBought = 0
  for (let guard = 0; guard < MAX_PURCHASES; guard += 1) {
    const owned = ownedTypesOf(state)
    let best: { offer: ShopOffer; score: number } | null = null

    for (const offer of stock) {
      if (offer.sold || offer.price > state.credits) continue
      let score = Number.NEGATIVE_INFINITY
      if (offer.kind === 'unit') {
        if (!owned.has(offer.typeId) && owned.size >= MAX_TYPES) continue
        // 同一回合买得越多，边际收益越低，避免一口气全买成卡
        score = unitScore(state, offer, archetype) * Math.pow(0.85, unitsBought)
      } else {
        score = itemScore(state, offer, archetype) * Math.pow(0.9, itemsBought)
      }
      if (score > 0 && (!best || score > best.score)) best = { offer, score }
    }

    if (!best) break
    const offer = best.offer
    if (offer.kind === 'unit') {
      if (buyUnit(state, offer)) unitsBought += 1
      offer.sold = true
    } else {
      if (buyItem(state, offer)) itemsBought += 1
      offer.sold = true
    }
  }

  compactRoster(state.roster)
  applyEnemyTypes(galaxy, state.roster)
}
