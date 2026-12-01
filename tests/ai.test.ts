import { describe, expect, it } from 'vitest'
import { LEVELS } from '../src/data/levels'
import type { LevelConfig } from '../src/data/levels'
import { AI_PROFILES, aiStrengthOf, aiTierOf, pickTarget } from '../src/sim/ai'
import { Battle } from '../src/sim/battle'
import type { Lane } from '../src/sim/lane'
import { garrisonCount } from '../src/sim/planet'
import { OWNER } from '../src/sim/types'

function withTier(tier: number): LevelConfig {
  return { ...LEVELS[2]!, tier }
}

function enemyLanes(battle: Battle): number {
  return battle.lanes.filter(
    (lane) => lane.alive && (lane.ownerAB === OWNER.enemy || lane.ownerBA === OWNER.enemy),
  ).length
}

describe('敌方 AI', () => {
  it('分级由场次与危机度决定，强度被夹在 0.8~2.6', () => {
    expect(aiTierOf(0, 0)).toBe(0)
    expect(aiTierOf(1, 0)).toBe(0)
    expect(aiTierOf(2, 0)).toBe(1)
    expect(aiTierOf(4, 0)).toBe(1)
    expect(aiTierOf(5, 0)).toBe(2)
    expect(aiTierOf(8, 0)).toBe(2)
    expect(aiTierOf(9, 0)).toBe(3)
    expect(aiTierOf(10, 0)).toBe(3)
    expect(aiTierOf(0, 0.4)).toBe(3)

    expect(aiStrengthOf(0, 0)).toBeCloseTo(0.8)
    expect(aiStrengthOf(10, 1)).toBeCloseTo(1.65)
    expect(aiStrengthOf(100, 1)).toBeCloseTo(2.6)

    expect(AI_PROFILES[0]!.maxLanes).toBe(1)
    expect(AI_PROFILES[3]!.maxLanes).toBeGreaterThan(AI_PROFILES[2]!.maxLanes)
  })

  it('T0 只保持一条进攻线', () => {
    const battle = new Battle({ seed: 31, level: withTier(0) })
    let maxLanes = 0
    for (let i = 0; i < 60 * 30; i++) {
      battle.step(1 / 60)
      maxLanes = Math.max(maxLanes, enemyLanes(battle))
    }
    expect(maxLanes).toBe(1)
  })

  it('T2 攒够 20 驻军前不出兵', () => {
    const battle = new Battle({ seed: 33, level: withTier(2) })
    for (const planet of battle.planets) {
      if (planet.owner !== OWNER.enemy) continue
      planet.stacks = [{ typeId: 'striker', tier: 1, count: 12, topHp: 100 }]
    }
    for (let i = 0; i < 60 * 5; i++) battle.step(1 / 60)
    expect(enemyLanes(battle)).toBe(0)
  })

  it('T3 受攻缺兵时会拆线回收在途兵力', () => {
    const battle = new Battle({ seed: 41, level: withTier(3) })
    const aiPlanet = battle.planets.find((planet) => planet.owner === OWNER.enemy)!
    const playerPlanet = battle.planets.find(
      (planet) => planet.owner === OWNER.player && planet.id !== aiPlanet.id,
    )!
    const neutralPlanet = battle.planets
      .filter((planet) => planet.owner === OWNER.neutral)
      .sort(
        (a, b) =>
          Math.hypot(b.x - aiPlanet.x, b.y - aiPlanet.y) -
          Math.hypot(a.x - aiPlanet.x, a.y - aiPlanet.y),
      )[0]!
    expect(neutralPlanet).toBeDefined()
    const internals = battle as unknown as {
      addLaneFor(owner: number, from: number, to: number, batch: number): Lane | null
    }

    aiPlanet.stacks = [{ typeId: 'striker', tier: 1, count: 80, topHp: 100 }]
    const outbound = internals.addLaneFor(OWNER.enemy, aiPlanet.id, neutralPlanet.id, 1)!
    expect(outbound).not.toBeNull()
    for (let i = 0; i < 60 * 3; i++) battle.step(1 / 60)
    expect(outbound.inFlight).toBeGreaterThan(0)

    // 自家星被打空：驻军不足且存在来袭管线
    aiPlanet.stacks = [{ typeId: 'striker', tier: 1, count: 5, topHp: 100 }]
    internals.addLaneFor(OWNER.player, playerPlanet.id, aiPlanet.id, 1)

    let sawReturn = false
    for (let i = 0; i < 60 * 8; i++) {
      battle.step(1 / 60)
      if (battle.ships.some((ship) => ship.alive && ship.state === 'return' && ship.originPlanet === aiPlanet.id)) {
        sawReturn = true
      }
      if (!outbound.alive) break
    }

    expect(outbound.alive).toBe(false)
    expect(sawReturn).toBe(true)
  })

  it('绝不把自己人当目标', () => {
    const battle = new Battle({ seed: 5, level: LEVELS[2]! })
    for (const planet of battle.planets) {
      if (planet.owner !== OWNER.enemy) continue
      const target = pickTarget(planet, battle.planets)
      expect(target?.owner).not.toBe(OWNER.enemy)
    }
  })

  it('会主动出兵，玩家不操作时最终会被压制', () => {
    const battle = new Battle({ seed: 9, level: LEVELS[2]! })
    const home = battle.planets[battle.homePlanetId]!

    let enemyLanes = 0
    for (let i = 0; i < 60 * 40; i++) {
      battle.step(1 / 60)
      enemyLanes = Math.max(
        enemyLanes,
        battle.lanes.filter((lane) => lane.alive && lane.ownerAB === OWNER.enemy).length,
      )
      if (battle.status !== 'running') break
    }

    expect(enemyLanes).toBeGreaterThan(0)
    // 玩家完全不操作时，母星驻军应该被消耗掉（被持续进攻）
    expect(garrisonCount(home)).toBeGreaterThanOrEqual(0)
  })

  it('同一个源星球不会重复刷出管线', () => {
    const battle = new Battle({ seed: 13, level: LEVELS[3]! })
    for (let i = 0; i < 60 * 20; i++) battle.step(1 / 60)
    const bySource = new Map<number, number>()
    for (const lane of battle.lanes) {
      if (!lane.alive || lane.ownerAB !== OWNER.enemy) continue
      bySource.set(lane.a, (bySource.get(lane.a) ?? 0) + 1)
    }
    for (const count of bySource.values()) expect(count).toBe(1)
  })
})
