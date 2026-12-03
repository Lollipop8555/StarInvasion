import { describe, expect, it } from 'vitest'
import { LEVELS } from '../src/data/levels'
import { WORLD_HEIGHT, WORLD_WIDTH } from '../src/constants'
import { generateStarMap } from '../src/sim/starmap'
import { OWNER } from '../src/sim/types'

function minPairDistance(points: Array<{ x: number; y: number }>): number {
  let min = Number.POSITIVE_INFINITY
  for (let i = 0; i < points.length; i++) {
    for (let j = i + 1; j < points.length; j++) {
      const a = points[i]!
      const b = points[j]!
      min = Math.min(min, Math.hypot(a.x - b.x, a.y - b.y))
    }
  }
  return min
}

describe('generateStarMap', () => {
  it('每个关卡的星球数量与阵营分布正确', () => {
    for (const cfg of LEVELS) {
      for (let seed = 1; seed <= 12; seed++) {
        const planets = generateStarMap(seed * 7919, cfg)
        expect(planets).toHaveLength(cfg.planets)
        expect(planets.filter((p) => p.owner === OWNER.player)).toHaveLength(cfg.enemies)
        expect(planets.filter((p) => p.owner === OWNER.enemy)).toHaveLength(cfg.enemies)
        expect(planets.filter((p) => p.gold)).toHaveLength(cfg.gold)
      }
    }
  })

  it('两方母星固定落在相距最远的一对星球上', () => {
    for (const cfg of LEVELS) {
      for (let seed = 1; seed <= 12; seed++) {
        const planets = generateStarMap(seed * 6151, cfg)
        const homeA = planets.find((p) => p.owner === OWNER.player && p.home)!
        const homeB = planets.find((p) => p.owner === OWNER.enemy && p.home)!
        expect(homeA).toBeDefined()
        expect(homeB).toBeDefined()

        const d2 = (a: { x: number; y: number }, b: { x: number; y: number }): number =>
          (a.x - b.x) ** 2 + (a.y - b.y) ** 2

        let farthest = -1
        for (let i = 0; i < planets.length; i++) {
          for (let j = i + 1; j < planets.length; j++) {
            farthest = Math.max(farthest, d2(planets[i]!, planets[j]!))
          }
        }
        expect(d2(homeA, homeB)).toBe(farthest)
      }
    }
  })

  it('非母星会生成带特性的资源星，母星是普通星', () => {
    for (const cfg of LEVELS) {
      const planets = generateStarMap(777, cfg)
      for (const planet of planets) {
        if (planet.home) expect(planet.resource).toBeNull()
        if (planet.gold) expect(planet.resource).toBe('gold')
      }
      expect(planets.some((planet) => planet.resource && planet.resource !== 'gold')).toBe(true)
    }
  })

  it('星球间距不小于 280px，保证战场圆不重叠', () => {
    for (const cfg of LEVELS) {
      for (let seed = 1; seed <= 12; seed++) {
        const planets = generateStarMap(seed * 104729, cfg)
        expect(minPairDistance(planets)).toBeGreaterThanOrEqual(280)
      }
    }
  })

  it('所有星球都在世界范围内', () => {
    const planets = generateStarMap(2026, LEVELS[7]!)
    for (const planet of planets) {
      expect(planet.x).toBeGreaterThan(60)
      expect(planet.x).toBeLessThan(WORLD_WIDTH - 60)
      expect(planet.y).toBeGreaterThan(60)
      expect(planet.y).toBeLessThan(WORLD_HEIGHT - 60)
    }
  })

  it('同一颗种子可完全复现', () => {
    const a = generateStarMap(99, LEVELS[3]!)
    const b = generateStarMap(99, LEVELS[3]!)
    expect(a.map((p) => [p.x, p.y, p.owner])).toEqual(b.map((p) => [p.x, p.y, p.owner]))
  })

  it('母星开局有驻军', () => {
    const planets = generateStarMap(7, LEVELS[0]!)
    const home = planets.find((p) => p.owner === OWNER.player)
    expect(home).toBeDefined()
    expect(home!.stacks.length).toBeGreaterThan(0)
    expect(home!.stacks[0]!.count).toBe(20)
  })

  it('资源星额外屯军上限在 10~20，普通星为 0', () => {
    for (const cfg of LEVELS) {
      const planets = generateStarMap(12345, cfg)
      for (const planet of planets) {
        const isResource = planet.gold || planet.resource !== null
        if (isResource) {
          expect(planet.extraCap).toBeGreaterThanOrEqual(10)
          expect(planet.extraCap).toBeLessThanOrEqual(20)
        } else {
          expect(planet.extraCap).toBe(0)
        }
        expect(planet.garrisonCap).toBe(60 + planet.extraCap)
      }
    }
  })
})
