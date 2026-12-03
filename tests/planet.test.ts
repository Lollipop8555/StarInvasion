import { describe, expect, it } from 'vitest'
import { Rng } from '../src/sim/rng'
import { addUnit, damagePlanet, garrisonCount, takeUnits, unitHp } from '../src/sim/planet'
import type { Planet } from '../src/sim/types'
import { OWNER } from '../src/sim/types'

function makePlanet(overrides: Partial<Planet> = {}): Planet {
  return {
    id: 0,
    x: 0,
    y: 0,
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
    ...overrides,
    colonyMark: overrides.colonyMark ?? null,
  }
}

describe('驻军栈', () => {
  it('同机型同阶合并到同一栈', () => {
    const planet = makePlanet()
    addUnit(planet, 'striker', 1, 3)
    addUnit(planet, 'striker', 1, 2)
    addUnit(planet, 'guard', 1, 1)

    expect(planet.stacks).toHaveLength(2)
    expect(planet.stacks[0]!.count).toBe(5)
    expect(garrisonCount(planet)).toBe(6)
  })

  it('不同阶分开成栈', () => {
    const planet = makePlanet()
    addUnit(planet, 'striker', 1, 1)
    addUnit(planet, 'striker', 2, 1)
    expect(planet.stacks).toHaveLength(2)
  })

  it('抽兵按驻军构成加权且总数守恒', () => {
    const planet = makePlanet()
    addUnit(planet, 'striker', 1, 10)
    addUnit(planet, 'guard', 1, 10)
    const rng = new Rng(7)

    const before = garrisonCount(planet)
    const taken = takeUnits(planet, 8, rng)
    expect(taken).toHaveLength(8)
    expect(garrisonCount(planet)).toBe(before - 8)
    expect(taken.every((unit) => unit.typeId === 'striker' || unit.typeId === 'guard')).toBe(true)
    expect(taken.every((unit) => unit.tier === 1)).toBe(true)
  })

  it('空驻军抽不到兵', () => {
    const planet = makePlanet()
    const taken = takeUnits(planet, 5, new Rng(1))
    expect(taken).toHaveLength(0)
  })
})

describe('星球伤害', () => {
  it('按栈顶扣血，击穿后减少数量', () => {
    const planet = makePlanet()
    addUnit(planet, 'striker', 1, 2)
    const perUnit = unitHp('striker', 1)

    const killed = damagePlanet(planet, perUnit)
    expect(killed).toBe(1)
    expect(garrisonCount(planet)).toBe(1)

    damagePlanet(planet, perUnit)
    expect(garrisonCount(planet)).toBe(0)
    expect(planet.stacks).toHaveLength(0)
  })

  it('一次伤害可以打穿多个单位', () => {
    const planet = makePlanet()
    addUnit(planet, 'striker', 1, 5)
    const perUnit = unitHp('striker', 1)
    const killed = damagePlanet(planet, perUnit * 3)
    expect(killed).toBe(3)
    expect(garrisonCount(planet)).toBe(2)
  })
})
