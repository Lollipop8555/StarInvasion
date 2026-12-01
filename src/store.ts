import type { ItemStack } from './data/items'
import type { ShopOffer } from './run/shop'
import type { UnitTypeId } from './sim/types'
import type { Roster } from './run/roster'
import { createRoster } from './run/roster'

export interface RunState {
  seed: number
  level: number
  credits: number
  roster: Roster
  items: ItemStack[]
  /** 本关已刷新的次数，决定 reroll 价格 */
  rerolls: number
  /** 锁定的货架商品：锁了就会带到下一关 */
  shopLocks: Array<ShopOffer | null>
  /** 本关开始时的积分，用于失败结算展示 */
  levelStartCredits: number
}

const KEY = 'stswarm.v1.run'

export function newRun(seed: number, starter: UnitTypeId): RunState {
  return {
    seed,
    level: 1,
    credits: 0,
    roster: createRoster(starter),
    items: [],
    rerolls: 0,
    shopLocks: [null, null, null, null],
    levelStartCredits: 0,
  }
}

export function loadRun(): RunState | null {
  try {
    const raw = localStorage.getItem(KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as RunState
    if (!parsed || typeof parsed.level !== 'number' || !parsed.roster) return null
    if (!Array.isArray(parsed.shopLocks)) parsed.shopLocks = [null, null, null, null]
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
  } catch {
    /* ignore */
  }
}
