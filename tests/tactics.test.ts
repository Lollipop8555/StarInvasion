import { describe, expect, it } from 'vitest'
import {
  CHILD_ATK_BASE,
  CHILD_HP_BASE,
  SPLIT_CHARGE,
  SPLIT_CHARGE_HIT_R,
  SPLIT_CHARGE_SPEED,
  SPLIT_MELEE_RANGE,
  canBloomOnDeath,
  canSplit,
  chargeHitR,
  chargeSpeed,
  childAtk,
  childHp,
  hiveUnitCost,
  isCharging,
  splitTotal,
} from '../src/sim/swarm'
import { FP } from '../src/sim/math'
import { computeWaypoint } from '../src/sim/tactics'
import type { Planet, Ship } from '../src/sim/types'
import { OWNER } from '../src/sim/types'
import { SIEGE_TIME } from '../src/constants'
import { LEVELS } from '../src/data/levels'
import { Battle } from '../src/sim/battle'

function makeShip(overrides: Partial<Ship> = {}): Ship {
  return {
    id: 1,
    alive: true,
    owner: OWNER.player,
    typeId: 'scout',
    tier: 1,
    gen: 0,
    x: 0,
    y: 0,
    vx: 0,
    vy: 0,
    hp: 100,
    maxHp: 100,
    atk: 100,
    atkCd: 1,
    atkTimer: 0,
    armor: 0,
    shield: 0,
    crit: 0,
    hitR: 5,
    speed: 200,
    heading: 0,
    turnRate: 0,
    accel: 0,
    firingArc: 0,
    attackRange: 22,
    acquireRadius: 150,
    zoneId: -1,
    laneId: -1,
    state: 'travel',
    targetPlanet: 0,
    targetShip: -1,
    originPlanet: 1,
    departed: false,
    behaviorId: 'assault',
    waypointX: 0,
    waypointY: 0,
    splitLeft: 0,
    splitCharge: 0,
    splitArmed: false,
    pierce: 0,
    splash: 0,
    slow: 0,
    disable: 0,
    capture: 0,
    slowUntil: 0,
    slowFactor: 1,
    ...overrides,
  }
}

const PLANET: Planet = {
  id: 0,
  x: 500,
  y: 500,
  r: 30,
  owner: OWNER.enemy,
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
  lastAttacker: OWNER.enemy,
  siegeBy: null,
  siegeTimer: 0,
  colonyMark: null,
}

describe('蜂群分裂数学', () => {
  it('总兵力 = k^阶', () => {
    expect(splitTotal(1)).toBe(2)
    expect(splitTotal(2)).toBe(4)
    expect(splitTotal(4)).toBe(16)
    expect(splitTotal(4, 3)).toBe(81)
  })

  it('子体继承母体成长但衰减极大', () => {
    // 满血母体分裂：子体只有七成血、四成攻击，挨一记满额攻击就散架
    expect(childHp(FP)).toBe(CHILD_HP_BASE)
    expect(childAtk(FP)).toBe(CHILD_ATK_BASE)
    // 母体 2 点血（200）时子体只有 0.85 点
    expect(childHp(200)).toBe(85)
    expect(childAtk(200)).toBe(60)
  })

  it('深代子体按代数乘性劣化，第一代不受影响', () => {
    expect(childAtk(FP, 1)).toBe(CHILD_ATK_BASE)
    expect(childAtk(FP, 2)).toBe(24)
    expect(childAtk(FP, 3)).toBe(14)
    expect(childAtk(FP, 4)).toBe(9)
    expect(childHp(FP, 2)).toBe(60)
    expect(childHp(FP, 4)).toBe(43)
    // 高攻母体同样按代衰减，避免高代子体保持高质量
    expect(childAtk(200, 2)).toBe(36)
  })

  it('回巢换回一个母体所需子体数 = k^阶', () => {
    expect(hiveUnitCost(1)).toBe(2)
    expect(hiveUnitCost(3)).toBe(8)
    expect(hiveUnitCost(4, 3)).toBe(81)
  })
})

describe('分裂前摇与狙击窗口', () => {
  const mother = (overrides: Partial<Ship> = {}): Ship =>
    makeShip({ typeId: 'drone', splitLeft: 2, splitArmed: false, splitCharge: 0, ...overrides })

  it('没察觉敌人时可以随时裂变：开进空星扩张产能不受影响', () => {
    expect(canSplit(mother())).toBe(true)
  })

  it('察觉敌人后必须先攒够准备时间才能裂变', () => {
    const ship = mother({ splitArmed: true })
    expect(canSplit(ship)).toBe(false)
    ship.splitCharge = SPLIT_CHARGE - 0.01
    expect(canSplit(ship)).toBe(false)
    ship.splitCharge = SPLIT_CHARGE
    expect(canSplit(ship)).toBe(true)
  })

  it('前摇期移速下降、命中体积变大（更容易被点掉）', () => {
    const ship = mother({ splitArmed: true, speed: 100, hitR: 8 })
    expect(isCharging(ship)).toBe(true)
    expect(chargeSpeed(ship)).toBeCloseTo(100 * SPLIT_CHARGE_SPEED, 6)
    expect(chargeHitR(ship)).toBe(8 + SPLIT_CHARGE_HIT_R)

    // 攒够之后恢复正常，不再白白挨打
    ship.splitCharge = SPLIT_CHARGE
    expect(isCharging(ship)).toBe(false)
    expect(chargeSpeed(ship)).toBe(100)
    expect(chargeHitR(ship)).toBe(8)
  })

  it('近身击杀母体仍会仓促裂变，远程击杀直接把链砍断', () => {
    const ship = mother()
    expect(canBloomOnDeath(ship, SPLIT_MELEE_RANGE - 1)).toBe(true)
    expect(canBloomOnDeath(ship, SPLIT_MELEE_RANGE + 1)).toBe(false)
    // 已经没有分裂代数了，怎么死都不会再爆出子体
    expect(canBloomOnDeath(mother({ splitLeft: 0 }), 10)).toBe(false)
  })
})

describe('行为原型航点', () => {
  it('护卫主动压向敌群重心', () => {
    const ship = makeShip({ behaviorId: 'screen', x: 100, y: 100 })
    const wp = computeWaypoint(ship, PLANET, { x: 700, y: 300, count: 5 }, () => 0.5)
    expect(wp.x).toBe(700)
    expect(wp.y).toBe(300)
  })

  it('闪击先绕到敌群背面', () => {
    // 敌群在星球右侧、飞船在星球左侧
    const ship = makeShip({ behaviorId: 'flank', x: 100, y: 500 })
    const wp = computeWaypoint(ship, PLANET, { x: 800, y: 500, count: 5 }, () => 0.5)
    // 背侧点应该比敌群更远离星球
    expect(wp.x).toBeGreaterThan(800)
  })

  it('闪击到达背侧后转向星球', () => {
    const ship = makeShip({ behaviorId: 'flank', x: 890, y: 500 })
    const wp = computeWaypoint(ship, PLANET, { x: 800, y: 500, count: 5 }, () => 0.5)
    expect(wp.x).toBe(PLANET.x)
    expect(wp.y).toBe(PLANET.y)
  })

  it('殖民船从背敌一侧接近', () => {
    const ship = makeShip({ behaviorId: 'support' })
    const wp = computeWaypoint(ship, PLANET, { x: 900, y: 500, count: 3 }, () => 0.5)
    expect(wp.x).toBeLessThan(PLANET.x)
  })

  it('没有敌人时所有行为都朝星球', () => {
    const ship = makeShip({ behaviorId: 'assault' })
    const wp = computeWaypoint(ship, PLANET, null, () => 0.5)
    expect(wp.x).toBe(PLANET.x)
    expect(wp.y).toBe(PLANET.y)
  })
})

describe('战场里的蜂群', () => {
  it('无人机进入战场后会分裂出子体', () => {
    const battle = new Battle({ seed: 21, level: LEVELS[0]! })
    const home = battle.planets[battle.homePlanetId]!
    home.activeType = 'drone'
    home.stacks = [{ typeId: 'drone', tier: 1, count: 30, topHp: 100 }]
    const target = battle.planets.find((planet) => planet.id !== home.id)!
    battle.addLane(home.id, target.id, 1)

    let maxChildren = 0
    for (let i = 0; i < 60 * 25; i++) {
      battle.step(1 / 60)
      const children = battle.ships.filter((s) => s.alive && s.gen > 0).length
      maxChildren = Math.max(maxChildren, children)
    }
    expect(maxChildren).toBeGreaterThan(0)
  })
})

describe('殖民船占领加成', () => {
  it('殖民船打过的星球被占领时额外 +5', () => {
    const battle = new Battle({ seed: 5, level: LEVELS[0]! })
    const enemy = battle.planets.find((p) => p.owner === OWNER.enemy)!
    enemy.stacks.length = 0
    enemy.baseProd = 0
    enemy.lastAttacker = OWNER.player
    enemy.colonyMark = OWNER.player
    // 围困计时走满才算占领
    battle.zones[enemy.id]!.occupancy[OWNER.player] = 1
    for (let i = 0; i < 60 * (SIEGE_TIME + 1); i++) battle.step(1 / 60)
    expect(enemy.owner).toBe(OWNER.player)
    const colony = enemy.stacks.find((s) => s.typeId === 'colony')
    expect(colony?.count).toBe(5)
  })
})
