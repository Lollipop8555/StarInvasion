import type { LevelConfig } from './data/levels'
import { aiTierOf } from './sim/ai'

export type Difficulty = 'easy' | 'normal' | 'hard'

export const DIFFICULTY_ORDER: readonly Difficulty[] = ['easy', 'normal', 'hard']

export interface DifficultyConfig {
  /** 在基础行为等级上偏移多少（0~3，负数更笨） */
  tierOffset: number
  /** AI 两次决策之间的最小间隔（秒），越大反应越慢 */
  interval: number
  /** 红方军工预算倍率 */
  incomeScale: number
}

const KEY = 'stswarm.difficulty'

/**
 * 三档难度只改 AI 的“脑子”和“手速”，不改玩家数值：
 * - 轻松：决策更慢、行为等级降一档、帝国军工预算打折，适合第一次玩；
 * - 标准：和之前一致；
 * - 硬核：反应更快、行为等级高一档、军工预算略高。
 */
export const DIFFICULTIES: Record<Difficulty, DifficultyConfig> = {
  easy: { tierOffset: -1, interval: 2.2, incomeScale: 0.7 },
  normal: { tierOffset: 0, interval: 1, incomeScale: 1 },
  hard: { tierOffset: 1, interval: 0.65, incomeScale: 1.15 },
}

function readDifficulty(): Difficulty {
  try {
    const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(KEY) : null
    if (raw === 'easy' || raw === 'normal' || raw === 'hard') return raw
  } catch {
    /* 隐私模式下用默认值 */
  }
  return 'normal'
}

let current = readDifficulty()

export function getDifficulty(): Difficulty {
  return current
}

/** 玩家是否亲手选过难度（用于首次进入时给新手默认轻松） */
export function hasStoredDifficulty(): boolean {
  try {
    return typeof localStorage !== 'undefined' && localStorage.getItem(KEY) !== null
  } catch {
    return false
  }
}

/**
 * 首战接触模式：AI 只增援、只抢中立，不主动打玩家。
 * 只作为“轻松”的新手保护；标准/硬核从第一场起就是正常 AI。
 */
export function contactAiEnabled(battleIndex: number): boolean {
  return battleIndex === 0 && getDifficulty() === 'easy'
}

export function setDifficulty(difficulty: Difficulty): void {
  current = difficulty
  try {
    localStorage.setItem(KEY, difficulty)
  } catch {
    /* 隐私模式下忽略 */
  }
}

export function difficultyConfig(): DifficultyConfig {
  return DIFFICULTIES[current]
}

/** 把难度应用到关卡配置：只改 AI 行为等级与决策间隔，不改玩家或星球数值 */
export function applyDifficulty(level: LevelConfig): LevelConfig {
  const config = difficultyConfig()
  const base = level.tier ?? aiTierOf(Math.max(0, level.level - 1), 0)
  return {
    ...level,
    tier: Math.max(0, Math.min(3, base + config.tierOffset)),
    aiInterval: config.interval,
  }
}
