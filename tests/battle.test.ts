import { describe, expect, it } from 'vitest'
import { SIEGE_TIME } from '../src/constants'
import { LEVELS } from '../src/data/levels'
import { Battle } from '../src/sim/battle'
import { garrisonCount, unitHp } from '../src/sim/planet'
import { accumulate } from '../src/sim/resolve'
import { generateStarMap } from '../src/sim/starmap'
import { OWNER } from '../src/sim/types'

function makeBattle(seed = 1, level = 1): Battle {
  return new Battle({ seed, level: LEVELS[level - 1]! })
}

/** 战场计数不变量：占用数 == 场内该阵营飞船数，且回巢子体已离场 */
function assertCountsConsistent(battle: Battle): void {
  for (const zone of battle.zones) {
    for (const owner of [0, 1] as const) {
      let count = 0
      for (const id of zone.ships) {
        const ship = battle.ships[id]
        if (ship && ship.alive && ship.owner === owner) count += 1
      }
      expect(zone.occupancy[owner]).toBe(count)
    }
  }

  for (const ship of battle.ships) {
    if (!ship.alive) continue
    // 回巢途中不该再挂在某个战场名下
    if (ship.state === 'return') expect(ship.zoneId).toBe(-1)
  }
}

describe('Battle 生命周期', () => {
  it('初始状态正确：只有玩家和敌方产出', () => {
    const battle = makeBattle()
    expect(battle.status).toBe('running')
    const home = battle.planets[battle.homePlanetId]!
    expect(home.owner).toBe(OWNER.player)
  })

  it('不操作时星球按产能增加驻军', () => {
    const battle = makeBattle()
    const home = battle.planets[battle.homePlanetId]!
    const before = garrisonCount(home)
    for (let i = 0; i < 120; i++) battle.step(1 / 60)
    expect(garrisonCount(home)).toBeGreaterThan(before)
  })

  it('出港飞船带朝向与惯性参数', () => {
    const battle = new Battle({ seed: 3, level: LEVELS[2]!, ai: false })
    const home = battle.planets[battle.homePlanetId]!
    const enemy = battle.planets.find((planet) => planet.owner === OWNER.enemy)!
    battle.addLane(home.id, enemy.id, 1)
    for (let i = 0; i < 30; i++) battle.step(1 / 60)

    const ship = battle.ships.find((item) => item.alive && item.owner === OWNER.player)
    expect(ship).toBeDefined()
    expect(ship!.turnRate).toBeGreaterThan(0)
    expect(ship!.accel).toBeGreaterThan(0)
    expect(ship!.firingArc).toBeGreaterThan(0)
    expect(Number.isFinite(ship!.heading)).toBe(true)
  })

  it('驻军达到上限后停止生产', () => {
    const battle = new Battle({ seed: 5, level: LEVELS[0]!, ai: false })
    const home = battle.planets[battle.homePlanetId]!
    home.stacks = [
      { typeId: 'striker', tier: 1, count: home.garrisonCap, topHp: unitHp('striker', 1) },
    ]
    const before = garrisonCount(home)
    for (let i = 0; i < 300; i++) battle.step(1 / 60)
    expect(garrisonCount(home)).toBe(before)
    expect(garrisonCount(home)).toBeLessThanOrEqual(home.garrisonCap)
  })

  it('开局清点会裁掉超过上限的驻军，并按含道具的上限裁剪', () => {
    const battle = new Battle({ seed: 5, level: LEVELS[0]!, ai: false })
    battle.setLoadout(accumulate([{ id: 'garrison-depot', count: 2 }]))
    const home = battle.planets[battle.homePlanetId]!
    home.stacks = [
      { typeId: 'striker', tier: 1, count: 80, topHp: unitHp('striker', 1) },
      { typeId: 'guard', tier: 1, count: 90, topHp: unitHp('guard', 1) },
    ]
    const cap = battle.garrisonCapOf(home)
    expect(garrisonCount(home)).toBeGreaterThan(cap)

    battle.clampStartingGarrisons()

    expect(garrisonCount(home)).toBe(cap)
    // 裁剪后正好在上限，后续不再继续生产
    for (let i = 0; i < 300; i++) battle.step(1 / 60)
    expect(garrisonCount(home)).toBe(cap)
  })

  it('开局清点对敌方和中性星同样生效', () => {
    const battle = new Battle({ seed: 5, level: LEVELS[0]!, ai: false })
    for (const planet of battle.planets) {
      planet.stacks = [
        { typeId: planet.activeType, tier: 1, count: 200, topHp: unitHp(planet.activeType, 1) },
      ]
    }

    battle.clampStartingGarrisons()

    for (const planet of battle.planets) {
      expect(garrisonCount(planet)).toBe(battle.garrisonCapOf(planet))
    }
  })

  it('按星球指定的卡阶生产，而不是编队最高阶', () => {
    const battle = new Battle({ seed: 5, level: LEVELS[0]!, ai: false })
    const home = battle.planets[battle.homePlanetId]!
    home.stacks = []
    home.activeType = 'striker'
    home.activeTier = 1
    home.manual = true
    battle.setLoadout(accumulate([]), { striker: 3 })

    for (let i = 0; i < 120; i++) battle.step(1 / 60)

    const stack = home.stacks.find((item) => item.typeId === 'striker')
    expect(stack).toBeDefined()
    expect(stack!.tier).toBe(1)
  })

  it('手动切换生产时写入卡阶并标记为手动', () => {
    const battle = new Battle({ seed: 5, level: LEVELS[0]!, ai: false })
    const home = battle.planets[battle.homePlanetId]!

    battle.setActiveType(home.id, 'guard', 2)

    expect(home.activeType).toBe('guard')
    expect(home.activeTier).toBe(2)
    expect(home.manual).toBe(true)
  })

  it('殖民仓储道具提高己方驻军上限', () => {
    const battle = new Battle({ seed: 5, level: LEVELS[0]!, ai: false })
    const home = battle.planets[battle.homePlanetId]!
    const before = battle.garrisonCapOf(home)
    battle.setLoadout(accumulate([{ id: 'garrison-depot', count: 2 }]))
    expect(battle.garrisonCapOf(home)).toBe(before + 20)

    const enemy = battle.planets.find((planet) => planet.owner === OWNER.enemy)!
    expect(battle.garrisonCapOf(enemy)).toBe(enemy.garrisonCap)
  })

  it('飞船池可以动态扩容，不丢兵', () => {
    const battle = new Battle({ seed: 3, level: LEVELS[0]!, ai: false })
    battle.ships.length = 0
    const home = battle.planets[battle.homePlanetId]!
    const target = battle.planets.find((planet) => planet.owner !== home.owner)!
    battle.addLane(home.id, target.id, 1)
    for (let i = 0; i < 60; i++) battle.step(1 / 60)
    expect(battle.ships.length).toBeGreaterThan(0)
    expect(battle.ships.some((ship) => ship.alive)).toBe(true)
  })

  it('玩家只能沿相位线相邻星球建线', () => {
    const battle = makeBattle(1, 4)
    const home = battle.planets[battle.homePlanetId]!
    const neighbor = battle.neighborsOf(home.id)[0]
    expect(neighbor).toBeDefined()
    expect(battle.orderLane(home.id, neighbor!.id, 1)).not.toBeNull()

    const far = battle.planets.find(
      (planet) => planet.id !== home.id && !battle.areAdjacent(home.id, planet.id),
    )
    expect(far).toBeDefined()
    expect(battle.orderLane(home.id, far!.id, 1)).toBeNull()
  })

  it('AI 只沿相位线建线', () => {
    const battle = new Battle({ seed: 9, level: LEVELS[3]! })
    let sawLane = false
    for (let i = 0; i < 60 * 60; i++) {
      battle.step(1 / 60)
      if (!sawLane && battle.lanes.some((lane) => lane.alive)) sawLane = true
    }
    expect(sawLane).toBe(true)
    for (const lane of battle.lanes) {
      expect(battle.areAdjacent(lane.a, lane.b)).toBe(true)
    }
  })

  it('只要攻击管线还在，守军就留在场上不撤回', () => {
    const battle = new Battle({ seed: 7, level: LEVELS[4]!, ai: false })
    const home = battle.planets[battle.homePlanetId]!
    home.stacks = [{ typeId: 'striker', tier: 1, count: 40, topHp: 100 }]

    const enemy = battle.planets.find((planet) => planet.owner === OWNER.enemy)!
    // 用极高驻军把敌星固定住，避免它在观察窗口内被攻陷、导致"管线还在"的前提失效
    enemy.stacks = [{ typeId: 'striker', tier: 1, count: 100000, topHp: 100 }]

    battle.addLane(home.id, enemy.id, 5)

    let sawDefenders = false
    for (let i = 0; i < 60 * 30; i++) {
      battle.step(1 / 60)
      if (battle.zones[enemy.id]!.occupancy[OWNER.enemy] > 0) {
        sawDefenders = true
        break
      }
    }
    expect(sawDefenders).toBe(true)

    // 抽干进攻方驻军，让管线空转——但线仍然连着
    home.stacks.length = 0
    // 守军是一次性对拼、单帧就可能被打空，所以看"这 12 秒里是否一直有守军出场"，
    // 而不是押在某一个瞬间的占用数上。
    let defenderFrames = 0
    for (let i = 0; i < 60 * 12; i++) {
      battle.step(1 / 60)
      if (battle.zones[enemy.id]!.occupancy[OWNER.enemy] > 0) defenderFrames += 1
    }

    expect(battle.zones[enemy.id]!.threatened).toBe(true)
    expect(defenderFrames).toBeGreaterThan(0)
  })

  it('圈内敌军清空后才不再标记为受威胁', () => {
    const battle = new Battle({ seed: 7, level: LEVELS[4]!, ai: false })
    const home = battle.planets[battle.homePlanetId]!
    home.stacks = [{ typeId: 'striker', tier: 1, count: 10, topHp: 100 }]

    const enemy = battle.planets.find((planet) => planet.owner === OWNER.enemy)!
    enemy.stacks = [{ typeId: 'striker', tier: 1, count: 300, topHp: 100 }]

    const lane = battle.addLane(home.id, enemy.id, 5)!
    for (let i = 0; i < 60 * 6; i++) battle.step(1 / 60)
    expect(battle.zones[enemy.id]!.threatened).toBe(true)

    // 对外走廊不允许手动拆，这里直接让它失效；圈内还有玩家舰，仍算受威胁
    lane.alive = false
    home.stacks.length = 0
    for (let i = 0; i < 60 * 10; i++) battle.step(1 / 60)
    const zone = battle.zones[enemy.id]!
    expect(zone.threatened).toBe(true)

    // 清空圈内玩家舰后，才解除威胁状态
    const internals = battle as unknown as { despawn(ship: unknown): void }
    for (const id of zone.ships.slice()) {
      const ship = battle.ships[id]
      if (ship && ship.alive && ship.owner === OWNER.player) internals.despawn(ship)
    }
    for (let i = 0; i < 60; i++) battle.step(1 / 60)
    expect(zone.threatened).toBe(false)
  })

  it('守军待命时不会误伤自己的星球', () => {
    const battle = new Battle({ seed: 5, level: LEVELS[2]!, ai: false })
    const home = battle.planets[battle.homePlanetId]!
    home.stacks = [{ typeId: 'striker', tier: 1, count: 5, topHp: 100 }]

    const enemy = battle.planets.find((planet) => planet.owner === OWNER.enemy)!
    enemy.stacks = [{ typeId: 'striker', tier: 1, count: 100, topHp: 100 }]

    battle.addLane(home.id, enemy.id, 5)
    for (let i = 0; i < 60 * 20; i++) battle.step(1 / 60)

    // 进攻方已被抽干，场上只剩待命守军；清掉仍在交火的进攻舰，避免守军换血影响计数
    home.stacks.length = 0
    const internals = battle as unknown as { despawn(ship: unknown): void }
    for (const ship of battle.ships) {
      if (ship.alive && ship.owner === OWNER.player) internals.despawn(ship)
    }
    const before = garrisonCount(enemy)
    expect(battle.zones[enemy.id]!.occupancy[OWNER.enemy]).toBeGreaterThan(0)

    for (let i = 0; i < 60 * 6; i++) battle.step(1 / 60)

    // 只允许自然产出增加，不允许被自己人打掉
    expect(garrisonCount(enemy)).toBeGreaterThanOrEqual(before)
    expect(enemy.owner).toBe(OWNER.enemy)
  })

  it('星球易主后，连着它的管线自动断开', () => {
    const battle = new Battle({ seed: 11, level: LEVELS[5]!, ai: false })
    const home = battle.planets[battle.homePlanetId]!
    home.stacks = [{ typeId: 'striker', tier: 1, count: 40, topHp: 100 }]
    const enemy = battle.planets.find((planet) => planet.owner === OWNER.enemy)!
    // 空驻军 + 最后伤害来自玩家：下一次占领判定就会易主
    enemy.stacks = []
    enemy.lastAttacker = OWNER.player

    const lane = battle.addLane(home.id, enemy.id, 1)
    expect(lane).not.toBeNull()

    // 围困 SIEGE_TIME 秒才算占领；v2 航速更慢，给足 45 秒
    for (let i = 0; i < 60 * 45; i++) battle.step(1 / 60)

    expect(enemy.owner).toBe(OWNER.player)
    // 线在占领那一刻就该断开，而不是继续把进攻方的兵灌进新到手的星
    expect(lane!.alive).toBe(false)
    expect(battle.lanes.some((item) => item.id === lane!.id && item.alive)).toBe(false)
  })

  it('占领后按打进来的机型继续生产，不会写死成歼击机', () => {
    const battle = new Battle({ seed: 11, level: LEVELS[5]!, ai: false })
    const home = battle.planets[battle.homePlanetId]!
    // 只让这支蜂群上场：母星继续按默认机型生产会往进攻部队里混进别的机型
    home.baseProd = 0
    home.stacks = [{ typeId: 'drone', tier: 1, count: 40, topHp: 100 }]
    const enemy = battle.planets.find((planet) => planet.owner === OWNER.enemy)!
    // 留一点守军，让蜂群先飞到战场上再破防，占领时场上才有"进攻机型"可继承
    enemy.baseProd = 0
    enemy.stacks = [{ typeId: 'guard', tier: 1, count: 3, topHp: 100 }]
    enemy.lastAttacker = OWNER.player

    battle.addLane(home.id, enemy.id, 1)
    for (let i = 0; i < 60 * 45; i++) battle.step(1 / 60)

    expect(enemy.owner).toBe(OWNER.player)
    // 用蜂群打下来的星就该继续产蜂群，而不是变成默认机型
    expect(enemy.activeType).toBe('drone')

    enemy.stacks = []
    // 围困期间关着产能，占领后恢复，验证新主人按继承机型生产
    enemy.baseProd = 1
    for (let i = 0; i < 60 * 8; i++) battle.step(1 / 60)
    expect(enemy.stacks.length).toBeGreaterThan(0)
    expect(enemy.stacks.every((stack) => stack.typeId === 'drone')).toBe(true)
  })

  it('建线后会出兵并飞向目标', () => {
    const battle = makeBattle()
    const home = battle.planets[battle.homePlanetId]!
    const target = battle.planets.find((p) => p.id !== home.id)!
    const lane = battle.addLane(home.id, target.id, 1)
    expect(lane).not.toBeNull()

    for (let i = 0; i < 60; i++) battle.step(1 / 60)
    const alive = battle.ships.filter((s) => s.alive)
    expect(alive.length).toBeGreaterThan(0)
    expect(lane!.inFlight).toBeGreaterThan(0)
  })

  it('银河坐标超出经典世界边界时仍能索敌开火', () => {
    const base = generateStarMap(17, LEVELS[1]!)
    const planets = base.map((planet) => ({ ...planet, x: planet.x + 2200 }))
    const battle = new Battle({ seed: 17, level: LEVELS[1]!, planets })
    const home = battle.planets[battle.homePlanetId]!
    const enemy = battle.planets.find((planet) => planet.owner === OWNER.enemy)!
    home.stacks = [{ typeId: 'drone', tier: 1, count: 80, topHp: 100 }]
    battle.addLane(home.id, enemy.id, 3)

    let sawLock = false
    const before = garrisonCount(enemy)
    for (let i = 0; i < 60 * 20; i++) {
      battle.step(1 / 60)
      if (battle.ships.some((ship) => ship.alive && ship.owner === OWNER.player && ship.targetShip >= 0)) {
        sawLock = true
      }
      if (sawLock && garrisonCount(enemy) < before) break
    }
    expect(sawLock).toBe(true)
    expect(garrisonCount(enemy)).toBeLessThan(before)
  })

  it('蜂群子体在己方战场清空后会沿敌方管线反攻', () => {
    const battle = new Battle({ seed: 7, level: LEVELS[2]!, ai: false })
    const home = battle.planets.find((planet) => planet.owner === OWNER.player)!
    const enemy = battle.planets.find((planet) => planet.owner === OWNER.enemy)!
    const internals = battle as unknown as {
      addLaneFor(owner: number, from: number, to: number, batch: number): { id: number } | null
      spawnShip(
        owner: number,
        typeId: 'drone',
        tier: number,
        x: number,
        y: number,
        targetPlanet: number,
        originPlanet: number,
        laneId: number,
      ): {
        id: number
        gen: number
        splitLeft: number
        state: string
        zoneId: number
        departed: boolean
        targetPlanet: number
        laneId: number
      } | null
    }

    const lane = internals.addLaneFor(OWNER.enemy, enemy.id, home.id, 1)
    expect(lane).not.toBeNull()
    const child = internals.spawnShip(
      OWNER.player,
      'drone',
      1,
      home.x,
      home.y,
      home.id,
      home.id,
      -1,
    )!
    child.gen = 1
    child.splitLeft = 0
    child.state = 'fight'
    child.zoneId = home.id
    child.departed = true
    const zone = battle.zones[home.id]!
    zone.ships.push(child.id)
    zone.occupancy[OWNER.player] += 1

    for (let i = 0; i < 60 * 3 && child.state !== 'travel'; i++) battle.step(1 / 60)

    expect(child.state).toBe('travel')
    expect(child.targetPlanet).toBe(enemy.id)
    expect(child.laneId).toBe(lane!.id)
  })

  it('伤害不会产生 NaN', () => {
    const battle = makeBattle(5, 2)
    const home = battle.planets[battle.homePlanetId]!
    const target = battle.planets.find((p) => p.owner === OWNER.enemy)!
    battle.addLane(home.id, target.id, 3)
    for (let i = 0; i < 1200; i++) {
      battle.step(1 / 60)
      for (const ship of battle.ships) {
        if (!ship.alive) continue
        expect(Number.isFinite(ship.x)).toBe(true)
        expect(Number.isFinite(ship.y)).toBe(true)
        expect(Number.isFinite(ship.hp)).toBe(true)
      }
      for (const planet of battle.planets) {
        for (const stack of planet.stacks) {
          expect(stack.count).toBeGreaterThan(0)
        }
      }
    }
  })

  it('整个过程中战场占用计数始终与实际飞船一致', () => {
    const battle = makeBattle(11, 3)
    const home = battle.planets[battle.homePlanetId]!
    const enemies = battle.planets.filter((p) => p.owner === OWNER.enemy)
    for (const enemy of enemies) battle.addLane(home.id, enemy.id, 3)

    for (let i = 0; i < 1800; i++) {
      battle.step(1 / 60)
      assertCountsConsistent(battle)
    }
  })

  it('母星被占但还有其他星球时不算输', () => {
    const battle = new Battle({ seed: 3, level: LEVELS[2]!, ai: false })
    const home = battle.planets[battle.homePlanetId]!

    // 只保留一颗其他己方星球：把开局自带的额外蓝星都交回红方
    const others = battle.planets.filter((p) => p.owner === OWNER.player && p.id !== home.id)
    const other = battle.planets.find((p) => p.owner === OWNER.neutral)!
    other.owner = OWNER.player
    for (const planet of others) planet.owner = OWNER.enemy

    // 母星失守
    home.owner = OWNER.enemy
    battle.step(1 / 60)

    expect(battle.status).toBe('running')
    expect(battle.planets.filter((p) => p.owner === OWNER.player)).toHaveLength(1)
  })

  it('丢掉所有星球才算输', () => {
    const battle = new Battle({ seed: 3, level: LEVELS[2]!, ai: false })
    for (const planet of battle.planets) {
      if (planet.owner === OWNER.player) planet.owner = OWNER.enemy
    }
    battle.step(1 / 60)
    expect(battle.status).toBe('lost')
  })

  it('所有敌方星球归零后判定胜利', () => {
    const battle = makeBattle(3, 1)
    for (const planet of battle.planets) {
      if (planet.owner !== OWNER.enemy) continue
      planet.stacks.length = 0
      // 模拟玩家舰队已经围困到点
      battle.zones[planet.id]!.occupancy[OWNER.player] = 1
      planet.siegeBy = OWNER.player
      planet.siegeTimer = SIEGE_TIME
    }
    battle.step(1 / 60)
    expect(battle.status).toBe('won')
  })

  it('驻军打空但守军还在场时不算占领', () => {
    const battle = makeBattle(3, 1)
    const enemy = battle.planets.find((p) => p.owner === OWNER.enemy)!
    const zone = battle.zones[enemy.id]!
    enemy.stacks.length = 0
    // 关掉产能，否则守军会被持续补充，围困永远清不空
    enemy.baseProd = 0
    enemy.lastAttacker = OWNER.player

    const defender = battle.ships[0]!
    defender.id = 0
    defender.alive = true
    defender.owner = OWNER.enemy
    defender.hp = 100
    defender.zoneId = enemy.id
    defender.state = 'fight'
    zone.ships.push(defender.id)
    zone.occupancy[OWNER.enemy] = 1

    battle.step(1 / 60)
    expect(enemy.owner).toBe(OWNER.enemy)

    defender.alive = false
    zone.ships.length = 0
    zone.occupancy[OWNER.enemy] = 0
    // 守军清空后，玩家舰队围困满 4 秒才易主
    zone.occupancy[OWNER.player] = 1
    for (let i = 0; i < 60 * (SIEGE_TIME + 1); i++) battle.step(1 / 60)
    expect(enemy.owner).toBe(OWNER.player)
  })
})

describe('管线规则', () => {
  it('同向去重：重复拖拽只提升 batch', () => {
    const battle = makeBattle()
    const home = battle.planets[battle.homePlanetId]!
    const target = battle.planets.find((p) => p.id !== home.id)!

    const first = battle.addLane(home.id, target.id, 1)
    const second = battle.addLane(home.id, target.id, 5)

    expect(battle.lanes.filter((l) => l.alive)).toHaveLength(1)
    expect(second!.id).toBe(first!.id)
    expect(second!.batchAB).toBe(5)
  })

  it('两颗星球之间只有一条管线，反拖会直接转向', () => {
    const battle = makeBattle()
    const home = battle.planets[battle.homePlanetId]!
    const other = battle.planets.find((p) => p.id !== home.id)!
    other.owner = OWNER.player

    const lane = battle.addLane(home.id, other.id, 1)!
    const back = battle.addLane(other.id, home.id, 3)!

    expect(back.id).toBe(lane.id)
    expect(battle.lanes.filter((l) => l.alive)).toHaveLength(1)
    // 反拖后只保留 B → A 一个方向，不再同时双向出兵
    expect(lane.ownerAB).toBeNull()
    expect(lane.ownerBA).toBe(OWNER.player)
    expect(lane.batchAB).toBe(1)
    expect(lane.batchBA).toBe(3)
  })

  it('同向重复连线只提升 batch，不新增线', () => {
    const battle = makeBattle()
    const home = battle.planets[battle.homePlanetId]!
    const target = battle.planets.find((p) => p.id !== home.id)!

    battle.addLane(home.id, target.id, 1)
    battle.addLane(home.id, target.id, 5)
    battle.addLane(home.id, target.id, 2)

    const lanes = battle.lanes.filter((lane) => lane.alive)
    expect(lanes).toHaveLength(1)
    expect(lanes[0]!.batchAB).toBe(5)
  })

  it('玩家可以拆掉自己的管线（两端同属一方）', () => {
    const battle = makeBattle()
    const home = battle.planets[battle.homePlanetId]!
    const other = battle.planets.find((p) => p.id !== home.id)!
    other.owner = OWNER.player

    const lane = battle.addLane(home.id, other.id, 1)!
    expect(battle.canRemoveLane(lane)).toBe(true)
    expect(battle.removeLane(lane.id)).toBe(true)
    expect(lane.alive).toBe(false)
  })

  it('敌方管线不能被玩家拆掉', () => {
    const battle = makeBattle(9, 3)
    let enemyLane = null as { id: number; alive: boolean } | null
    // AI 出手时机随战况变化，等到它真的拉出一条线为止
    for (let i = 0; i < 60 * 90 && !enemyLane; i++) {
      battle.step(1 / 60)
      enemyLane =
        battle.lanes.find(
          (lane) =>
            lane.alive && (lane.ownerAB === OWNER.enemy || lane.ownerBA === OWNER.enemy),
        ) ?? null
    }
    expect(enemyLane).not.toBeNull()

    battle.removeLane(enemyLane!.id)
    expect(enemyLane!.alive).toBe(true)
  })

  it('对外航线（两端归属不同）不能断开', () => {
    const battle = makeBattle()
    const home = battle.planets[battle.homePlanetId]!
    const target = battle.planets.find((p) => p.owner !== home.owner)!

    const lane = battle.addLane(home.id, target.id, 1)!
    expect(battle.canRemoveLane(lane)).toBe(false)

    expect(battle.removeLane(lane.id)).toBe(false)
    expect(lane.alive).toBe(true)
  })

  it('进攻中立星可以撤回兵力，正在交战的敌方星球不能撤', () => {
    const battle = makeBattle()
    const home = battle.planets[battle.homePlanetId]!
    const neutral = battle.planets.find((planet) => planet.owner === OWNER.neutral)!
    const enemy = battle.planets.find((planet) => planet.owner === OWNER.enemy)!

    const neutralLane = battle.addLane(home.id, neutral.id, 1)!
    expect(battle.canRecallLane(neutralLane)).toBe(true)
    home.stacks = [{ typeId: 'drone', tier: 1, count: 20, topHp: 100 }]
    for (let i = 0; i < 60 * 3; i++) battle.step(1 / 60)
    expect(neutralLane.inFlight).toBeGreaterThan(0)

    const enemyLane = battle.addLane(home.id, enemy.id, 1)!
    expect(battle.canRecallLane(enemyLane)).toBe(false)
    expect(battle.withdrawLane(enemyLane.id)).toBe(false)
    expect(enemyLane.alive).toBe(true)

    expect(battle.withdrawLane(neutralLane.id)).toBe(true)
    expect(neutralLane.alive).toBe(false)
    expect(battle.ships.some((ship) => ship.alive && ship.state === 'return')).toBe(true)
  })

  it('撤回的普通舰落地后按原机型回到驻军', () => {
    const battle = new Battle({ seed: 7, level: LEVELS[3]!, ai: false })
    const home = battle.planets[battle.homePlanetId]!
    home.baseProd = 0
    home.activeType = 'scout'
    home.stacks = [{ typeId: 'scout', tier: 1, count: 20, topHp: unitHp('scout', 1) }]
    const neutral = battle.planets.find((planet) => planet.owner === OWNER.neutral)!
    const lane = battle.addLane(home.id, neutral.id, 1)!
    for (let i = 0; i < 60 * 3; i++) battle.step(1 / 60)

    expect(battle.withdrawLane(lane.id)).toBe(true)
    const before = garrisonCount(home)
    for (let i = 0; i < 60 * 20; i++) battle.step(1 / 60)

    expect(garrisonCount(home)).toBeGreaterThan(before)
    expect(home.stacks.some((stack) => stack.typeId === 'scout')).toBe(true)
    expect(home.stacks.some((stack) => stack.typeId === 'drone')).toBe(false)
  })

  it('laneAt 只会命中自己的线', () => {
    const battle = makeBattle(9, 3)
    for (let i = 0; i < 60 * 20; i++) battle.step(1 / 60)

    // 找一条只有敌方方向在输兵的线；双向线（守军反攻）本来就属于双方
    const enemyLane = battle.lanes.find(
      (lane) => lane.alive && lane.ownerAB === OWNER.enemy && lane.ownerBA === null,
    )
    if (!enemyLane) return

    const from = battle.planets[enemyLane.a]!
    const to = battle.planets[enemyLane.b]!
    const mx = (from.x + to.x) / 2
    const my = (from.y + to.y) / 2

    expect(battle.laneAt(mx, my, 22, OWNER.player)).toBeNull()
    expect(battle.laneAt(mx, my, 22, OWNER.enemy)?.id).toBe(enemyLane.id)
  })

  it('管线容量随路程增长', () => {
    const battle = makeBattle()
    const home = battle.planets[battle.homePlanetId]!
    const far = battle.planets
      .filter((p) => p.id !== home.id)
      .sort((a, b) => Math.hypot(b.x - home.x, b.y - home.y) - Math.hypot(a.x - home.x, a.y - home.y))[0]!
    const lane = battle.addLane(home.id, far.id, 1)!
    expect(lane.capacity).toBe(Math.max(12, Math.min(160, Math.floor(lane.len / 6))))
  })

  it('守军清场后会自动沿敌方管线反击并打下源头', () => {
    const battle = new Battle({ seed: 7, level: LEVELS[4]!, ai: false })
    const home = battle.planets[battle.homePlanetId]!
    home.stacks = [{ typeId: 'striker', tier: 1, count: 80, topHp: 100 }]
    const enemy = battle.planets.find((planet) => planet.owner === OWNER.enemy)!
    enemy.stacks = [{ typeId: 'striker', tier: 1, count: 2, topHp: 100 }]

    // 测试里直接开一条敌方管线：源星是敌方，指向玩家母星
    const internals = battle as unknown as {
      addLaneFor(
        owner: number,
        from: number,
        to: number,
        batch: number,
      ): { ownerBA: number | null; batchBA: number } | null
    }
    const lane = internals.addLaneFor(OWNER.enemy, enemy.id, home.id, 1)
    expect(lane).not.toBeNull()

    let sawCounter = false
    let maxBatch = 0
    for (let i = 0; i < 60 * 60 && battle.status === 'running'; i++) {
      battle.step(1 / 60)
      if (lane && lane.ownerBA === OWNER.player) {
        sawCounter = true
        maxBatch = Math.max(maxBatch, lane.batchBA)
      }
    }

    expect(sawCounter).toBe(true)
    expect(maxBatch).toBeGreaterThanOrEqual(2)
    expect(battle.planets[enemy.id]!.owner).toBe(OWNER.player)
  })

  it('行军中的蜂群在攻击范围内就会分裂，不用等进战场', () => {
    const battle = new Battle({ seed: 7, level: LEVELS[4]!, ai: false })
    const home = battle.planets[battle.homePlanetId]!
    const enemy = battle.planets.find((planet) => planet.owner === OWNER.enemy)!
    home.stacks = [{ typeId: 'drone', tier: 1, count: 120, topHp: 100 }]
    enemy.stacks = [{ typeId: 'striker', tier: 1, count: 60, topHp: 100 }]

    const internals = battle as unknown as {
      addLaneFor(owner: number, from: number, to: number, batch: number): unknown
    }
    battle.addLane(home.id, enemy.id, 2)
    internals.addLaneFor(OWNER.enemy, enemy.id, home.id, 2)

    let sawFieldSplit = false
    for (let i = 0; i < 60 * 25 && battle.status === 'running'; i++) {
      battle.step(1 / 60)
      for (const ship of battle.ships) {
        // 子体仍在行军、且不属于任何战场 = 在走廊里分裂出来的
        if (ship.alive && ship.gen === 1 && ship.zoneId === -1 && ship.state === 'travel') {
          sawFieldSplit = true
          break
        }
      }
      if (sawFieldSplit) break
    }

    expect(sawFieldSplit).toBe(true)
  })

  it('同战场圈内可以看到星球另一侧的敌人', () => {
    const battle = new Battle({ seed: 7, level: LEVELS[0]!, ai: false })
    const home = battle.planets[battle.homePlanetId]!
    const enemyPlanet = battle.planets.find((planet) => planet.owner === OWNER.enemy)!
    const neutral = battle.planets.find((planet) => planet.owner === OWNER.neutral)!
    neutral.baseProd = 0
    neutral.stacks = [{ typeId: 'guard', tier: 1, count: 1000, topHp: 100 }]

    const internals = battle as unknown as {
      addLaneFor(owner: number, from: number, to: number, batch: number): unknown
      updateTargets(dt: number): void
    }
    battle.addLane(home.id, neutral.id, 1)
    internals.addLaneFor(OWNER.enemy, enemyPlanet.id, neutral.id, 1)

    for (let i = 0; i < 60 * 12; i++) battle.step(1 / 60)

    const playerShip = battle.ships.find(
      (ship) => ship.alive && ship.owner === OWNER.player && ship.zoneId === neutral.id,
    )
    const enemyShip = battle.ships.find(
      (ship) => ship.alive && ship.owner === OWNER.enemy && ship.zoneId === neutral.id,
    )
    expect(playerShip).toBeDefined()
    expect(enemyShip).toBeDefined()
    if (!playerShip || !enemyShip) return

    // 人为放在星球两侧，距离远超感知半径，但仍在同一个战场圈内
    playerShip.x = neutral.x - 120
    playerShip.y = neutral.y
    playerShip.laneId = -1
    playerShip.targetShip = -1
    playerShip.state = 'fight'
    playerShip.hp = playerShip.maxHp
    enemyShip.x = neutral.x + 120
    enemyShip.y = neutral.y
    enemyShip.laneId = -1
    enemyShip.targetShip = -1
    enemyShip.state = 'fight'
    enemyShip.hp = enemyShip.maxHp

    internals.updateTargets(1 / 60)
    const target = playerShip.targetShip >= 0 ? battle.ships[playerShip.targetShip] : null
    expect(target?.alive).toBe(true)
    expect(target?.owner).toBe(OWNER.enemy)
  })

  it('不同航道上的舰船不会互相锁定', () => {
    const battle = new Battle({ seed: 7, level: LEVELS[4]!, ai: false })
    const home = battle.planets[battle.homePlanetId]!
    const enemy = battle.planets.find((planet) => planet.owner === OWNER.enemy)!
    home.stacks = [{ typeId: 'drone', tier: 1, count: 80, topHp: 100 }]
    enemy.stacks = [{ typeId: 'striker', tier: 1, count: 80, topHp: 100 }]

    const internals = battle as unknown as {
      addLaneFor(owner: number, from: number, to: number, batch: number): unknown
    }
    battle.addLane(home.id, enemy.id, 2)
    internals.addLaneFor(OWNER.enemy, enemy.id, home.id, 2)

    for (let i = 0; i < 60 * 25 && battle.status === 'running'; i++) {
      battle.step(1 / 60)
      for (const ship of battle.ships) {
        if (!ship.alive || ship.targetShip < 0) continue
        const target = battle.ships[ship.targetShip]
        if (!target || !target.alive) continue
        // 只要双方都还在走廊里，就必须是同一条走廊
        if (ship.laneId >= 0 && target.laneId >= 0) {
          expect(ship.laneId).toBe(target.laneId)
        }
      }
    }
  })

  it('己方星球上的舰船离得太远会先归位，不会冻在圈外', () => {
    const battle = new Battle({ seed: 7, level: LEVELS[4]!, ai: false })
    const home = battle.planets[battle.homePlanetId]!

    const internals = battle as unknown as {
      spawnShip(
        owner: number,
        typeId: 'striker',
        tier: number,
        x: number,
        y: number,
        targetPlanet: number,
        originPlanet: number,
        laneId: number,
      ): { id: number; x: number; y: number; state: string; zoneId: number; targetShip: number; vx: number; vy: number } | null
    }
    const x = Math.min(home.x + home.r + 260, 1580)
    const ship = internals.spawnShip(OWNER.player, 'striker', 1, x, home.y, home.id, home.id, -1)
    expect(ship).not.toBeNull()
    if (!ship) return

    ship.state = 'fight'
    ship.zoneId = home.id
    battle.zones[home.id]!.ships.push(ship.id)
    battle.zones[home.id]!.occupancy[OWNER.player] += 1

    const before = Math.hypot(ship.x - home.x, ship.y - home.y)
    for (let i = 0; i < 60; i++) battle.step(1 / 60)
    const after = Math.hypot(ship.x - home.x, ship.y - home.y)

    expect(after).toBeLessThan(before)
  })

  it('资源星加成只对当前拥有者生效，易主后消失', () => {
    const battle = new Battle({ seed: 7, level: LEVELS[4]!, ai: false })
    const home = battle.planets[battle.homePlanetId]!
    const internals = battle as unknown as {
      spawnShip(
        owner: number,
        typeId: 'striker',
        tier: number,
        x: number,
        y: number,
        targetPlanet: number,
        originPlanet: number,
        laneId: number,
      ): { maxHp: number; atk: number } | null
    }
    const spawn = (): { maxHp: number; atk: number } =>
      internals.spawnShip(OWNER.player, 'striker', 1, home.x, home.y, home.id, home.id, -1)!

    // 清掉生成时随机分配的资源星，避免额外加成干扰断言
    for (const planet of battle.planets) planet.resource = null

    const plain = spawn()
    home.resource = 'crystal'
    const boosted = spawn()
    expect(boosted.maxHp).toBe(Math.round(plain.maxHp * 1.12))

    // 母星易主后玩家失去资源加成
    home.owner = OWNER.enemy
    const lost = spawn()
    expect(lost.maxHp).toBe(plain.maxHp)
  })

  it('金矿资源星提升拥有者产能', () => {
    const battle = new Battle({ seed: 7, level: LEVELS[4]!, ai: false })
    for (const planet of battle.planets) planet.baseProd = 0
    const home = battle.planets[battle.homePlanetId]!
    home.baseProd = 1
    home.resource = 'gold'

    for (let i = 0; i < 30; i++) battle.step(1 / 60)
    expect(home.prodAcc).toBeCloseTo(0.75, 2)
  })

  it('源星球易主后管线销毁', () => {
    const battle = makeBattle()
    const home = battle.planets[battle.homePlanetId]!
    const target = battle.planets.find((p) => p.id !== home.id)!
    const lane = battle.addLane(home.id, target.id, 1)!

    home.owner = OWNER.enemy
    battle.step(1 / 60)
    expect(lane.alive).toBe(false)
  })
})
