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
import type { BattleTelemetry } from '../sim/types'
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
  /** 跨场评估：只读战场表面信息，随星图重置 */
  intel: EnemyIntel
}

/** 红方观察到的威胁类型；数值 0~0.8，按场衰减 */
export type ThreatTag = 'swarm' | 'shield' | 'range' | 'armor' | 'freeze'

export interface EnemyIntel {
  threat: Partial<Record<ThreatTag, number>>
  battles: number
  lastOutcome: 'won' | 'lost' | 'draw'
}

export function createEmptyIntel(): EnemyIntel {
  return { threat: {}, battles: 0, lastOutcome: 'draw' }
}

function clamp01(value: number): number {
  return Math.max(0, Math.min(1, value))
}

/**
 * 一场战斗后的跨场评估。
 *
 * 只吃 BattleTelemetry（出场的机型、伤害、护盾吸收、冻结次数、同屏峰值），
 * 不读玩家的商店或道具列表——红方看到的是“战场上出现了什么”，
 * 而不是“玩家背包里有什么”。
 */
export function ingestBattleReport(
  state: EnemyState,
  telemetry: BattleTelemetry,
  playerWon: boolean,
): void {
  if (!state.intel) state.intel = createEmptyIntel()
  const intel = state.intel
  intel.battles += 1
  intel.lastOutcome = playerWon ? 'lost' : 'won'

  // 旧威胁逐场衰减，避免一局定生死
  for (const tag of Object.keys(intel.threat) as ThreatTag[]) {
    intel.threat[tag] = (intel.threat[tag] ?? 0) * 0.5
  }

  const player = telemetry.player
  const totalSpawns = Object.values(player.spawns).reduce((sum, n) => sum + (n ?? 0), 0)
  const droneShare = (player.spawns.drone ?? 0) / Math.max(1, totalSpawns)
  const longShare = player.longRangeSpawns / Math.max(1, totalSpawns)
  const armorShare = player.armoredSpawns / Math.max(1, totalSpawns)
  const shieldDensity = player.shieldAbsorbed / Math.max(1, totalSpawns)
  const freezeRate = player.disables / 40

  const bump = (tag: ThreatTag, evidence: number): void => {
    const prev = intel.threat[tag] ?? 0
    intel.threat[tag] = Math.min(0.8, prev + clamp01(evidence) * 0.6)
  }
  bump('swarm', droneShare * 1.2 + (player.peakActive > 150 ? 0.25 : 0))
  bump('shield', shieldDensity * 0.2)
  bump('range', longShare * 1.2)
  bump('armor', armorShare * 1.2)
  bump('freeze', freezeRate)
}

type ThreatProfile = Partial<Record<ThreatTag, number>>

/** 单张卡的综合战力：EHP × DPS × 产能 的几何均值；机制按观测到的威胁画像折算 */
function unitPower(
  typeId: UnitTypeId,
  tier: number,
  items: readonly ItemStack[],
  unitCount: number,
  threat: ThreatProfile = {},
): number {
  const stats = resolveStats(typeId, tier, accumulate(items, unitCount))
  // 护盾是“按次免疫”，折算成等效 EHP；分裂代数直接放大有效兵力
  const ehp = (stats.hp / armorMultiplier(stats.armor)) * (1 + 0.08 * stats.shield)
  let dps = (stats.atk * (1 + stats.crit)) / stats.atkCd
  // 溅射/穿甲/减速只在“对方真的是这种编队”时才算价值
  dps *= 1 + stats.splash * (threat.swarm ?? 0) * 3
  dps *= 1 + stats.pierce * (threat.armor ?? 0) * 1.5
  const disableValue = 1 + stats.disable * ((threat.swarm ?? 0) * 0.04 + (threat.freeze ?? 0) * 0.05)
  const slowValue = 1 + stats.slow * (threat.range ?? 0) * 0.4
  const splitValue = 1 + 0.6 * Math.min(3, stats.splitGen)
  // 射程与速度不直接进 DPS，但决定能不能先手/贴脸，给一个温和的权重
  const reach = 1 + stats.range / 120
  const mobility = 1 + stats.speed / 400
  return Math.cbrt(ehp * dps * stats.prod * reach * mobility * splitValue * disableValue * slowValue)
}

function rosterPower(state: EnemyState): number {
  const threat = state.intel?.threat ?? {}
  let total = 0
  for (const slot of state.roster.slots) {
    total += unitPower(slot.typeId, slot.tier, state.items, state.roster.slots.length, threat)
  }
  return total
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

/** 机型对各类威胁的克制契合度（设计表，0~1） */
const COUNTER_TYPE_FIT: Partial<Record<ThreatTag, Partial<Record<UnitTypeId, number>>>> = {
  swarm: { bastion: 1, arc: 1, warden: 0.8, lancer: 0.4, striker: 0.3 },
  armor: { striker: 1, lancer: 0.8, bastion: 0.7 },
  range: { scout: 1, wraith: 1, arc: 0.6 },
  shield: { arc: 0.9, warden: 0.6, striker: 0.5 },
  freeze: { salvager: 0.6, colony: 0.3 },
}

function counterFitType(typeId: UnitTypeId, threat: ThreatProfile): number {
  let fit = 0
  for (const tag of Object.keys(threat) as ThreatTag[]) {
    const table = COUNTER_TYPE_FIT[tag]
    if (!table) continue
    fit += (threat[tag] ?? 0) * (table[typeId] ?? 0)
  }
  return clamp01(fit)
}

/** 道具对各类威胁的克制契合度；只做通用机制，不针对具体机型写死 */
function counterFitItem(itemId: string, threat: ThreatProfile): number {
  const item = ITEMS_BY_ID[itemId]
  if (!item) return 0
  let fit = 0
  for (const effect of item.effects) {
    switch (effect.stat) {
      case 'splash':
        fit += (threat.swarm ?? 0) * 1
        break
      case 'pierce':
        fit += (threat.armor ?? 0) * 1
        break
      case 'disable':
        fit += (threat.swarm ?? 0) * 0.6 + (threat.freeze ?? 0) * 0.2
        break
      case 'slow':
        fit += (threat.range ?? 0) * 0.7
        break
      case 'shield':
        fit += (threat.range ?? 0) * 0.5
        break
      case 'atkCd':
        fit += (threat.shield ?? 0) * 0.5 + (threat.swarm ?? 0) * 0.2
        break
      case 'atk':
        fit += (threat.shield ?? 0) * 0.4
        break
      case 'prod':
        fit += (threat.freeze ?? 0) * 0.5
        break
      case 'hp':
      case 'armor':
        fit += (threat.range ?? 0) * 0.3
        break
      case 'range':
        fit += (threat.range ?? 0) * 0.4
        break
      default:
        break
    }
  }
  if (item.keyword === 'chain') fit += (threat.swarm ?? 0) * 0.5
  return clamp01(fit)
}

/** 针对权重：30% 用于“对当前威胁的契合度”，70% 保留原有性价比判断 */
export const COUNTER_WEIGHT = 0.3

/**
 * 机型卡评分：新类型看“比当前平均强多少”，同名同阶看“合成后升多少”，
 * 再乘流派契合与支援兵种修正，最后按 30% 的针对权重调整。
 */
function unitScore(
  state: EnemyState,
  offer: Extract<ShopOffer, { kind: 'unit' }>,
  archetype: EnemyArchetype,
): number {
  const owned = state.roster.slots.filter((slot) => slot.typeId === offer.typeId)
  const canMerge = offer.tier < MAX_TIER && owned.some((slot) => slot.tier === offer.tier)
  if (state.roster.slots.length >= MAX_SLOTS && !canMerge) return Number.NEGATIVE_INFINITY

  const threat = state.intel?.threat ?? {}
  const power = unitPower(offer.typeId, offer.tier, state.items, state.roster.slots.length, threat)
  const merged = canMerge
    ? unitPower(offer.typeId, offer.tier + 1, state.items, state.roster.slots.length, threat)
    : power
  const marginal = canMerge
    ? merged - power
    : power - averagePower(state) + (owned.length === 0 ? NEW_TYPE_BONUS : 0)
  const affinity = ARCHETYPE_TYPES[archetype].has(offer.typeId) ? 1.15 : 0.95
  const fit = counterFitType(offer.typeId, threat)
  return (
    marginal * affinity * supportMultiplier(offer.typeId, state) * (1 + COUNTER_WEIGHT * fit) -
    offer.price * PRICE_WEIGHT
  )
}

/** 道具评分：对当前整支编队的战力提升 + 关键词收益，再乘流派契合与针对权重 */
function itemScore(
  state: EnemyState,
  offer: Extract<ShopOffer, { kind: 'item' }>,
  archetype: EnemyArchetype,
): number {
  const before = rosterPower(state)
  const after = rosterPower({ ...state, items: withItem(state.items, offer.itemId) })
  const gain = (after - before) * ITEM_SPREAD + keywordValue(offer.itemId)
  const fit = counterFitItem(offer.itemId, state.intel?.threat ?? {})
  return (
    gain * itemAffinity(offer.itemId, archetype) * (1 + COUNTER_WEIGHT * fit) -
    offer.price * PRICE_WEIGHT
  )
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
    intel: createEmptyIntel(),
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
  if (!state.intel) state.intel = createEmptyIntel()
  const stats = galaxyStats(galaxy)
  // 共享保底不缩水；难度系数只作用于星球税收
  const floor = battleFloor(completedBattles - 1)
  const tax = Math.round(1.2 * stats.enemy * difficultyConfig().incomeScale)
  state.credits += floor + tax

  const level = completedBattles + 1
  const rng = new Rng((seed ^ Math.imul(completedBattles + 1, 0x9e3779b1) ^ 0x51ed270b) >>> 0)
  const threat = state.intel?.threat ?? {}
  // 红方的军工也会按观察到的情况调整采购方向：不是保证出装，只是提高对应货架的概率
  const stock = rollStock(rng, level, state.roster, {
    item: (id) => 1 + 0.5 * counterFitItem(id, threat),
    unit: (id) => 1 + 0.5 * counterFitType(id, threat),
  })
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
