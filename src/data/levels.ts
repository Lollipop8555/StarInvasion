export interface LevelConfig {
  level: number
  /** 星球总数（含母星） */
  planets: number
  enemies: number
  gold: number
  /** 每方战场限员 */
  cap: number
  /** AI 强度 0.8 ~ 1.6 */
  ai: number
  /** AI 行为等级 0~3；经典模式不填则按关卡推导 */
  tier?: number
  /** AI 两次决策之间的最小间隔（秒）；不填按 1 秒 */
  aiInterval?: number
  /** 首战接触模式：AI 不主动进攻玩家，守军规模也受限 */
  contact?: boolean
}

export const LEVELS: readonly LevelConfig[] = [
  { level: 1, planets: 6, enemies: 1, gold: 0, cap: 60, ai: 0.8 },
  { level: 2, planets: 7, enemies: 1, gold: 1, cap: 65, ai: 0.9 },
  { level: 3, planets: 8, enemies: 2, gold: 1, cap: 70, ai: 1.0 },
  { level: 4, planets: 8, enemies: 2, gold: 2, cap: 75, ai: 1.1 },
  { level: 5, planets: 9, enemies: 3, gold: 2, cap: 80, ai: 1.2 },
  { level: 6, planets: 9, enemies: 3, gold: 1, cap: 85, ai: 1.3 },
  { level: 7, planets: 10, enemies: 3, gold: 2, cap: 90, ai: 1.45 },
  { level: 8, planets: 10, enemies: 4, gold: 1, cap: 100, ai: 1.6 },
]

export const FINAL_LEVEL = LEVELS.length

export function levelConfig(level: number): LevelConfig {
  const found = LEVELS[level - 1]
  if (found) return found
  const last = LEVELS[LEVELS.length - 1] as LevelConfig
  return {
    ...last,
    level,
    cap: Math.min(120, last.cap + (level - FINAL_LEVEL) * 6),
    ai: Math.min(2.2, last.ai + (level - FINAL_LEVEL) * 0.1),
  }
}
