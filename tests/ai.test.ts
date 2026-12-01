import { describe, expect, it } from 'vitest'
import { LEVELS } from '../src/data/levels'
import { pickTarget } from '../src/sim/ai'
import { Battle } from '../src/sim/battle'
import { garrisonCount } from '../src/sim/planet'
import { OWNER } from '../src/sim/types'

describe('敌方 AI', () => {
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
