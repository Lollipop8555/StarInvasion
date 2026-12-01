import { describe, expect, it } from 'vitest'
import { LEVELS } from '../src/data/levels'
import { Battle } from '../src/sim/battle'
import { garrisonCount } from '../src/sim/planet'
import { OWNER } from '../src/sim/types'

/** 构造一场"双方都停止生产、只有初始驻军"的纯战斗 */
function duel(homeCount: number, targetCount: number, batch: number) {
  const battle = new Battle({ seed: 5, level: LEVELS[2]!, ai: false })
  const home = battle.planets[battle.homePlanetId]!
  home.baseProd = 0
  home.stacks = [{ typeId: 'striker', tier: 1, count: homeCount, topHp: 100 }]

  const enemy = battle.planets.find((planet) => planet.owner === OWNER.enemy)!
  enemy.baseProd = 0
  enemy.stacks = [{ typeId: 'striker', tier: 1, count: targetCount, topHp: 100 }]

  battle.addLane(home.id, enemy.id, batch)

  for (let i = 0; i < 60 * 60; i++) {
    battle.step(1 / 60)
    if (enemy.owner === OWNER.player || battle.status !== 'running') break
  }

  return {
    captured: enemy.owner === OWNER.player,
    time: battle.time,
    homeLeft: garrisonCount(home),
  }
}

describe('攻守平衡', () => {
  it('满蓄力齐射能快速打下同规模驻军', () => {
    const result = duel(20, 20, 5)
    expect(result.captured).toBe(true)
    expect(result.time).toBeLessThan(20)
  })

  it('细流也能磨下来，但明显慢于齐射', () => {
    const fast = duel(20, 20, 5)
    const slow = duel(20, 20, 1)
    expect(fast.captured).toBe(true)
    expect(slow.captured).toBe(true)
    expect(fast.time).toBeLessThan(slow.time)
  })

  it('兵力优势时中等档位也能拿下', () => {
    const result = duel(30, 20, 3)
    expect(result.captured).toBe(true)
    expect(result.time).toBeLessThan(30)
  })

  it('两个星球同时进攻会明显加速破防', () => {
    const battle = new Battle({ seed: 5, level: LEVELS[2]!, ai: false })
    const home = battle.planets[battle.homePlanetId]!
    home.baseProd = 0
    home.stacks = [{ typeId: 'striker', tier: 1, count: 25, topHp: 100 }]

    const second = battle.planets.find((p) => p.id !== home.id && p.owner !== OWNER.enemy)!
    second.owner = OWNER.player
    second.baseProd = 0
    second.stacks = [{ typeId: 'striker', tier: 1, count: 25, topHp: 100 }]

    const enemy = battle.planets.find((planet) => planet.owner === OWNER.enemy)!
    enemy.baseProd = 1
    enemy.stacks = [{ typeId: 'striker', tier: 1, count: 20, topHp: 100 }]

    battle.addLane(home.id, enemy.id, 5)
    battle.addLane(second.id, enemy.id, 5)

    for (let i = 0; i < 60 * 60; i++) {
      battle.step(1 / 60)
      if (enemy.owner === OWNER.player || battle.status !== 'running') break
    }

    expect(enemy.owner).toBe(OWNER.player)
    expect(battle.time).toBeLessThan(20)
  })

  it('中立星不自动防御，少量兵力即可占领', () => {
    const battle = new Battle({ seed: 3, level: LEVELS[4]!, ai: false })
    const home = battle.planets[battle.homePlanetId]!
    const neutral = battle.planets.find((planet) => planet.owner === OWNER.neutral)!
    neutral.stacks = [{ typeId: 'scout', tier: 1, count: 5, topHp: 100 }]
    battle.addLane(home.id, neutral.id, 5)

    for (let i = 0; i < 60 * 40; i++) {
      battle.step(1 / 60)
      if (neutral.owner === OWNER.player) break
    }
    expect(neutral.owner).toBe(OWNER.player)
  })
})

describe('性能', () => {
  it('高密度交战时单步耗时仍在预算内', () => {
    const battle = new Battle({ seed: 42, level: LEVELS[7]!, ai: false })
    const home = battle.planets[battle.homePlanetId]!
    home.activeType = 'drone'
    home.baseProd = 0
    home.stacks = [{ typeId: 'drone', tier: 1, count: 300, topHp: 100 }]

    for (const planet of battle.planets) {
      if (planet.id === home.id) continue
      if (planet.owner === OWNER.enemy) {
        planet.baseProd = 0
        planet.stacks = [{ typeId: 'striker', tier: 1, count: 300, topHp: 100 }]
      }
      battle.addLane(home.id, planet.id, 5)
    }

    let peak = 0
    let worst = 0
    for (let block = 0; block < 6 && battle.status === 'running'; block++) {
      const alive = battle.ships.filter((ship) => ship.alive).length
      peak = Math.max(peak, alive)
      const start = performance.now()
      for (let i = 0; i < 200; i++) battle.step(1 / 60)
      worst = Math.max(worst, (performance.now() - start) / 200)
    }

    // 确认确实压到了规模，而不是战争已经结束空转
    expect(peak).toBeGreaterThan(100)
    // 一帧 16.7ms，单步必须远低于此
    expect(worst).toBeLessThan(8)
  })
})
