/** AI 候选行动评分：支援 / 攻击敌星 / 占领中立星。 */

export type AiActionKind = 'reinforce' | 'attack' | 'capture'

export interface AiActionInput {
  kind: AiActionKind
  /** 两星距离 */
  distance: number
  /** 出发星驻军 */
  sourceGarrison: number
  /** 目标星驻军 */
  targetGarrison: number
  /** 出发方保留驻军 */
  reserve: number
  /** 目标相邻的己方星数量：越多越值得拿/守 */
  ownAdjacency: number
  /** 支援目标是否正在被攻击 */
  targetThreatened: boolean
  /** 目标是否已经有己方来袭线 */
  targetHasIncoming: boolean
  /** 出发星是否已经有对外线 */
  sourceHasOutgoing: boolean
  /** 出发星 → 目标是否已有同向线 */
  duplicate: boolean
  /** 目标价值：母星 / 金矿 / 资源星 / 敌方普通星 */
  value: number
  /** 目标战场内的敌方舰船数 */
  attackPressure: number
}

export interface AiActionScore {
  score: number
  /** 1~4 级出兵量 */
  batch: number
}

export interface AiAction {
  from: number
  to: number
  kind: AiActionKind
  input: AiActionInput
}

/**
 * 评分竞价：
 * - 近的加分，远的减分；
 * - 目标与己方星群相邻越多越重要；
 * - 被攻击星球的支援紧急度最高；
 * - 已经在打的线/目标降权，避免重复无用操作；
 * - 出兵量按紧急度/兵力差给 1~4 级。
 */
export function scoreAiAction(input: AiActionInput): AiActionScore {
  const proximity = 1 / (1 + Math.max(0, input.distance) / 320)
  const adjacency = 1 + Math.min(3, Math.max(0, input.ownAdjacency)) * 0.18

  let base = 0
  let urgency = 0
  let pressure = 0

  if (input.kind === 'reinforce') {
    base = 2.4
    const deficit = Math.max(0, input.reserve - input.targetGarrison)
    pressure = deficit / Math.max(1, input.reserve)
    urgency =
      0.5 +
      pressure * 3.0 +
      (input.targetThreatened ? 0.6 + pressure * 1.5 : 0) +
      Math.min(2, Math.max(0, input.attackPressure)) * 0.1
  } else if (input.kind === 'attack') {
    base = 1.9
    urgency =
      1.0 +
      input.value +
      1 / (1 + Math.max(0, input.targetGarrison) * 0.05) -
      (input.targetHasIncoming ? 0.25 : 0)
    pressure = input.targetGarrison / Math.max(1, input.sourceGarrison)
  } else {
    base = 1.6
    urgency =
      0.9 +
      input.value +
      1 / (1 + Math.max(0, input.targetGarrison) * 0.06) -
      (input.targetHasIncoming ? 0.2 : 0)
    pressure = input.targetGarrison / Math.max(1, input.sourceGarrison)
  }

  const penalty = (input.duplicate ? 2.0 : 0) + (input.sourceHasOutgoing ? 0.2 : 0)
  const score = (base + urgency) * proximity * adjacency - penalty
  const batch = Math.max(1, Math.min(4, 1 + Math.floor(Math.max(0, pressure) * 3)))
  return { score, batch }
}
