/**
 * 机型加点账本
 *
 * 平衡的对象是「加点预算」，不是「1v1 胜负」：
 * - 每个属性相对标准舰的偏离，按对数折算成"等价强度点"，正负可抵消。
 * - 一个机型的净加点应当接近 0：特化（射程/速度/分裂）赚多少点，就必须在别处赔多少点。
 * - 加成打不平是设计结果，不是不平衡；账本只回答"这个机型是不是白嫖了预算"。
 *
 * 基础 hp / atk 所有机型都是 1，不参与计点——真正的血量/火力差异在成长率里。
 */

import type { UnitTypeId } from '../sim/types'
import { UNITS } from './units'

/** 标准舰：偏离它为正 = 占便宜，为负 = 吃亏 */
export const POINT_REF = {
  /** 移速（v2 速度带 50~95 的中位） */
  speed: 80,
  /** 射程（v2 常规机型 16~23 的中位；狙击另算） */
  range: 24,
  /** 命中半径（越大越吃亏） */
  hitR: 8,
  /** 索敌半径（v2 常规机型 68~101 的中位） */
  acquire: 100,
  /** 攻击间隔（越小越占便宜） */
  atkCd: 0.5,
  /** 产能倍率 */
  prodMul: 1,
  /** 参照成长率（每阶） */
  growth: { hp: 0.3, atk: 0.3, speed: 0.05, cd: 0.03 },
  /** 成长折算到第几阶（tier = horizon + 1） */
  horizon: 4,
} as const

/**
 * 各维度的等价强度权重。
 *
 * 含义：该维变化 1 个自然对数单位 ≈ 多少点强度预算。
 * 这是可调的设计参数，不是物理常数；关键是**所有机型共用同一套**，
 * 所以账本之间可比。数值反映"这项属性在一次交火里影响胜负的程度"。
 */
export const POINT_WEIGHT = {
  /** 射速：直接乘输出，最硬的一维 */
  atkCd: 1.0,
  /** 射程：决定能不能先手、能不能打到 */
  range: 0.6,
  /** 移速：决定能不能贴脸或脱离 */
  speed: 0.5,
  /** 命中体积：决定被不被命中 */
  hitR: 0.5,
  /** 索敌：提前锁定 */
  acquire: 0.25,
  /** 产能：兵力规模 */
  prod: 0.6,
  /** 分裂代数：每代点价值 */
  split: 0.5,
  /** 成长合计权重（在 horizon 阶折算） */
  growth: 0.65,
} as const

export type PointDim =
  | 'atkCd'
  | 'range'
  | 'speed'
  | 'hitR'
  | 'acquire'
  | 'prod'
  | 'split'
  | 'growth'
  | 'ability'

/**
 * 功能特性点数（手工估值，不是推导出来的）
 *
 * 有些机型的价值不体现在属性上，而是"占点 +5""冻结敌方产能"这类机制。
 * 数值账本看不见它们，只能在这里记一笔，否则这类机型会被误判成"欠账"。
 * 估值口径：换算成"相当于多少百分比的兵力优势"。
 */
export const ABILITY_POINTS: Partial<Record<UnitTypeId, number>> = {
  /** 殖民船：每次占领立刻 +5 驻军，按 20 架规模约等于 +25% 兵力 */
  colony: 0.3,
  /** 干扰舰：命中后冻结敌方产能 2~6 秒，约等于每轮少出 2 个兵 */
  jammer: 0.2,
  /** 歼击机：对护甲 ≥2 的目标伤害 +50%，专门拆重装前排 */
  striker: 0.1,
}

export interface Ledger {
  /** 各维度折算点数（正=占便宜） */
  points: Record<PointDim, number>
  /** 净加点：应当接近 0 */
  net: number
}

/** 成长到 horizon 阶时的相对倍率（对数点） */
function growthPoints(g: { hp: number; atk: number; speed: number; cd: number }, horizon: number): number {
  const ref = POINT_REF.growth
  const w = POINT_WEIGHT.growth
  // 血量、攻击、速度按 (1 + g×阶) 复合；攻速折成射击次数
  const hp = Math.log((1 + g.hp * horizon) / (1 + ref.hp * horizon))
  const atk = Math.log((1 + g.atk * horizon) / (1 + ref.atk * horizon))
  const speed = Math.log((1 + g.speed * horizon) / (1 + ref.speed * horizon))
  const cd = Math.log((1 - ref.cd * horizon) / (1 - g.cd * horizon))
  // 血量与攻击各占成长权重的一半，速度/攻速各占一成
  return w * (hp * 0.5 + atk * 0.5 + speed * 0.1 + cd * 0.1)
}

export function unitLedger(typeId: UnitTypeId): Ledger {
  const u = UNITS[typeId]
  const w = POINT_WEIGHT
  const points: Record<PointDim, number> = {
    atkCd: -w.atkCd * Math.log(u.atkCd / POINT_REF.atkCd),
    range: w.range * Math.log(u.range / POINT_REF.range),
    speed: w.speed * Math.log(u.speed / POINT_REF.speed),
    hitR: -w.hitR * Math.log(u.hitR / POINT_REF.hitR),
    acquire: w.acquire * Math.log(u.acquire / POINT_REF.acquire),
    prod: w.prod * Math.log(u.prodMul / POINT_REF.prodMul),
    // 蜂群基础就带 1 代分裂（tier 1 时 splitLeft = 1），其他机型为 0
    split: w.split * (typeId === 'drone' ? 1 : 0),
    growth: growthPoints(u.growth, POINT_REF.horizon),
    ability: ABILITY_POINTS[typeId] ?? 0,
  }
  let net = 0
  for (const v of Object.values(points)) net += v
  return { points, net }
}

/** 允许的净加点偏离。v2 速度带压缩后，账本按 ±0.25 暂用，M5-15 再收紧。 */
export const POINT_TOLERANCE = 0.25
