import { describe, expect, it } from 'vitest'
import { childAtk, childHp, hiveUnitCost, splitTotal } from '../src/sim/swarm'
import { FP } from '../src/sim/math'
import { computeWaypoint } from '../src/sim/tactics'
import type { Planet, Ship } from '../src/sim/types'
import { OWNER } from '../src/sim/types'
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
  frozenUntil: 0,
  swarmReturnBuffer: 0,
  lastAttacker: OWNER.enemy,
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
    expect(childHp(FP)).toBe(FP)
    expect(childAtk(FP)).toBe(FP)
    // 母体 2 点血（200）时子体只有 1.15 点
    expect(childHp(200)).toBe(115)
    expect(childAtk(200)).toBe(125)
  })

  it('回巢换回一个母体所需子体数 = k^阶', () => {
    expect(hiveUnitCost(1)).toBe(2)
    expect(hiveUnitCost(3)).toBe(8)
    expect(hiveUnitCost(4, 3)).toBe(81)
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
    enemy.lastAttacker = OWNER.player
    enemy.colonyMark = OWNER.player

    battle.step(1 / 60)
    expect(enemy.owner).toBe(OWNER.player)
    const colony = enemy.stacks.find((s) => s.typeId === 'colony')
    expect(colony?.count).toBe(5)
  })
})
