import { describe, expect, it } from 'vitest'
import { LEVELS } from '../src/data/levels'
import { ITEMS_BY_ID } from '../src/data/items'
import { galaxyStats, generateGalaxy } from '../src/game/galaxy'
import { Battle } from '../src/sim/battle'
import { enemyIncome } from '../src/sim/economy'
import { garrisonCount } from '../src/sim/planet'
import { emptyMods } from '../src/sim/resolve'
import { OWNER } from '../src/sim/types'
import {
  applyEnemyTypes,
  createEnemyState,
  enemyArchetype,
  enemyStarterFor,
  enemyTiers,
  ingestBattleReport,
  runEnemyTurn,
} from '../src/run/enemy'
import { createRoster, MAX_SLOTS, MAX_TIER } from '../src/run/roster'

function readyGalaxy(seed: number) {
  const galaxy = generateGalaxy(seed)
  const enemy = createEnemyState(enemyStarterFor(seed))
  applyEnemyTypes(galaxy, enemy.roster)
  return { galaxy, enemy }
}

describe('红方军工体系', () => {
  it('流派由第一张卡决定，之后保持自己的打法', () => {
    expect(enemyArchetype(createRoster('guard'))).toBe('armor')
    expect(enemyArchetype(createRoster('drone'))).toBe('swarm')
    expect(enemyArchetype(createRoster('striker'))).toBe('firepower')
    expect(enemyArchetype(createRoster('scout'))).toBe('speed')
    expect(enemyArchetype(createRoster('jammer'))).toBe('control')
  })

  it('预算按控制星球与战役进度结算，丢星会减少收入', () => {
    expect(enemyIncome(30, 5)).toBeGreaterThan(enemyIncome(10, 5))
    expect(enemyIncome(30, 5)).toBeGreaterThan(enemyIncome(30, 1))
    expect(enemyIncome(0, 0)).toBeGreaterThan(0)
  })

  it('红方回合只花自己的积分，买完不会透支', () => {
    const { galaxy, enemy } = readyGalaxy(9091)
    for (let battle = 1; battle <= 6; battle += 1) {
      const before = enemy.credits
      const income = enemyIncome(galaxyStats(galaxy).enemy, battle)
      runEnemyTurn(enemy, galaxy, 9091, battle)
      expect(enemy.credits).toBeGreaterThanOrEqual(0)
      expect(enemy.credits).toBeLessThanOrEqual(before + income)
      expect(enemy.roster.slots.length).toBeLessThanOrEqual(MAX_SLOTS)
      for (const slot of enemy.roster.slots) {
        expect(slot.tier).toBeGreaterThanOrEqual(1)
        expect(slot.tier).toBeLessThanOrEqual(MAX_TIER)
      }
      for (const item of enemy.items) {
        expect(ITEMS_BY_ID[item.id]).toBeDefined()
        expect(item.count).toBeGreaterThan(0)
      }
    }
    // 打了几场之后会有成长：要么升阶，要么攒到道具
    expect(
      enemy.roster.slots.some((slot) => slot.tier > 1) || enemy.items.length > 0,
    ).toBe(true)
  })

  it('红方在前几场就会把预算花到道具上', () => {
    const { galaxy, enemy } = readyGalaxy(123456)
    for (let battle = 1; battle <= 4; battle += 1) {
      runEnemyTurn(enemy, galaxy, 123456, battle)
    }
    expect(enemy.items.length).toBeGreaterThan(0)
  })

  it('红方只用自己商店买到的机型，不会凭空出现别家兵种', () => {
    const { galaxy, enemy } = readyGalaxy(7127)
    for (let battle = 1; battle <= 5; battle += 1) {
      runEnemyTurn(enemy, galaxy, 7127, battle)
      const owned = new Set(enemy.roster.slots.map((slot) => slot.typeId))
      for (const planet of galaxy.planets) {
        if (planet.owner !== OWNER.enemy) continue
        expect(owned.has(planet.activeType)).toBe(true)
      }
    }
  })

  it('同一局种子与场次可复现，红方不会偷看玩家的随机数', () => {
    const a = readyGalaxy(3355)
    const b = readyGalaxy(3355)
    for (let battle = 1; battle <= 4; battle += 1) {
      runEnemyTurn(a.enemy, a.galaxy, 3355, battle)
      runEnemyTurn(b.enemy, b.galaxy, 3355, battle)
    }
    expect(a.enemy.credits).toBe(b.enemy.credits)
    expect(a.enemy.roster.slots).toEqual(b.enemy.roster.slots)
    expect(a.enemy.items).toEqual(b.enemy.items)
    expect(a.galaxy.planets.map((planet) => planet.activeType)).toEqual(
      b.galaxy.planets.map((planet) => planet.activeType),
    )
  })

  it('跨场评估只读战场遥测，按场累积；新星图从空表开始', () => {
    const enemy = createEnemyState('guard')
    const telemetry = {
      player: {
        spawns: { drone: 40, guard: 10 },
        damage: { drone: 500 },
        shieldAbsorbed: 20,
        armoredSpawns: 5,
        longRangeSpawns: 2,
        disables: 0,
        peakActive: 180,
      },
      enemy: {
        spawns: {},
        damage: {},
        shieldAbsorbed: 0,
        armoredSpawns: 0,
        longRangeSpawns: 0,
        disables: 0,
        peakActive: 0,
      },
    }
    ingestBattleReport(enemy, telemetry, true)
    const first = enemy.intel.threat.swarm ?? 0
    expect(first).toBeGreaterThan(0)
    expect(enemy.intel.lastOutcome).toBe('lost')

    ingestBattleReport(enemy, telemetry, true)
    expect(enemy.intel.threat.swarm ?? 0).toBeGreaterThan(first)
    expect(enemy.intel.threat.swarm ?? 0).toBeLessThanOrEqual(0.8)

    // 换星图 = 新建 EnemyState，评估记录清空
    expect(createEnemyState('guard').intel.threat).toEqual({})
  })

  it('阶数汇总按机型取最高阶', () => {
    const roster = {
      slots: [
        { typeId: 'striker' as const, tier: 1, invested: 0 },
        { typeId: 'striker' as const, tier: 3, invested: 0 },
        { typeId: 'guard' as const, tier: 2, invested: 0 },
      ],
    }
    expect(enemyTiers(roster)).toEqual({ striker: 3, guard: 2 })
  })

  it('红方生产使用自己编队的阶数，驻军上限也吃自己的道具', () => {
    const battle = new Battle({ seed: 7, level: LEVELS[0]!, ai: false })
    const enemy = battle.planets.find((planet) => planet.owner === OWNER.enemy)!
    enemy.activeType = 'striker'
    enemy.stacks = []
    enemy.garrisonCap = 60
    const mods = emptyMods()
    mods.garrisonCap = 10
    battle.setEnemyLoadout(mods, { striker: 3 })

    expect(battle.garrisonCapOf(enemy)).toBe(70)
    for (let i = 0; i < 180; i += 1) battle.step(1 / 60)
    expect(garrisonCount(enemy)).toBeGreaterThan(0)
    const stack = enemy.stacks.find((unit) => unit.typeId === 'striker')
    expect(stack?.tier).toBe(3)
  })

  it('首战接触期：AI 不主动进攻玩家星球', () => {
    const level = { ...LEVELS[0]!, level: 1, tier: 0, contact: true, aiInterval: 2 }
    const battle = new Battle({ seed: 31, level, ai: true })
    const before = battle.planets.filter((planet) => planet.owner === OWNER.player).length
    for (let i = 0; i < 60 * 60; i += 1) battle.step(1 / 60)
    const after = battle.planets.filter((planet) => planet.owner === OWNER.player).length
    expect(after).toBe(before)
  })
})
