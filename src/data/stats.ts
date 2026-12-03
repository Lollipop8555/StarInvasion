/** 属性定义、软上限与抹零阈值 */

export type StatKey =
  | 'hp'
  | 'atk'
  | 'speed'
  | 'atkCd'
  | 'range'
  | 'prod'
  | 'crit'
  | 'armor'
  | 'shield'
  | 'splitGen'
  /** 穿甲：无视目标护甲的比例（0~1） */
  | 'pierce'
  /** 溅射：命中时对周围敌舰造成该比例的伤害（0~1） */
  | 'splash'
  /** 减速：命中后让目标移速下降的比例（0~1） */
  | 'slow'
  /** 瘫痪：命中后冻结敌方产能的秒数 */
  | 'disable'
  /** 占领：接管星球时额外获得的驻军数 */
  | 'capture'

/** 比值类属性：增量以百分比表示 */
export const RATIO_STATS: ReadonlySet<StatKey> = new Set([
  'hp',
  'atk',
  'speed',
  'atkCd',
  'range',
  'prod',
  'crit',
  'pierce',
  'splash',
  'slow',
])

/** 软上限：超过部分只按 30% 折算 */
export const SOFT_CAPS: Record<StatKey, number> = {
  hp: 3,
  atk: 2.5,
  speed: 0.8,
  atkCd: 0.6,
  range: 0.6,
  prod: 1,
  crit: 0.75,
  armor: 999,
  shield: 999,
  // 分裂代数：第 1 件接近满收益，第 2 件开始快速递减。
  // 分裂数量是指数级的，软上限必须压得足够低，否则叠 3~4 件就回到 16 架/母体。
  splitGen: 0.5,
  pierce: 0.8,
  splash: 0.8,
  slow: 0.6,
  disable: 6,
  capture: 10,
}

/** 比值属性的抹零阈值：1% */
export const RATIO_EPSILON = 0.01
/** 平坦属性（护甲/护盾/分裂代数/瘫痪/占领）的抹零阈值 */
export const FLAT_EPSILON = 0.5

export function epsilonFor(stat: StatKey): number {
  return RATIO_STATS.has(stat) ? RATIO_EPSILON : FLAT_EPSILON
}

/**
 * 抹零 + 软上限。
 * - 绝对值小于阈值的增量直接视为 0（"系数太小被抹掉"）
 * - 超过软上限的部分只按 30% 计入
 */
export function applySoftCap(value: number, stat: StatKey): number {
  if (Math.abs(value) < epsilonFor(stat)) return 0
  const cap = SOFT_CAPS[stat]
  if (value > cap) return cap + (value - cap) * 0.3
  return value
}

/** 受软上限影响后的最终倍率（负值下限 -90%，避免出现 0 或负属性） */
export function multiplier(raw: number, stat: StatKey): number {
  return Math.max(0.1, 1 + applySoftCap(raw, stat))
}
