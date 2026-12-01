import { describe, expect, it } from 'vitest'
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
})
