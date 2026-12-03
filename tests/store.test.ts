import { describe, expect, it } from 'vitest'
import { ITEMS_BY_ID } from '../src/data/items'
import { newRun } from '../src/store'
import { OWNER } from '../src/sim/types'

describe('起始机型', () => {
  it('玩家初始星球全部使用所选机型，且驻军类型同步', () => {
    const run = newRun(20261201, 'drone')
    const mine = run.galaxy.planets.filter((planet) => planet.owner === OWNER.player)
    expect(mine.length).toBeGreaterThan(0)
    for (const planet of mine) {
      expect(planet.activeType).toBe('drone')
      for (const stack of planet.stacks) expect(stack.typeId).toBe('drone')
    }
    expect(run.starterApplied).toBe(true)
  })

  it('新局带 100 起始积分和一件免费道具', () => {
    const run = newRun(20261201, 'drone')
    expect(run.credits).toBe(100)
    expect(run.levelStartCredits).toBe(100)
    expect(run.items).toHaveLength(1)
    const gift = run.items[0]!
    expect(gift.count).toBe(1)
    expect(ITEMS_BY_ID[gift.id]).toBeDefined()
    expect(ITEMS_BY_ID[gift.id]!.rarity).toBe('common')
  })

  it('红方从自己的开局机型起步，不占用玩家的编队与道具', () => {
    const run = newRun(20261201, 'drone')
    const enemy = run.enemy
    expect(enemy).toBeDefined()
    if (!enemy) return

    expect(enemy.credits).toBe(0)
    expect(enemy.roster.slots).toHaveLength(1)
    expect(enemy.items).toEqual([])

    const starter = enemy.roster.slots[0]!.typeId
    const theirs = run.galaxy.planets.filter((planet) => planet.owner === OWNER.enemy)
    expect(theirs.length).toBeGreaterThan(0)
    for (const planet of theirs) {
      expect(planet.activeType).toBe(starter)
      for (const stack of planet.stacks) expect(stack.typeId).toBe(starter)
    }
  })
})
