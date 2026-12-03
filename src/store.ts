import type { ItemStack } from './data/items'
import type { Battlefield, Galaxy } from './game/galaxy'
import {
  GALAXY_VERSION,
  battlefieldStats,
  galaxyStats,
  generateGalaxy,
  selectBattlefield,
} from './game/galaxy'
import type { ShopOffer } from './run/shop'
import type { EnemyState } from './run/enemy'
import { applyEnemyTypes, createEmptyIntel, createEnemyState, enemyStarterFor } from './run/enemy'
import { unitHp } from './sim/planet'
import { Rng } from './sim/rng'
import { OWNER } from './sim/types'
import type { UnitTypeId } from './sim/types'
import type { Roster } from './run/roster'
import { createRoster } from './run/roster'

export interface RunState {
  seed: number
  /** 星系名，如 M78 */
  name: string
  /** 已完成的战斗场次 */
  battleIndex: number
  /** 商店价格用的关卡号 = battleIndex + 1 */
  level: number
  credits: number
  roster: Roster
  items: ItemStack[]
  /** 本关已刷新的次数，决定 reroll 价格 */
  rerolls: number
  /** 锁定的货架商品 */
  shopLocks: Array<ShopOffer | null>
  /** 本关开始时的积分 */
  levelStartCredits: number
  /** 整张星系图与进度 */
  galaxy: Galaxy
  /** 系统选定的下一战场；null 表示任务已结束或待选 */
  battlefield: Battlefield | null
  result: 'running' | 'won' | 'lost'
  /** 起始机型是否已应用到玩家初始星球（旧存档迁移用） */
  starterApplied?: boolean
  /** 红方独立的军工账本：积分、编队、道具都由它自己经营 */
  enemy?: EnemyState
}

const KEY = 'stswarm.v2.run'
const OLD_KEY = 'stswarm.v1.run'

export function newRun(seed: number, starter: UnitTypeId): RunState {
  const normalized = seed >>> 0
  const galaxy = generateGalaxy(normalized)
  // 起始机型决定玩家所有初始星球的生产兵种与驻军，否则选了蜂群却出别的机型
  for (const planet of galaxy.planets) {
    if (planet.owner !== OWNER.player) continue
    planet.activeType = starter
    planet.activeTier = 1
    planet.manual = false
    planet.stacks = planet.stacks.map((stack) => ({
      ...stack,
      typeId: starter,
      topHp: unitHp(starter, stack.tier),
    }))
  }
  // 红方也有自己的开局机型：同样只使用“商店里有”的兵种
  const enemyStarter = enemyStarterFor(normalized)
  for (const planet of galaxy.planets) {
    if (planet.owner !== OWNER.enemy) continue
    planet.activeType = enemyStarter
    planet.activeTier = 1
    planet.manual = false
    planet.stacks = planet.stacks.map((stack) => ({
      ...stack,
      typeId: enemyStarter,
      tier: 1,
      topHp: unitHp(enemyStarter, 1),
    }))
  }
  const enemy = createEnemyState(enemyStarter)
  applyEnemyTypes(galaxy, enemy.roster)
  // 开局补给：一件战斗向普通道具 + 100 积分，让第一场前的营地有真实选择
  const gifts = ['warp-engine', 'plasma', 'gatling', 'heavy-frame'] as const
  const gift = gifts[new Rng((normalized ^ 0x2545f491) >>> 0).int(0, gifts.length)] as string
  // 新局开始后旧版存档已无意义，可以清掉
  removeOldKey()
  return {
    seed: normalized,
    name: galaxy.name,
    battleIndex: 0,
    level: 1,
    credits: 100,
    roster: createRoster(starter),
    items: [{ id: gift, count: 1 }],
    rerolls: 0,
    shopLocks: [null, null, null, null],
    levelStartCredits: 100,
    galaxy,
    battlefield: selectBattlefield(galaxy, 0),
    result: 'running',
    starterApplied: true,
    enemy,
  }
}

export function loadRun(): RunState | null {
  try {
    const raw = localStorage.getItem(KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as RunState
    if (!parsed || typeof parsed.seed !== 'number') return null
    if (!parsed.galaxy || !Array.isArray(parsed.galaxy.planets)) return null
    if (!Array.isArray(parsed.galaxy.sectors)) return null
    if (!parsed.roster) return null
    if (!Array.isArray(parsed.shopLocks)) parsed.shopLocks = [null, null, null, null]
    if (typeof parsed.battleIndex !== 'number') parsed.battleIndex = 0
    if (typeof parsed.level !== 'number') parsed.level = parsed.battleIndex + 1
    if (!parsed.name) parsed.name = parsed.galaxy.name ?? 'GALAXY'
    if (!parsed.result) parsed.result = 'running'

    // 星图生成规则升级：旧星图重做，保留舰队与积分，但地图进度重新开始
    if (parsed.galaxy.version !== GALAXY_VERSION) {
      const fresh = generateGalaxy(parsed.seed)
      parsed.galaxy = fresh
      parsed.name = fresh.name
      parsed.battleIndex = 0
      parsed.level = 1
      parsed.rerolls = 0
      parsed.shopLocks = [null, null, null, null]
      parsed.levelStartCredits = parsed.credits
      parsed.battlefield = selectBattlefield(fresh, 0)
      parsed.result = 'running'
      parsed.starterApplied = false
      parsed.enemy = undefined
    }

    // 旧存档迁移：之前起始机型没有写入星系，玩家选蜂群却出别的机型
    if (!parsed.starterApplied) {
      const starter = parsed.roster.slots[0]?.typeId
      if (starter) {
        for (const planet of parsed.galaxy.planets) {
          if (planet.owner !== OWNER.player) continue
          planet.activeType = starter
          planet.stacks = planet.stacks.map((stack) => ({
            ...stack,
            typeId: starter,
            topHp: unitHp(starter, stack.tier),
          }))
        }
      }
      parsed.starterApplied = true
    }

    // 旧存档没有红方军工账本：按当前种子补一套，并把红方星球换成它编队里的机型
    if (!parsed.enemy || !parsed.enemy.roster || !Array.isArray(parsed.enemy.roster.slots)) {
      const enemyStarter = enemyStarterFor(parsed.seed)
      parsed.enemy = createEnemyState(enemyStarter)
      if (!Array.isArray(parsed.enemy.items)) parsed.enemy.items = []
      if (typeof parsed.enemy.credits !== 'number') parsed.enemy.credits = 0
      for (const planet of parsed.galaxy.planets) {
        if (planet.owner !== OWNER.enemy) continue
        planet.activeType = enemyStarter
        planet.stacks = planet.stacks.map((stack) => ({
          ...stack,
          typeId: enemyStarter,
          tier: 1,
          topHp: unitHp(enemyStarter, 1),
        }))
      }
    }
    // 跨场评估只在当前星图内有效；旧档没有就补空表
    if (!parsed.enemy.intel) parsed.enemy.intel = createEmptyIntel()
    // 旧存档没有“默认生产阶数/是否手动指定”字段：补默认值，交给开战时的第一张卡规则
    for (const planet of parsed.galaxy.planets) {
      if (typeof planet.activeTier !== 'number') planet.activeTier = 1
      if (typeof planet.manual !== 'boolean') planet.manual = false
    }
    applyEnemyTypes(parsed.galaxy, parsed.enemy.roster)

    // 旧版本可能把整片领地当成首战（15V15）；载入时把不合规的大地图重选一次
    if (parsed.result === 'running') {
      const battlefield = parsed.battlefield
      const ids = battlefield && Array.isArray(battlefield.planets) ? battlefield.planets : null
      if (!ids) {
        parsed.battlefield = selectBattlefield(parsed.galaxy, parsed.battleIndex)
      } else if (ids.length > 10) {
        let fought = 0
        for (const id of ids) {
          const planet = parsed.galaxy.planets[id]
          if (planet && planet.fought > 0) fought += 1
        }
        // 只有“打过很多次”的整块再战才允许超过 10 颗
        if (fought * 2 < ids.length) {
          parsed.battlefield = selectBattlefield(parsed.galaxy, parsed.battleIndex)
        }
      } else if (ids.length < 8) {
        // 旧版本可能选出 3~6 颗的小图；只要敌方还在，就重选成常规 8~10 颗
        const hasEnemy = parsed.galaxy.planets.some((planet) => planet.owner === OWNER.enemy)
        if (hasEnemy) parsed.battlefield = selectBattlefield(parsed.galaxy, parsed.battleIndex)
      }

      // 战场里没有对手（旧选场规则留在存档里的图）：重选一次，把敌方战场合并进来
      if (parsed.battlefield) {
        const all = galaxyStats(parsed.galaxy)
        const field = battlefieldStats(parsed.galaxy, parsed.battlefield)
        if (all.enemy > 0 && field.enemy === 0) {
          parsed.battlefield = selectBattlefield(parsed.galaxy, parsed.battleIndex)
        }
      }
    }
    return parsed
  } catch {
    return null
  }
}

export function saveRun(run: RunState): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(run))
  } catch {
    /* 隐私模式下忽略 */
  }
}

export function clearRun(): void {
  try {
    localStorage.removeItem(KEY)
    localStorage.removeItem(OLD_KEY)
  } catch {
    /* ignore */
  }
}

/** 是否还残留 v1 旧存档（用于开始页提示） */
export function hasLegacyRun(): boolean {
  try {
    return Boolean(localStorage.getItem(OLD_KEY)) && !localStorage.getItem(KEY)
  } catch {
    return false
  }
}

function removeOldKey(): void {
  try {
    localStorage.removeItem(OLD_KEY)
  } catch {
    /* ignore */
  }
}
