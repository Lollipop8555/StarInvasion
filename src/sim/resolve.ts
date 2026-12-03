import type { ItemStack, KeywordId } from '../data/items'
import { ITEMS_BY_ID } from '../data/items'
import type { StatKey } from '../data/stats'
import { applySoftCap } from '../data/stats'
import type { ResolvedStats } from '../data/units'
import { UNITS, massStats } from '../data/units'
import type { UnitTypeId } from '../sim/types'

const STAT_KEYS: readonly StatKey[] = [
  'hp',
  'atk',
  'speed',
  'atkCd',
  'range',
  'prod',
  'crit',
  'armor',
  'shield',
  'splitGen',
  'pierce',
  'splash',
  'slow',
  'disable',
  'capture',
]

export interface LoadoutMods {
  /** 各属性的原始累计增量（未乘机型系数、未过软上限） */
  raw: Record<StatKey, number>
  /** 道具质量累计（未乘机型系数） */
  mass: number
  /** 每颗己方星驻军上限累计 */
  garrisonCap: number
  keywords: Set<KeywordId>
  /** 已装备机型数量，用于混编协同协议 */
  unitCount: number
}

function zeroRaw(): Record<StatKey, number> {
  const record = {} as Record<StatKey, number>
  for (const key of STAT_KEYS) record[key] = 0
  return record
}

export function emptyMods(unitCount = 0): LoadoutMods {
  return { raw: zeroRaw(), mass: 0, garrisonCap: 0, keywords: new Set(), unitCount }
}

/** 把已购买的道具折算成原始增量 */
export function accumulate(items: readonly ItemStack[], unitCount = 0): LoadoutMods {
  const mods = emptyMods(unitCount)
  for (const stack of items) {
    const def = ITEMS_BY_ID[stack.id]
    if (!def) continue
    if (def.keyword) mods.keywords.add(def.keyword)
    mods.mass += (def.mass ?? 0) * stack.count
    mods.garrisonCap += (def.garrisonCap ?? 0) * stack.count
    for (const effect of def.effects) {
      mods.raw[effect.stat] += effect.value * stack.count
    }
  }
  return mods
}

/**
 * 最终属性 = 基础 × (1 + 成长 × (阶−1)) × (1 + 抹零并软上限后的道具贡献)
 * 道具贡献 = Σ(道具效果) × 该机型的响应系数
 */
export function resolveStats(
  typeId: UnitTypeId,
  tier: number,
  mods: LoadoutMods,
): ResolvedStats {
  const def = UNITS[typeId]
  const profile = def.profile
  const steps = Math.max(0, tier - 1)
  const growth = def.growth

  // splitGen 是"能力型"属性：没写进 profile 的机型完全不响应
  const contribute = (stat: StatKey): number => {
    const scale = stat === 'splitGen' ? (profile[stat] ?? 0) : (profile[stat] ?? 1)
    return mods.raw[stat] * scale
  }
  const mixed =
    mods.keywords.has('mixed') && mods.unitCount >= 2 ? 0.25 : 0

  const hpBonus = applySoftCap(contribute('hp') + mixed, 'hp')
  const atkBonus = applySoftCap(contribute('atk') + mixed, 'atk')
  const speedBonus = applySoftCap(contribute('speed'), 'speed')
  const cdBonus = applySoftCap(contribute('atkCd'), 'atkCd')
  const rangeBonus = applySoftCap(contribute('range'), 'range')
  const prodBonus = applySoftCap(contribute('prod'), 'prod')
  const critBonus = applySoftCap(contribute('crit'), 'crit')
  const armorBonus = applySoftCap(contribute('armor'), 'armor')
  const shieldBonus = applySoftCap(contribute('shield'), 'shield')
  const splitBonus = applySoftCap(contribute('splitGen'), 'splitGen')
  // 以下五项是"能力型"属性：只有 profile 里写了响应系数的机型才吃收益，
  // 这就是"同一件道具装在不同机型上收益天差地别"的来源。
  const pierceBonus = applySoftCap(contribute('pierce'), 'pierce')
  const splashBonus = applySoftCap(contribute('splash'), 'splash')
  const slowBonus = applySoftCap(contribute('slow'), 'slow')
  const disableBonus = applySoftCap(contribute('disable'), 'disable')
  const captureBonus = applySoftCap(contribute('capture'), 'capture')

  const mass = Math.max(0.1, def.mass + mods.mass * def.massFactor)
  const derived = massStats(mass)

  return {
    hp: def.hp * (1 + growth.hp * steps) * (1 + hpBonus),
    atk: def.atk * (1 + growth.atk * steps) * (1 + atkBonus),
    speed: def.speed * (1 + growth.speed * steps) * (1 + speedBonus),
    mass,
    turnRate: derived.turnRate,
    accel: derived.accel,
    firingArc: def.firingArc,
    atkCd: Math.max(0.08, def.atkCd * (1 - growth.cd * steps) * (1 - cdBonus)),
    range: def.range * (1 + rangeBonus),
    hitR: def.hitR,
    acquire: def.acquire,
    armor: armorBonus,
    crit: critBonus,
    shield: Math.round(shieldBonus),
    prod: def.prodMul * (1 + prodBonus),
    // 分裂代数：软上限之后再封顶 +2（一级蜂群最多 8 架/母体）。
  // 这是分裂链深度上限，不是人口上限；堆再多分裂道具也不会回到 16 架。
  splitGen: Math.min(2, Math.round(splitBonus)),
    pierce: Math.min(0.9, pierceBonus),
    splash: Math.min(0.9, splashBonus),
    slow: Math.min(0.85, slowBonus),
    disable: disableBonus,
    capture: Math.round(captureBonus),
  }
}
