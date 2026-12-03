import { describe, expect, it } from 'vitest'
import { scoreAiAction } from '../src/sim/aiPlan'
import type { AiActionInput } from '../src/sim/aiPlan'

function input(overrides: Partial<AiActionInput> = {}): AiActionInput {
  return {
    kind: 'attack',
    distance: 300,
    sourceGarrison: 30,
    targetGarrison: 10,
    reserve: 8,
    ownAdjacency: 1,
    targetThreatened: false,
    targetHasIncoming: false,
    sourceHasOutgoing: false,
    duplicate: false,
    value: 0,
    attackPressure: 0,
    ...overrides,
  }
}

describe('AI 行动评分', () => {
  it('同类型行动，近的分数高于远的', () => {
    const near = scoreAiAction(input({ distance: 200 }))
    const far = scoreAiAction(input({ distance: 700 }))
    expect(near.score).toBeGreaterThan(far.score)
  })

  it('被攻击星球的支援优先于普通占领', () => {
    const reinforce = scoreAiAction(
      input({
        kind: 'reinforce',
        targetGarrison: 5,
        targetThreatened: true,
        attackPressure: 6,
      }),
    )
    const capture = scoreAiAction(input({ kind: 'capture', targetGarrison: 10 }))
    expect(reinforce.score).toBeGreaterThan(capture.score)
  })

  it('与己方星群相邻更多的目标加分', () => {
    const hub = scoreAiAction(input({ ownAdjacency: 3 }))
    const lonely = scoreAiAction(input({ ownAdjacency: 0 }))
    expect(hub.score).toBeGreaterThan(lonely.score)
  })

  it('已有同向线 / 源星已有对外线会降权', () => {
    const fresh = scoreAiAction(input())
    const duplicate = scoreAiAction(input({ duplicate: true }))
    const busy = scoreAiAction(input({ sourceHasOutgoing: true }))
    expect(duplicate.score).toBeLessThan(fresh.score)
    expect(busy.score).toBeLessThan(fresh.score)
  })

  it('出兵量限制在 1~4 级，紧急支援给更高批次', () => {
    const calm = scoreAiAction(input({ kind: 'capture', targetGarrison: 2 }))
    const urgent = scoreAiAction(input({ kind: 'reinforce', targetGarrison: 0, reserve: 8 }))
    expect(calm.batch).toBeGreaterThanOrEqual(1)
    expect(calm.batch).toBeLessThanOrEqual(4)
    expect(urgent.batch).toBeGreaterThanOrEqual(1)
    expect(urgent.batch).toBeLessThanOrEqual(4)
    expect(urgent.batch).toBeGreaterThanOrEqual(calm.batch)
  })
})
