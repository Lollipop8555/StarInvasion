import { FP } from './math'

/** 每次分裂产出的子体数量（道具可提升到 3） */
export const SPLIT_BASE = 2

/** 一个蜂群母体最终能分裂出的总单位数 */
export function splitTotal(tier: number, base = SPLIT_BASE): number {
  return Math.pow(base, Math.max(0, tier))
}

/** 子体血量：继承母体成长的 15%，基础恒为 1 */
export function childHp(motherHp: number): number {
  return Math.max(FP, Math.round(FP + (motherHp - FP) * 0.15))
}

/** 子体攻击：继承母体成长的 25%，基础恒为 1 */
export function childAtk(motherAtk: number): number {
  return Math.max(FP, Math.round(FP + (motherAtk - FP) * 0.25))
}

/** 回巢聚合：多少个存活子体换回一个母体 */
export function hiveUnitCost(tier: number, base = SPLIT_BASE): number {
  return splitTotal(tier, base)
}
