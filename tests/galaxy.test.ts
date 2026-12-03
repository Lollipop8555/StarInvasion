import { describe, expect, it } from 'vitest'
import {
  applyBattleResult,
  buildBattle,
  ensureBothSides,
  galaxyLayout,
  galaxyName,
  galaxyStats,
  generateGalaxy,
  missionStatus,
  selectBattlefield,
} from '../src/game/galaxy'
import type { Galaxy, GalaxyPlanet } from '../src/game/galaxy'
import { Battle } from '../src/sim/battle'
import { OWNER } from '../src/sim/types'
import { boundsOf, fitZoomFor } from '../src/view/framing'

function syntheticTerritory(fought: number): Galaxy {
  const planets: GalaxyPlanet[] = []
  let id = 0
  const add = (x: number, owner: GalaxyPlanet['owner']): void => {
    planets.push({
      id: id++,
      x,
      y: 1000,
      r: 28,
      owner,
      kind: 'rocky',
      resource: null,
      gold: false,
      activeType: 'striker',
      fought,
      stacks: [{ typeId: 'striker', tier: 1, count: 10, topHp: 100 }],
    })
  }
  // 两片各 12 颗的链状领地，间距 300 保证同阵营连通；交界处相距 600
  for (let i = 0; i < 12; i++) add(100 + i * 300, OWNER.player)
  for (let i = 0; i < 12; i++) add(4000 + i * 300, OWNER.enemy)
  return {
    seed: 1,
    name: 'TEST',
    width: 3600,
    height: 2400,
    planets,
    sectors: [],
  }
}

function counts(galaxy: ReturnType<typeof generateGalaxy>, ids: number[]) {
  let blue = 0
  let red = 0
  for (const id of ids) {
    const owner = galaxy.planets[id]?.owner
    if (owner === OWNER.player) blue += 1
    else if (owner === OWNER.enemy) red += 1
  }
  return { blue, red }
}

describe('星系生成', () => {
  it('星系名是 1~4 个字母 + 0~5 位数字，且同种子可复现', () => {
    for (let seed = 1; seed <= 200; seed++) {
      const name = galaxyName(seed * 7919)
      expect(name).toMatch(/^[A-Z]{1,4}[0-9]{0,5}$/)
      expect(galaxyName(seed * 7919)).toBe(name)
    }
  })

  it('行星数量、属性与双方初始数量正确', () => {
    for (let seed = 1; seed <= 6; seed++) {
      const galaxy = generateGalaxy(seed * 104729)
      expect(galaxy.planets.length).toBeGreaterThanOrEqual(52)
      expect(galaxy.planets.length).toBeLessThanOrEqual(68)

      const stats = galaxyStats(galaxy)
      // 红方是盘踞星系的大帝国：领地明显大于蓝方，战役才打得长
      expect(stats.player).toBeGreaterThanOrEqual(10)
      expect(stats.enemy).toBeGreaterThanOrEqual(22)
      expect(stats.enemy).toBeGreaterThan(stats.player * 1.3)
      expect(stats.total).toBe(galaxy.planets.length)
      expect(galaxy.planets.some((planet) => planet.gold)).toBe(true)

      for (const planet of galaxy.planets) {
        expect(planet.stacks.length).toBeGreaterThan(0)
        expect(planet.r).toBeGreaterThan(20)
        expect(planet.fought).toBe(0)
      }
    }
  })

  it('行星最小间距不小于 280', () => {
    const galaxy = generateGalaxy(2026)
    for (let i = 0; i < galaxy.planets.length; i++) {
      for (let j = i + 1; j < galaxy.planets.length; j++) {
        const a = galaxy.planets[i]!
        const b = galaxy.planets[j]!
        expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThanOrEqual(279)
      }
    }
  })

  it('蓝红领地存在接壤前线，不会隔着一整片中立区', () => {
    for (let seed = 1; seed <= 12; seed++) {
      const galaxy = generateGalaxy(seed * 104729)
      let closest = Infinity
      for (const a of galaxy.planets) {
        if (a.owner !== OWNER.player) continue
        for (const b of galaxy.planets) {
          if (b.owner !== OWNER.enemy) continue
          closest = Math.min(closest, Math.hypot(a.x - b.x, a.y - b.y))
        }
      }
      expect(closest).toBeLessThan(700)
    }
  })

  it('资源星与金矿在双方之间大致均分', () => {
    for (let seed = 1; seed <= 12; seed++) {
      const galaxy = generateGalaxy(seed * 13007)
      let goldBlue = 0
      let goldRed = 0
      let resBlue = 0
      let resRed = 0
      for (const planet of galaxy.planets) {
        if (planet.owner !== OWNER.player && planet.owner !== OWNER.enemy) continue
        if (planet.gold) {
          if (planet.owner === OWNER.player) goldBlue += 1
          else goldRed += 1
        } else if (planet.resource) {
          if (planet.owner === OWNER.player) resBlue += 1
          else resRed += 1
        }
      }
      expect(Math.abs(goldBlue - goldRed)).toBeLessThanOrEqual(1)
      expect(Math.abs(resBlue - resRed)).toBeLessThanOrEqual(1)
    }
  })

  it('四个象限都分布着双方，不会挤在半边', () => {
    for (let seed = 1; seed <= 6; seed++) {
      const galaxy = generateGalaxy(seed * 7919)
      const quads = [
        { blue: 0, red: 0 },
        { blue: 0, red: 0 },
        { blue: 0, red: 0 },
        { blue: 0, red: 0 },
      ]
      for (const planet of galaxy.planets) {
        const q = (planet.x >= galaxy.width / 2 ? 1 : 0) + (planet.y >= galaxy.height / 2 ? 2 : 0)
        if (planet.owner === OWNER.player) quads[q]!.blue += 1
        else if (planet.owner === OWNER.enemy) quads[q]!.red += 1
      }
      for (const quad of quads) {
        expect(quad.blue).toBeGreaterThan(0)
        expect(quad.red).toBeGreaterThan(0)
      }
    }
  })

  it('相位图开局布局：前线够宽、红方有纵深，不会一推就穿', () => {
    for (let seed = 1; seed <= 20; seed++) {
      const galaxy = generateGalaxy(seed * 9173)
      const layout = galaxyLayout(galaxy)
      // 接壤航道分散在多个象限：多线开战，而不是单隘口一条线推到底
      expect(layout.frontierLinks).toBeGreaterThanOrEqual(4)
      expect(layout.frontierQuadrants).toBeGreaterThanOrEqual(3)
      // 离蓝方 >= 2 跳的红星是战役纵深，避免几场就把敌人打光
      expect(layout.enemyRear).toBeGreaterThanOrEqual(6)
      expect(layout.enemyDepth).toBeGreaterThanOrEqual(3)
      expect(layout.playerRear).toBeGreaterThanOrEqual(2)
    }
  })

  it('星区覆盖所有行星，每区 2~4 颗且邻接对称', () => {
    for (let seed = 1; seed <= 20; seed++) {
      const galaxy = generateGalaxy(seed * 3571)
      const seen = new Set<number>()
      for (const sector of galaxy.sectors) {
        expect(sector.planets.length).toBeGreaterThanOrEqual(2)
        expect(sector.planets.length).toBeLessThanOrEqual(4)
        for (const id of sector.planets) {
          expect(seen.has(id)).toBe(false)
          seen.add(id)
        }
        for (const neighbor of sector.neighbors) {
          expect(galaxy.sectors[neighbor]!.neighbors).toContain(sector.id)
        }
      }
      expect(seen.size).toBe(galaxy.planets.length)
    }
  })
})

describe('系统选战场', () => {
  it('开局验收：双方规模与分布达标，首个战场两边都有人', () => {
    for (let seed = 1; seed <= 40; seed += 1) {
      const value = seed * 7919
      const galaxy = generateGalaxy(value)
      // 同名同种子可复现：重试只在内部换种子，不换名字
      expect(galaxy.name).toBe(galaxyName(value))
      expect(generateGalaxy(value).planets.map((p) => p.owner)).toEqual(
        galaxy.planets.map((p) => p.owner),
      )

      const stats = galaxyStats(galaxy)
      expect(stats.player).toBeGreaterThanOrEqual(10)
      expect(stats.enemy).toBeGreaterThanOrEqual(10)

      const quadrants = (owner: number): number => {
        const seen = new Set<number>()
        for (const planet of galaxy.planets) {
          if (planet.owner !== owner) continue
          seen.add(
            (planet.x >= 4800 / 2 ? 1 : 0) + (planet.y >= 3200 / 2 ? 2 : 0),
          )
        }
        return seen.size
      }
      expect(quadrants(OWNER.player)).toBeGreaterThanOrEqual(3)
      expect(quadrants(OWNER.enemy)).toBeGreaterThanOrEqual(3)

      const first = selectBattlefield(galaxy, 0)
      expect(first).not.toBeNull()
      if (!first) continue
      const local = counts(galaxy, first.planets)
      expect(local.blue).toBeGreaterThanOrEqual(2)
      expect(local.red).toBeGreaterThanOrEqual(2)
    }
  })

  it('能选出双方都有的战场，锚点分属两方', () => {
    for (let seed = 1; seed <= 4; seed++) {
      const galaxy = generateGalaxy(seed * 6151)
      for (let battleIndex = 0; battleIndex < 5; battleIndex++) {
        const field = selectBattlefield(galaxy, battleIndex)
        expect(field).not.toBeNull()
        if (!field) continue

        expect(field.planets.length).toBeGreaterThanOrEqual(2)
        expect(new Set(field.planets).size).toBe(field.planets.length)

        const { blue, red } = counts(galaxy, field.planets)
        expect(blue).toBeGreaterThan(0)
        expect(red).toBeGreaterThan(0)
        if (field.balanced) expect(blue).toBe(red)

        const playerAnchor = galaxy.planets[field.anchors.player]!
        const enemyAnchor = galaxy.planets[field.anchors.enemy]!
        expect(playerAnchor.owner).toBe(OWNER.player)
        expect(enemyAnchor.owner).toBe(OWNER.enemy)
      }
    }
  })

  it('首战不会把整片领地拉进来（双方各不超过 5 颗）', () => {
    for (let seed = 1; seed <= 12; seed++) {
      const galaxy = generateGalaxy(seed * 7919)
      const field = selectBattlefield(galaxy, 0)
      expect(field).not.toBeNull()
      if (!field) continue

      const { blue, red } = counts(galaxy, field.planets)
      expect(blue).toBeLessThanOrEqual(5)
      expect(red).toBeLessThanOrEqual(5)
      expect(field.planets.length).toBeGreaterThanOrEqual(8)
      expect(field.planets.length).toBeLessThanOrEqual(14)
    }
  })

  it('实例化战斗后，本地 id 连续且锚点带 20 驻军', () => {
    const galaxy = generateGalaxy(777)
    const field = selectBattlefield(galaxy, 0)!
    const setup = buildBattle(galaxy, field, 0)

    expect(setup.planets.length).toBe(field.planets.length)
    setup.planets.forEach((planet, index) => {
      expect(planet.id).toBe(index)
      expect(planet.stacks.length).toBeGreaterThan(0)
    })

    const playerLocal = field.planets.indexOf(field.anchors.player)
    const playerAnchor = setup.planets[playerLocal]!
    expect(playerAnchor.home).toBe(true)
    expect(playerAnchor.owner).toBe(OWNER.player)
    expect(playerAnchor.stacks[0]!.count).toBe(20)
  })

  it('战场双方重心分居两端，锚点拉开距离', () => {
    for (let seed = 1; seed <= 6; seed++) {
      const galaxy = generateGalaxy(seed * 4159)
      const field = selectBattlefield(galaxy, 0)
      expect(field).not.toBeNull()
      if (!field) continue

      const blue = field.planets
        .map((id) => galaxy.planets[id]!)
        .filter((planet) => planet.owner === OWNER.player)
      const red = field.planets
        .map((id) => galaxy.planets[id]!)
        .filter((planet) => planet.owner === OWNER.enemy)
      expect(blue.length).toBeGreaterThan(0)
      expect(red.length).toBeGreaterThan(0)

      const avg = (list: typeof blue): { x: number; y: number } => ({
        x: list.reduce((sum, planet) => sum + planet.x, 0) / list.length,
        y: list.reduce((sum, planet) => sum + planet.y, 0) / list.length,
      })
      const a = avg(blue)
      const b = avg(red)
      const span = Math.max(
        1,
        Math.hypot(
          Math.max(...field.planets.map((id) => galaxy.planets[id]!.x)) -
            Math.min(...field.planets.map((id) => galaxy.planets[id]!.x)),
          Math.max(...field.planets.map((id) => galaxy.planets[id]!.y)) -
            Math.min(...field.planets.map((id) => galaxy.planets[id]!.y)),
        ),
      )
      expect(Math.hypot(a.x - b.x, a.y - b.y) / span).toBeGreaterThanOrEqual(0.3)

      const p = galaxy.planets[field.anchors.player]!
      const e = galaxy.planets[field.anchors.enemy]!
      expect(Math.hypot(p.x - e.x, p.y - e.y) / span).toBeGreaterThanOrEqual(0.4)
    }
  })

  it('战斗结果写回星系，参战次数累加', () => {    const galaxy = generateGalaxy(888)
    const field = selectBattlefield(galaxy, 0)!
    const setup = buildBattle(galaxy, field, 0)
    const targetLocal = field.planets.indexOf(field.anchors.enemy)
    const target = setup.planets[targetLocal]!
    target.owner = OWNER.player
    target.activeType = 'drone'
    target.stacks = []
    const beforeFought = galaxy.planets[field.anchors.enemy]!.fought

    applyBattleResult(galaxy, setup.localToGalaxy, setup.planets)

    expect(galaxy.planets[field.anchors.enemy]!.owner).toBe(OWNER.player)
    expect(galaxy.planets[field.anchors.enemy]!.activeType).toBe('drone')
    expect(galaxy.planets[field.anchors.enemy]!.stacks).toHaveLength(0)
    expect(galaxy.planets[field.anchors.enemy]!.fought).toBe(beforeFought + 1)
  })

  it('战场实例可以直接推进，且只包含星系内行星', () => {
    const galaxy = generateGalaxy(424242)
    const field = selectBattlefield(galaxy, 2)!
    const setup = buildBattle(galaxy, field, 2)
    expect(setup.planets.every((planet) => planet.x >= 0 && planet.y >= 0)).toBe(true)

    const battle = new Battle({
      seed: 7,
      level: setup.config,
      planets: setup.planets,
      battlefield: true,
    })
    for (let i = 0; i < 300; i++) battle.step(1 / 60)
    expect(['running', 'won', 'lost']).toContain(battle.status)
    expect(battle.planets.length).toBe(field.planets.length)
  })

  it('己方全灭判负、红方全灭判胜', () => {
    const galaxy = generateGalaxy(999)
    expect(missionStatus(galaxy)).toBe('running')
    for (const planet of galaxy.planets) planet.owner = OWNER.enemy
    expect(missionStatus(galaxy)).toBe('lost')
    for (const planet of galaxy.planets) planet.owner = OWNER.player
    expect(missionStatus(galaxy)).toBe('won')
  })

  it('没有己方星球即判负，红方全灭直接判胜', () => {
    const galaxy = syntheticTerritory(0)
    for (const planet of galaxy.planets) {
      if (planet.owner === OWNER.player) planet.owner = OWNER.neutral
    }
    expect(missionStatus(galaxy)).toBe('lost')

    // 红方打光了：剩下的中立星不再算对手，直接胜利
    const allMine = syntheticTerritory(0)
    for (const planet of allMine.planets) {
      if (planet.owner === OWNER.enemy) planet.owner = OWNER.neutral
    }
    expect(missionStatus(allMine)).toBe('won')
    expect(allMine.planets.some((planet) => planet.owner === OWNER.neutral)).toBe(true)
  })

  it('拆分代价过高时两块领地整块对打，不设上限', () => {
    const galaxy = syntheticTerritory(1)
    const field = selectBattlefield(galaxy, 3)
    expect(field).not.toBeNull()
    if (!field) return

    expect(field.large).toBe(true)
    expect(field.planets.length).toBe(24)
    expect(field.balanced).toBe(true)
    expect(new Set(field.planets).size).toBe(24)
  })

  it('未打过的领地按常规规模裁切，首战 4V4', () => {
    const galaxy = syntheticTerritory(0)
    const field = selectBattlefield(galaxy, 0)
    expect(field).not.toBeNull()
    if (!field) return

    expect(field.planets.length).toBe(8)
    expect(field.large).toBe(false)
    expect(field.balanced).toBe(true)
  })

  it('配对裁切会纳入夹在两片领地之间的中立星', () => {
    const galaxy = syntheticTerritory(0)
    const neutral: GalaxyPlanet = {
      id: galaxy.planets.length,
      x: 3700,
      y: 1000,
      r: 28,
      owner: OWNER.neutral,
      kind: 'gas',
      resource: null,
      gold: false,
      activeType: 'guard',
      fought: 0,
      stacks: [{ typeId: 'guard', tier: 1, count: 6, topHp: 100 }],
    }
    galaxy.planets.push(neutral)

    const field = selectBattlefield(galaxy, 0)
    expect(field).not.toBeNull()
    if (!field) return

    expect(field.planets).toContain(neutral.id)
    expect(field.planets.length).toBe(9)
    expect(field.balanced).toBe(true)
  })

  it('小领地全部纳入，大领地只取靠交界的连续片段', () => {
    const planets: GalaxyPlanet[] = []
    const add = (x: number, owner: GalaxyPlanet['owner']): number => {
      const id = planets.length
      planets.push({
        id,
        x,
        y: 1000,
        r: 28,
        owner,
        kind: 'rocky',
        resource: null,
        gold: false,
        activeType: 'striker',
        fought: 0,
        stacks: [{ typeId: 'striker', tier: 1, count: 10, topHp: 100 }],
      })
      return id
    }
    for (let i = 0; i < 10; i++) add(100 + i * 300, OWNER.player)
    const redIds: number[] = []
    for (let i = 0; i < 4; i++) redIds.push(add(3400 + i * 300, OWNER.enemy))
    const galaxy: Galaxy = { seed: 3, name: 'CUT', width: 3600, height: 2400, planets, sectors: [] }

    const field = selectBattlefield(galaxy, 6)
    expect(field).not.toBeNull()
    if (!field) return

    expect(field.planets.length).toBe(8)
    // 蓝方取靠交界的 4 颗，且彼此连续
    const blueIds = field.planets.filter((id) => planets[id]!.owner === OWNER.player)
    expect([...blueIds].sort((a, b) => a - b)).toEqual([6, 7, 8, 9])
    for (const id of redIds) expect(field.planets).toContain(id)
  })

  it('红方清空后兜底仍能选出战场（正常流程已判胜，走不到这里）', () => {
    const planets: GalaxyPlanet[] = []
    const add = (x: number, owner: GalaxyPlanet['owner']): number => {
      const id = planets.length
      planets.push({
        id,
        x,
        y: 1000,
        r: 28,
        owner,
        kind: 'rocky',
        resource: null,
        gold: false,
        activeType: 'striker',
        fought: 1,
        stacks: [{ typeId: 'striker', tier: 1, count: 10, topHp: 100 }],
      })
      return id
    }
    const blueIds = [add(100, OWNER.player), add(400, OWNER.player), add(700, OWNER.player)]
    const neutralIds = [add(1000, OWNER.neutral), add(1300, OWNER.neutral)]
    const galaxy: Galaxy = { seed: 4, name: 'CLEAN', width: 3600, height: 2400, planets, sectors: [] }

    const field = selectBattlefield(galaxy, 0)
    expect(field).not.toBeNull()
    if (!field) return

    expect(field.planets.some((id) => neutralIds.includes(id))).toBe(true)
    expect(field.planets.some((id) => blueIds.includes(id))).toBe(true)
    expect(field.anchors.enemy).toBe(-1)
    expect(blueIds).toContain(field.anchors.player)

    const setup = buildBattle(galaxy, field, 0)
    expect(setup.planets.some((planet) => planet.home && planet.owner === OWNER.player)).toBe(true)
    expect(setup.config.enemies).toBe(0)
  })

  it('战场里缺对手时，把最近的敌方领地并进来（两场战场合并）', () => {
    const galaxy = generateGalaxy(9901)
    const blue = galaxy.planets.filter((planet) => planet.owner === OWNER.player)
    const red = galaxy.planets.filter((planet) => planet.owner === OWNER.enemy)
    expect(blue.length).toBeGreaterThan(0)
    expect(red.length).toBeGreaterThan(0)

    // 人为造一张"只有己方星"的战场
    const origin = blue[0]!
    const field = {
      planets: blue
        .slice()
        .sort(
          (a, b) =>
            Math.hypot(a.x - origin.x, a.y - origin.y) - Math.hypot(b.x - origin.x, b.y - origin.y),
        )
        .slice(0, 3)
        .map((planet) => planet.id),
      anchors: { player: origin.id, enemy: red[0]!.id },
      balanced: false,
      large: false,
    }
    expect(counts(galaxy, field.planets).red).toBe(0)

    const merged = ensureBothSides(galaxy, field)
    expect(counts(galaxy, merged.planets).blue).toBeGreaterThan(0)
    expect(counts(galaxy, merged.planets).red).toBeGreaterThan(0)
    expect(merged.planets.length).toBeGreaterThan(field.planets.length)
    expect(merged.anchors.enemy).toBeGreaterThanOrEqual(0)
    expect(galaxy.planets[merged.anchors.enemy]!.owner).toBe(OWNER.enemy)
    expect(galaxy.planets[merged.anchors.player]!.owner).toBe(OWNER.player)
  })

  it('只要星系里还有敌方，任何阶段选出的战场都一定有对手', () => {
    for (let seed = 1; seed <= 24; seed++) {
      const galaxy = generateGalaxy(seed * 7919)
      for (let step = 0; step < 20; step++) {
        const all = galaxyStats(galaxy)
        if (all.player === 0 || all.enemy === 0) break

        const field = selectBattlefield(galaxy, step)
        expect(field).not.toBeNull()
        if (!field) break
        const local = counts(galaxy, field.planets)
        expect(local.blue).toBeGreaterThan(0)
        expect(local.red).toBeGreaterThan(0)

        // 模拟战果，继续演化星系（胜 / 负 / 部分易主）
        const roll = (seed * 31 + step * 17) % 10
        for (const id of field.planets) {
          const planet = galaxy.planets[id]!
          if (roll < 4) planet.owner = OWNER.player
          else if (roll < 6) planet.owner = OWNER.enemy
          else if (roll < 7) planet.owner = OWNER.neutral
        }
      }
    }
  })

  it('合并后的战场在桌面和手机视口都能一屏全览', () => {
    const viewports: Array<[number, number]> = [
      [1280, 800],
      [871, 754],
      [390, 844],
    ]
    for (let seed = 1; seed <= 16; seed++) {
      const galaxy = generateGalaxy(seed * 6151)
      const blue = galaxy.planets.filter((planet) => planet.owner === OWNER.player)
      const red = galaxy.planets.filter((planet) => planet.owner === OWNER.enemy)
      if (blue.length === 0 || red.length === 0) continue

      // 直接构造最极端的单边战场，验证合并后的取景
      const origin = blue[0]!
      const merged = ensureBothSides(galaxy, {
        planets: [origin.id],
        anchors: { player: origin.id, enemy: red[0]!.id },
        balanced: false,
        large: false,
      })
      expect(merged.planets.length).toBeGreaterThan(1)

      const points = merged.planets.map((id) => galaxy.planets[id]!)
      const box = boundsOf(points)
      for (const [vw, vh] of viewports) {
        const zoom = fitZoomFor(box, vw, vh, 180)
        // 一屏装下：视口在 minZoom 下覆盖整个世界
        expect(vw / zoom).toBeGreaterThanOrEqual(box.w)
        expect(vh / zoom).toBeGreaterThanOrEqual(box.h)
        // 不至于缩成显微镜：星系只有 4800×3200，缩放不会低于这个量级
        expect(zoom).toBeGreaterThan(0.07)
      }
    }
  })
})
