import { distance } from './math'
import { garrisonCount } from './planet'
import type { Planet } from './types'
import { OWNER } from './types'

export type AiTier = 0 | 1 | 2 | 3

export interface AiProfile {
  /** 每次出兵数量 */
  batch: number
  /** 保留驻军（低于这个数不出兵） */
  reserve: number
}

export const AI_PROFILES: readonly AiProfile[] = [
  { batch: 1, reserve: 10 },
  { batch: 2, reserve: 8 },
  { batch: 3, reserve: 20 },
  { batch: 3, reserve: 20 },
]

/** AI 强度：场次与危机度共同决定，0.8 ~ 2.6 */
export function aiStrengthOf(battleIndex: number, crisis: number): number {
  return Math.max(0.8, Math.min(2.6, 0.8 + 0.05 * battleIndex + 0.35 * crisis))
}

/** 行为等级：前 2 场 T0；3~5 场 T1；6~9 场 T2；10+ 或高危机 T3 */
export function aiTierOf(battleIndex: number, crisis: number): AiTier {
  if (battleIndex >= 9 || crisis >= 0.35) return 3
  if (battleIndex >= 5) return 2
  if (battleIndex >= 2) return 1
  return 0
}

export interface TargetOptions {
  /** 优先资源星 */
  preferResource?: boolean
  /** 集火锚点（母星） */
  focusAnchor?: boolean
  /** 抓玩家远征后留下的空星 */
  expedition?: ReadonlySet<number>
  /** 本次可投入的兵力（驻军 − 保留量）；用于"打不打得动"的可行性衰减 */
  available?: number
  /** 额外候选过滤：例如只允许沿相位线相邻的目标 */
  allowed?: (planet: Planet) => boolean
}

/**
 * 敌方选靶：偏好"弱、近、值钱"的星球。
 * 只做单步评估，靠出兵频率与数量形成压力。
 */
export function pickTarget(
  source: Planet,
  planets: readonly Planet[],
  options: TargetOptions = {},
): Planet | null {
  let best: Planet | null = null
  let bestScore = -Infinity

  for (const planet of planets) {
    if (planet.owner === source.owner) continue
    if (options.allowed && !options.allowed(planet)) continue

    const dist = distance(source.x, source.y, planet.x, planet.y) || 1
    const strength = garrisonCount(planet)
    const weakness = 1 / (1 + strength * 0.12)
    const proximity = 620 / (dist + 260)
    const gold = planet.gold ? (options.preferResource ? 1.8 : 1.5) : 1
    const resource = planet.resource && !planet.gold ? (options.preferResource ? 1.5 : 1.1) : 1
    const priority = planet.owner === OWNER.player ? 1.15 : 1
    // 中立星：打下来直接变成产能，值得优先抢
    const neutral = planet.owner === OWNER.neutral ? 1.35 : 1
    const anchor = options.focusAnchor && planet.home ? 1.4 : 1
    const expedition = options.expedition?.has(planet.id) ? 1.35 : 1
    // 可行性：可投入兵力远少于守军时，别把兵送进去
    const available = options.available
    const feasibility =
      available === undefined ? 1 : available / (available + strength * 0.6 + 2)
    const score =
      weakness * proximity * gold * resource * priority * neutral * anchor * expedition * feasibility

    if (score > bestScore) {
      bestScore = score
      best = planet
    }
  }

  return best
}
