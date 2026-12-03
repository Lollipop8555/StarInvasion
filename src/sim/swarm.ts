import { FP } from './math'
import type { Ship } from './types'

/** 每次分裂产出的子体数量（道具可提升到 3） */
export const SPLIT_BASE = 2

/**
 * 母体分裂前的准备时间（秒）
 *
 * 母体要"攒够一次分裂"才能裂变，这段时间里它还是一架普通母体：
 * 不能分裂、移动迟缓、命中体积变大——就是一坨会走路的活靶子。
 *
 * 这段准备时间是"狙击压制机海"的入口：
 * 射程够远的机型可以在母体还没裂变时把它点掉，母体一死，
 * 整串分裂链（2^代数）都断掉。
 *
 * 窗口长度是这套玩法的核心旋钮：
 * 太短 → 母体几乎立刻裂变，射程优势没有兑现的余地；
 * 太长 → 蜂群整体变成一串慢动作的靶子，机海直接消失。
 */
export const SPLIT_CHARGE = 1.1

/**
 * 准备期间的移速倍率：正在聚能分裂的母体几乎挪不动
 *
 * 这是"前摇"的第二个代价：准备中的母体既躲不开，也追不上，
 * 更容易被长射程机型提前点名。
 */
export const SPLIT_CHARGE_SPEED = 0.45

/** 准备期间额外增加的命中半径：体积膨胀，更好打 */
export const SPLIT_CHARGE_HIT_R = 3

/**
 * 裂变的"来得及"距离（像素）
 *
 * 蜂群母体的核心生存逻辑：被贴脸打死之前先裂变出一堆子体，
 * 靠数量把对手淹掉。但这条逻辑只在"近距离"成立——
 * 被远处一枪点掉的母体根本来不及裂变，整串分裂链直接消失。
 *
 * 这个阈值就是射程差的价值所在：
 * 近战/中距离机型（有效射程 30~37）的击杀落在阈值内 → 母体照样裂变；
 * 加了射程尖峰的狙击机型（有效射程 55+）的击杀落在阈值外 → 母体直接死，链断掉。
 */
export const SPLIT_MELEE_RANGE = 44

/**
 * 子体基础血量（定点，1 点 = 100 定点）
 *
 * 子体只有母体七成血：挨一记满额攻击就散架，符合"薄皮海量"的定位。
 */
export const CHILD_HP_BASE = 70

/**
 * 子体基础攻击（定点）
 *
 * 关键修正：子体单发只有 0.4 点，打不掉满血同级舰（1.0 点）。
 * 母体一分裂就靠单发秒杀整支舰队的话，分裂反而成了纯粹的屠刀，
 * 弱化后"数量压制"才是真的靠数量堆出来的。
 */
export const CHILD_ATK_BASE = 40

/** 子体继承母体血量成长的比例 */
export const CHILD_HP_INHERIT = 0.15

/** 子体继承母体攻击成长的比例 */
export const CHILD_ATK_INHERIT = 0.2

/**
 * 每多一代，子体攻击/血量的乘性衰减。
 *
 * 分裂数量是指数级的（2^代数），如果子体属性只做加性回填，
 * 总输出会随代数线性膨胀，最后变成"数量多 + 质量不降"的碾压。
 * 用乘法衰减让第三代、第四代真正变弱：第一代保持不变，
 * 裸装蜂群（只分裂一次）不受影响，只有堆分裂代数的构筑会付出代价。
 */
export const CHILD_ATK_DECAY = 0.6
export const CHILD_HP_DECAY = 0.85

/** 一个蜂群母体最终能分裂出的总单位数 */
export function splitTotal(tier: number, base = SPLIT_BASE): number {
  return Math.pow(base, Math.max(0, tier))
}

/**
 * 母体是否处于分裂前摇（察觉了敌人，但还没攒够分裂力）。
 *
 * 前摇中的母体：不能裂变、移动迟缓、命中体积大。
 */
export function isCharging(ship: Ship): boolean {
  return ship.splitLeft > 0 && ship.splitArmed && ship.splitCharge < SPLIT_CHARGE
}

/** 前摇中的母体实际速度（聚能时几乎挪不动；再乘上被减速的系数） */
export function chargeSpeed(ship: Ship): number {
  const base = isCharging(ship) ? ship.speed * SPLIT_CHARGE_SPEED : ship.speed
  return base * ship.slowFactor
}

/** 前摇中的母体实际命中半径（聚能时体积膨胀，更好打） */
export function chargeHitR(ship: Ship): number {
  return isCharging(ship) ? ship.hitR + SPLIT_CHARGE_HIT_R : ship.hitR
}

/**
 * 这艘船现在能不能裂变。
 *
 * - 没察觉到敌人（splitArmed = false）：随时都能裂变，
 *   母体照样能开进空星扩张兵力，蜂群的产能特性不受影响。
 * - 已经察觉到敌人：必须先攒够准备时间，
 *   这段窗口就是留给长射程机型的狙击机会。
 */
export function canSplit(ship: Ship): boolean {
  if (ship.splitLeft <= 0) return false
  if (!ship.splitArmed) return true
  return ship.splitCharge >= SPLIT_CHARGE
}

/**
 * 母体被击杀时能不能来得及裂变。
 *
 * 凶手靠得够近（近战/中距离机型）→ 母体仓促裂变，靠数量翻盘；
 * 凶手来自远处（射程尖峰的狙击机型）→ 母体直接死，整串分裂链断掉。
 */
export function canBloomOnDeath(ship: Ship, killerDist: number): boolean {
  if (ship.splitLeft <= 0) return false
  return killerDist <= SPLIT_MELEE_RANGE
}

/** 子体血量：基础 0.7 点，继承母体成长，并按代数乘性衰减 */
export function childHp(motherHp: number, gen = 1): number {
  const base = CHILD_HP_BASE + (motherHp - FP) * CHILD_HP_INHERIT
  const decay = Math.pow(CHILD_HP_DECAY, Math.max(0, gen - 1))
  return Math.max(1, Math.round(base * decay))
}

/** 子体攻击：基础 0.4 点，继承母体成长，并按代数乘性衰减 */
export function childAtk(motherAtk: number, gen = 1): number {
  const base = CHILD_ATK_BASE + (motherAtk - FP) * CHILD_ATK_INHERIT
  const decay = Math.pow(CHILD_ATK_DECAY, Math.max(0, gen - 1))
  return Math.max(1, Math.round(base * decay))
}

/** 回巢聚合：多少个存活子体换回一个母体 */
export function hiveUnitCost(tier: number, base = SPLIT_BASE): number {
  return splitTotal(tier, base)
}
