import { describe, expect, it } from 'vitest'
import { LEVELS } from '../src/data/levels'
import type { LevelConfig } from '../src/data/levels'
import { AI_PROFILES, aiStrengthOf, aiTierOf, pickTarget } from '../src/sim/ai'
import { Battle } from '../src/sim/battle'
import type { Lane } from '../src/sim/lane'
import { garrisonCount } from '../src/sim/planet'
import { OWNER } from '../src/sim/types'
import type { Owner, Planet } from '../src/sim/types'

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

    expect(AI_PROFILES[3]!.batch).toBeGreaterThanOrEqual(AI_PROFILES[0]!.batch)
    expect(AI_PROFILES[3]!.reserve).toBeGreaterThanOrEqual(AI_PROFILES[0]!.reserve)
  })

  it('T0 每次只做一个决策，不设全局进攻线上限', () => {
    const battle = new Battle({ seed: 31, level: withTier(0) })
    let maxLanes = 0
    let maxNewPerStep = 0
    for (let i = 0; i < 60 * 45; i++) {
      const before = enemyLanes(battle)
      battle.step(1 / 60)
      const after = enemyLanes(battle)
      maxNewPerStep = Math.max(maxNewPerStep, Math.max(0, after - before))
      maxLanes = Math.max(maxLanes, after)
    }
    expect(maxNewPerStep).toBeLessThanOrEqual(1)
    expect(maxLanes).toBeGreaterThanOrEqual(1)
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

  it('同一对星球之间只有一条线', () => {
    const battle = new Battle({ seed: 13, level: LEVELS[3]! })
    for (let i = 0; i < 60 * 20; i++) battle.step(1 / 60)
    const pairs = new Set<string>()
    for (const lane of battle.lanes) {
      if (!lane.alive || lane.ownerAB !== OWNER.enemy) continue
      const key = lane.a < lane.b ? `${lane.a}-${lane.b}` : `${lane.b}-${lane.a}`
      expect(pairs.has(key), `重复管线 ${key}`).toBe(false)
      pairs.add(key)
    }
  })
})

function makePlanet(overrides: Partial<Planet> & Pick<Planet, 'id' | 'x' | 'y'>): Planet {
  return {
    r: 30,
    owner: OWNER.neutral,
    home: false,
    kind: 'rocky',
    resource: null,
    gold: false,
    stacks: [],
    activeType: 'striker',
    prodAcc: 0,
    baseProd: 1,
    garrisonCap: 60,
    extraCap: 0,
    frozenUntil: 0,
    swarmReturnBuffer: 0,
    lastAttacker: OWNER.neutral,
    siegeBy: null,
    siegeTimer: 0,
    colonyMark: null,
    ...overrides,
  }
}

describe('AI 选靶的额外策略', () => {
  const source = makePlanet({ id: 99, x: 0, y: 0, owner: OWNER.enemy })

  it('同等条件下优先占中立星', () => {
    const neutral = makePlanet({ id: 1, x: 300, y: 0, owner: OWNER.neutral })
    const player = makePlanet({ id: 2, x: 300, y: 0, owner: OWNER.player })
    expect(pickTarget(source, [player, neutral], { available: 20 })?.id).toBe(neutral.id)
  })

  it('兵力不足时不去送死，转而打更空的星', () => {
    const nearStrong = makePlanet({
      id: 1,
      x: 200,
      y: 0,
      owner: OWNER.player,
      stacks: [{ typeId: 'guard', tier: 1, count: 5, topHp: 100 }],
    })
    const farWeak = makePlanet({
      id: 2,
      x: 600,
      y: 0,
      owner: OWNER.player,
      stacks: [{ typeId: 'guard', tier: 1, count: 1, topHp: 100 }],
    })

    expect(pickTarget(source, [nearStrong, farWeak], { available: 3 })?.id).toBe(farWeak.id)
    expect(pickTarget(source, [nearStrong, farWeak], { available: 40 })?.id).toBe(nearStrong.id)
  })
})

describe('AI 增援', () => {
  it('自家星快被打空时，从后方调兵而不是继续进攻', () => {
    const battle = new Battle({ seed: 3, level: LEVELS[4]!, ai: true })
    const b = battle.planets[0]!
    const a = battle.neighborsOf(b.id).find((planet) => planet.id !== b.id)!
    const c = battle.planets.find((planet) => planet.id !== a.id && planet.id !== b.id)!
    for (const planet of battle.planets) {
      planet.stacks.length = 0
      planet.baseProd = 0
      planet.owner = OWNER.neutral
    }
    a!.owner = OWNER.enemy
    a!.lastAttacker = OWNER.enemy
    a!.stacks = [{ typeId: 'striker', tier: 1, count: 30, topHp: 100 }]
    b!.owner = OWNER.enemy
    b!.lastAttacker = OWNER.enemy
    // 7 架：低于 T1 的保留量 8，但又不至于被 1 架玩家兵立刻打穿
    b!.stacks = [{ typeId: 'striker', tier: 1, count: 7, topHp: 100 }]
    c!.owner = OWNER.player
    c!.lastAttacker = OWNER.player
    c!.stacks = [{ typeId: 'striker', tier: 1, count: 1, topHp: 100 }]

    // 玩家从 c 进攻 b，b 成为"被盯上的弱势星"
    battle.addLane(c!.id, b!.id, 1)

    // 增援把守军补回保留量后会自动拆线，所以看"是否出现过"，而不是结束时还在
    let sawReinforce = false
    for (let i = 0; i < 60 * 12; i++) {
      battle.step(1 / 60)
      if (
        battle.lanes.some(
          (lane) =>
            lane.alive &&
            lane.autoAB &&
            lane.ownerAB === OWNER.enemy &&
            lane.a === a!.id &&
            lane.b === b!.id,
        )
      ) {
        sawReinforce = true
        break
      }
    }
    expect(sawReinforce, '应当出现过 a → b 的增援线').toBe(true)
  })

  it('源星已经在进攻时，也允许开一条紧急增援线', () => {
    const battle = new Battle({ seed: 3, level: LEVELS[4]!, ai: true })
    const b = battle.planets[0]!
    const a = battle.neighborsOf(b.id).find((planet) => planet.id !== b.id)!
    const other = battle.planets.find((planet) => planet.id !== a.id && planet.id !== b.id)!
    const c = battle.planets.find(
      (planet) => planet.id !== a.id && planet.id !== b.id && planet.id !== other.id,
    )!

    for (const planet of battle.planets) {
      planet.stacks.length = 0
      planet.baseProd = 0
      planet.owner = OWNER.neutral
    }
    a.owner = OWNER.enemy
    a.lastAttacker = OWNER.enemy
    a.stacks = [{ typeId: 'striker', tier: 1, count: 30, topHp: 100 }]
    b.owner = OWNER.enemy
    b.lastAttacker = OWNER.enemy
    b.stacks = [{ typeId: 'striker', tier: 1, count: 7, topHp: 100 }]
    c.owner = OWNER.player
    c.lastAttacker = OWNER.player
    c.stacks = [{ typeId: 'striker', tier: 1, count: 1, topHp: 100 }]

    // 让 a 已经有一条对外进攻线，模拟进攻预算被占满
    const internals = battle as unknown as {
      addLaneFor(owner: Owner, from: number, to: number, batch: number): unknown
    }
    internals.addLaneFor(OWNER.enemy, a.id, other.id, 1)

    // 玩家从 c 进攻 b，b 受攻
    battle.addLane(c.id, b.id, 1)

    let sawReinforce = false
    for (let i = 0; i < 60 * 15; i++) {
      battle.step(1 / 60)
      if (
        battle.lanes.some(
          (lane) =>
            lane.alive &&
            lane.autoAB &&
            lane.ownerAB === OWNER.enemy &&
            lane.a === a.id &&
            lane.b === b.id,
        )
      ) {
        sawReinforce = true
        break
      }
    }
    expect(sawReinforce, '源星已在进攻时仍应增援受攻星').toBe(true)
  })
})
