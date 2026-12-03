import { AUTO_DEFENSE_RATE, LANE_INTERVAL, MAX_SHIPS, SIEGE_TIME, WORLD_HEIGHT, WORLD_WIDTH, ZONE_RADIUS } from '../constants'
import type { LevelConfig } from '../data/levels'
import { RESOURCES } from '../data/resources'
import { UNITS, massStats, resolveUnitStats } from '../data/units'
import { AI_PROFILES, aiTierOf } from './ai'
import type { AiProfile } from './ai'
import { scoreAiAction } from './aiPlan'
import type { AiAction, AiActionInput, AiActionKind } from './aiPlan'
import { armorMultiplier, damageOf, targetScore } from './combat'
import { createLane, interceptionBand, laneWidth } from './lane'
import { FP, clamp, distance, distToSegment } from './math'
import { addUnit, damagePlanet, garrisonCount, takeUnits, trimGarrison } from './planet'
import { Rng } from './rng'
import { buildPhaseGraph } from './phase'
import { angleDiff, approach, rotateTowards, withinArc } from './inertia'
import type { LoadoutMods } from './resolve'
import { emptyMods, resolveStats } from './resolve'
import { generateStarMap } from './starmap'
import {
  canBloomOnDeath,
  canSplit,
  childAtk,
  childHp,
  chargeHitR,
  chargeSpeed,
  hiveUnitCost,
  SPLIT_BASE,
  SPLIT_CHARGE,
} from './swarm'
import { computeWaypoint } from './tactics'
import type { Lane } from './lane'
import type {
  BattleTelemetry,
  GameEvent,
  Owner,
  OwnerBattleTelemetry,
  PhaseGraph,
  Planet,
  Ship,
  UnitTypeId,
  Zone,
} from './types'
import { OWNER } from './types'
import { createZones, zoneIndexAt } from './zone'

interface PendingHit {
  kind: 'ship' | 'planet'
  target: number
  damage: number
  /** 攻击者的暴击率（0 表示不掷暴击，避免空掷打乱随机序列） */
  crit: number
  owner: Owner
  typeId: UnitTypeId
  /** 攻击者 ship id，用于读取穿甲/溅射/减速等道具属性 */
  attackerId: number
  x: number
  y: number
  /** 开火瞬间攻击者到目标的距离（判断"近身击杀"还是"远程点杀"） */
  dist: number
}

export interface BattleOptions {
  seed: number
  level: LevelConfig
  /** 关闭敌方 AI（调试与基准测试用） */
  ai?: boolean
  /** 直接传入战场行星（银河模式）；不传则按关卡生成 */
  planets?: Planet[]
  /** 战场模式：所有行星同色才分胜负 */
  battlefield?: boolean
}

/** 首战接触模式：不主动开战、也不派增援，只靠本地守军，让新手先熟悉操作 */
const CONTACT_PROFILE: AiProfile = { batch: 1, reserve: 10 }
/** 接触模式里红方不会把每个星都堆到满：给玩家留出可行的进攻窗口 */
const CONTACT_GARRISON_CAP = 10

/** 守军规模上限 = 来袭数量 × 该倍数（略高于 1，让防守方有一点优势） */
/** 攻星伤害倍率：单舰 1 伤害 ≈ 产能 1/秒，不加成就永远打成平手 */
const PLANET_DAMAGE_MULT = 2
const DEFENSE_RATIO = 1.15

/** 自动反击：守军清场后，驻军不少于这个数才允许沿敌方管线打回去 */
const COUNTER_MIN_GARRISON = 15
/** 自动反击：战场至少清空这么久（秒）才判定为"守住了" */
const COUNTER_CLEAR_DELAY = 0.5

const SEPARATION = 14
const SEPARATION_SQ = SEPARATION * SEPARATION

/** 射程达到这个值的机型会与目标保持距离（远程单位的"安全射击带"） */
const KITE_MIN_RANGE = 40

/** 蜂群子体的机动参数：分裂时直接复用，避免每次重新解析道具 */
const DRONE_DERIVED = massStats(UNITS.drone.mass)
const DRONE_TURN = DRONE_DERIVED.turnRate * (Math.PI / 180)
const DRONE_ACCEL = DRONE_DERIVED.accel
const DRONE_ARC = UNITS.drone.firingArc * (Math.PI / 180)
/** 子体比母体略快，但仍在 v2 速度带内 */
const DRONE_CHILD_SPEED = Math.round(UNITS.drone.speed * 1.35)
const DRONE_CHILD_RANGE = UNITS.drone.range
const DRONE_CHILD_ACQUIRE = UNITS.drone.acquire


/** 交战通道：两条不同走廊之间的舰船互不索敌；走廊与战场之间保持原有交火 */
function sameChannel(a: Ship, b: Ship): boolean {
  if (a.laneId >= 0 && b.laneId >= 0) return a.laneId === b.laneId
  return true
}

export class Battle {
  readonly planets: Planet[]
  readonly zones: Zone[]
  readonly ships: Ship[]
  readonly lanes: Lane[] = []
  readonly homePlanetId: number
  readonly cap: number
  /** 相位线图：合法航道与邻接关系 */
  readonly phaseGraph: PhaseGraph
  private readonly planetIndexById: Map<number, number>

  time = 0
  status: 'running' | 'won' | 'lost' = 'running'

  private readonly rng: Rng
  private readonly events: GameEvent[] = []
  private readonly pending: PendingHit[] = []
  private nextLaneId = 1
  private spawnCursor = 0
  private stepCounter = 0
  private mods: LoadoutMods = emptyMods()
  /** 敌方 AI 的构筑（默认空）；只有基准测试/关卡预设才会填 */
  private enemyMods: LoadoutMods = emptyMods()
  /** 产能解析缓存：键 = 阵营:机型:阶数，构筑变更时清空 */
  private readonly prodCache = new Map<string, number>()
  /** 红方编队里各机型的最高阶（来自它自己的商店） */
  private enemyRosterTiers: Partial<Record<UnitTypeId, number>> = {}
  private rosterTiers: Partial<Record<UnitTypeId, number>> = {}
  private aiTimer = 1.5
  /** 行为等级 T0~T3，由场次与危机度决定（见 ai.ts） */
  private readonly aiTier: number
  /** AI 决策间隔：难度设置直接控制它的“反应速度” */
  private readonly aiInterval: number
  /** 首战接触模式：不主动进攻玩家，只增援与占中立 */
  private readonly contactMode: boolean
  /** 索敌网格尺寸：银河战场坐标会超过经典世界的 1600×900 */
  private readonly gridWidth: number
  private readonly gridHeight: number
  private recallCooldown = 0
  private readonly aiEnabled: boolean
  private readonly battlefieldMode: boolean
  private readonly travelList: Ship[] = []
  private grid: Ship[][] = []
  /** 走廊内分裂的节流计时 */
  private fieldSplitTimer = 0
  /** 行军中的排队减速系数：后方船只遇到前方拥堵时降到 45% 速度 */
  private readonly transitFactor: number[] = []
  /** 战场表面信息：只记录出场的机型/伤害/护盾/冻结，供红方跨场评估 */
  private readonly telemetryData: [OwnerBattleTelemetry, OwnerBattleTelemetry] = [
    emptyTelemetry(),
    emptyTelemetry(),
  ]
  private telemetryTimer = 0

  constructor(opts: BattleOptions) {
    this.rng = new Rng(opts.seed)
    this.battlefieldMode = opts.battlefield === true
    this.planets = opts.planets
      ? opts.planets.map((planet) => ({
          ...planet,
          stacks: planet.stacks.map((stack) => ({ ...stack })),
        }))
      : generateStarMap(opts.seed, opts.level)
    this.phaseGraph = buildPhaseGraph(this.planets)
    this.planetIndexById = new Map(this.planets.map((planet, index) => [planet.id, index]))
    this.zones = createZones(this.planets)
    const maxX = this.planets.reduce((max, planet) => Math.max(max, planet.x), 0)
    const maxY = this.planets.reduce((max, planet) => Math.max(max, planet.y), 0)
    this.gridWidth = Math.max(WORLD_WIDTH, maxX + 300)
    this.gridHeight = Math.max(WORLD_HEIGHT, maxY + 300)
    this.cap = opts.level.cap
    this.aiTier = opts.level.tier ?? aiTierOf(Math.max(0, opts.level.level - 1), 0)
    this.contactMode = opts.level.contact === true
    this.aiInterval = Math.max(0.3, opts.level.aiInterval ?? 1)
    if (this.contactMode) {
      // 首战：红方只在接触线上摆少量守军，让新手能靠一次成规模的进攻拿下星球
      for (const planet of this.planets) {
        if (planet.owner !== OWNER.enemy) continue
        if (garrisonCount(planet) <= CONTACT_GARRISON_CAP) continue
        const tier = Math.max(1, planet.activeTier ?? 1)
        planet.stacks = [
          {
            typeId: planet.activeType,
            tier,
            count: CONTACT_GARRISON_CAP,
            topHp: Math.round(resolveUnitStats(planet.activeType, tier).hp * FP),
          },
        ]
      }
    }
    this.aiEnabled = opts.ai !== false
    this.ships = Array.from({ length: MAX_SHIPS }, () => makeEmptyShip())
    const home =
      this.planets.find((planet) => planet.home && planet.owner === OWNER.player) ??
      this.planets.find((planet) => planet.owner === OWNER.player)
    this.homePlanetId = home ? home.id : 0
  }

  // ---------------------------------------------------------------- 对外接口

  step(dt: number): void {
    if (this.status !== 'running') return
    this.time += dt
    this.stepCounter += 1

    // 行为航点与战场重心每 0.2s 刷新一次
    if (this.stepCounter % 12 === 0) {
      this.updateZoneContext()
      this.updateWaypoints()
    }

    this.stepProduction(dt)
    this.stepAutoDefense(dt)
    this.stepCounterAttack()
    this.stepLanes(dt)
    this.stepAI(dt)
    this.updateTargets(dt)
    this.stepShips(dt)
    // 伤害必须先于分裂结算：母体在同一帧被打死，就不能把这一串分裂链生出来。
    // 否则"狙击未分裂的蜂群"那一枪会被分裂吃掉（母体先被 despawn，命中被丢弃）。
    this.resolvePending()
    this.stepSplitCharge(dt)
    this.stepFieldSplit(dt)
    this.stepSplit(dt)
    this.stepPromote()
    this.stepCapture(dt)
    this.stepVictory()
    this.sampleTelemetry(dt)
  }

  /** 本场战斗的表面信息快照：红方跨场评估只读这个，不读玩家道具列表 */
  telemetry(): BattleTelemetry {
    return {
      player: cloneTelemetry(this.telemetryData[OWNER.player]),
      enemy: cloneTelemetry(this.telemetryData[OWNER.enemy]),
    }
  }

  private telemetryOf(owner: Owner): OwnerBattleTelemetry {
    return this.telemetryData[owner === OWNER.enemy ? OWNER.enemy : OWNER.player]
  }

  private recordSpawn(
    owner: Owner,
    typeId: UnitTypeId,
    stats: { armor: number; range: number },
  ): void {
    if (owner === OWNER.neutral) return
    const data = this.telemetryOf(owner)
    data.spawns[typeId] = (data.spawns[typeId] ?? 0) + 1
    if (stats.armor >= 2) data.armoredSpawns += 1
    if (stats.range >= 40) data.longRangeSpawns += 1
  }

  /** 每 0.5 秒采样一次同屏存活峰值，避免每帧遍历全部舰船 */
  private sampleTelemetry(dt: number): void {
    this.telemetryTimer += dt
    if (this.telemetryTimer < 0.5) return
    this.telemetryTimer = 0
    let player = 0
    let enemy = 0
    for (const ship of this.ships) {
      if (!ship.alive) continue
      if (ship.owner === OWNER.player) player += 1
      else if (ship.owner === OWNER.enemy) enemy += 1
    }
    if (player > this.telemetryData[OWNER.player].peakActive) {
      this.telemetryData[OWNER.player].peakActive = player
    }
    if (enemy > this.telemetryData[OWNER.enemy].peakActive) {
      this.telemetryData[OWNER.enemy].peakActive = enemy
    }
  }

  drainEvents(): GameEvent[] {
    if (this.events.length === 0) return []
    const out = this.events.slice()
    this.events.length = 0
    return out
  }

  /** 低层建线接口（不做相位线校验）；玩家下单请用 orderLane */
  addLane(from: number, to: number, batch: number): Lane | null {
    return this.addLaneFor(OWNER.player, from, to, batch)
  }

  /** 两颗星是否被相位线直接连接 */
  areAdjacent(from: number, to: number): boolean {
    const a = this.planetIndexById.get(from)
    const b = this.planetIndexById.get(to)
    if (a === undefined || b === undefined) return false
    return (this.phaseGraph.adjacency[a] as number[]).includes(b)
  }

  /** 玩家下单：只能沿相位线相邻星球建线 */
  orderLane(from: number, to: number, batch: number): Lane | null {
    if (!this.areAdjacent(from, to)) return null
    return this.addLaneFor(OWNER.player, from, to, batch)
  }

  /** 与某颗星直接相连的星球 */
  neighborsOf(id: number): Planet[] {
    const index = this.planetIndexById.get(id)
    if (index === undefined) return []
    const out: Planet[] = []
    for (const neighbor of this.phaseGraph.adjacency[index] ?? []) {
      const planet = this.planets[neighbor]
      if (planet) out.push(planet)
    }
    return out
  }

  private addLaneFor(owner: Owner, from: number, to: number, batch: number): Lane | null {
    const source = this.planets[from]
    const target = this.planets[to]
    if (!source || !target || from === to) return null
    if (source.owner !== owner) return null

    // 两颗星球之间只有一条走廊；从另一端拖过来 = 在同一个走廊里开反向输送
    const existing = this.lanes.find(
      (lane) => lane.alive && ((lane.a === from && lane.b === to) || (lane.a === to && lane.b === from)),
    )

    if (existing) {
      const towardB = existing.a === from
      // 同一条走廊只能有一个己方输送方向：反拖时撤掉原方向并让在途舰船掉头
      const oppositeOwner = towardB ? existing.ownerBA : existing.ownerAB
      if (oppositeOwner === owner) {
        if (towardB) {
          existing.ownerBA = null
          existing.batchBA = 1
          existing.autoBA = false
        } else {
          existing.ownerAB = null
          existing.batchAB = 1
          existing.autoAB = false
        }
        this.reverseLaneShips(existing, owner, from, to)
      }

      if (towardB) {
        existing.ownerAB = owner
        existing.batchAB = Math.max(existing.batchAB, batch)
        existing.cooldownAB = 0
        existing.autoAB = false
      } else {
        existing.ownerBA = owner
        existing.batchBA = Math.max(existing.batchBA, batch)
        existing.cooldownBA = 0
        existing.autoBA = false
      }
      existing.width = laneWidth(existing.batchAB, existing.batchBA)
      return existing
    }

    const len = distance(source.x, source.y, target.x, target.y)
    const lane = createLane(this.nextLaneId++, from, to, len, owner, batch, true)
    this.lanes.push(lane)
    this.events.push({ kind: 'laneCreated', laneId: lane.id })
    return lane
  }

  /**
   * 管线能否断开：只能拆自己的，且两端星球属于同一方。
   * 两端归属不同的线就是"对外航线"，一旦建立不能撤——兵力必须打出结果。
   */
  canRemoveLane(lane: Lane): boolean {
    if (!lane.alive) return false
    const mine = lane.ownerAB === OWNER.player || lane.ownerBA === OWNER.player
    if (!mine) return false

    const a = this.planets[lane.a]
    const b = this.planets[lane.b]
    if (!a || !b) return false

    // 两端归属相同才能拆；对外的走廊一旦建立必须打出结果
    return a.owner === b.owner
  }

  removeLane(id: number): boolean {
    const lane = this.lanes.find((item) => item.id === id && item.alive)
    if (!lane || !this.canRemoveLane(lane)) return false
    this.destroyLane(lane)
    return true
  }

  /**
   * 玩家能否撤回这条线：
   * 只有“正在打中立星”的线可以撤；正在和红方交战的线必须打出结果。
   */
  canRecallLane(lane: Lane): boolean {
    if (!lane.alive) return false
    if (lane.ownerAB !== OWNER.player && lane.ownerBA !== OWNER.player) return false
    const target = this.planets[lane.a === this.playerSource(lane) ? lane.b : lane.a]
    return target !== undefined && target.owner === OWNER.neutral
  }

  private playerSource(lane: Lane): number {
    return lane.ownerAB === OWNER.player ? lane.a : lane.b
  }

  /**
   * 撤回玩家管线：在途舰船掉头回源星，取消该方向输送。
   * 仅允许从中立星撤回；与红方交战的管线不能撤。
   */
  withdrawLane(id: number): boolean {
    const lane = this.lanes.find((item) => item.id === id && item.alive)
    if (!lane || !this.canRecallLane(lane)) return false

    let recalled = 0
    for (const ship of this.ships) {
      if (!ship.alive || ship.laneId !== lane.id || ship.owner !== OWNER.player) continue
      this.beginReturn(ship)
      recalled += 1
    }

    if (lane.ownerAB === OWNER.player) {
      lane.ownerAB = null
      lane.batchAB = 1
      lane.autoAB = false
    }
    if (lane.ownerBA === OWNER.player) {
      lane.ownerBA = null
      lane.batchBA = 1
      lane.autoBA = false
    }
    lane.inFlight = Math.max(0, lane.inFlight - recalled)

    if (lane.ownerAB === null && lane.ownerBA === null) {
      this.destroyLane(lane)
    } else {
      lane.width = laneWidth(lane.batchAB, lane.batchBA)
    }
    return true
  }

  /** 命中点附近的管线（可按阵营过滤） */
  laneAt(x: number, y: number, tolerance: number, owner?: Owner): Lane | null {
    let best: Lane | null = null
    let bestDist = tolerance

    for (const lane of this.lanes) {
      if (!lane.alive) continue
      if (owner !== undefined && lane.ownerAB !== owner && lane.ownerBA !== owner) continue
      const from = this.planets[lane.a]
      const to = this.planets[lane.b]
      if (!from || !to) continue

      const dist = distToSegment(x, y, from.x, from.y, to.x, to.y)
      if (dist <= bestDist) {
        bestDist = dist
        best = lane
      }
    }
    return best
  }

  setActiveType(planetId: number, typeId: UnitTypeId, tier?: number): void {
    const planet = this.planets[planetId]
    if (!planet || planet.owner !== OWNER.player) return
    planet.activeType = typeId
    planet.activeTier = Math.max(1, Math.min(4, tier ?? this.tierFor(OWNER.player, typeId)))
    planet.manual = true
  }

  /** 应用玩家构筑（机型阶数与道具），影响之后出厂的飞船 */
  setLoadout(mods: LoadoutMods, tiers: Partial<Record<UnitTypeId, number>> = {}): void {
    this.mods = mods
    this.rosterTiers = tiers
    this.prodCache.clear()
  }

  /** 给敌方也套一套构筑：红方同样从自己的商店获得道具与机型阶数 */
  setEnemyLoadout(
    mods: LoadoutMods,
    tiers: Partial<Record<UnitTypeId, number>> = {},
  ): void {
    this.enemyMods = mods
    this.enemyRosterTiers = tiers
    this.prodCache.clear()
  }

  /** 某颗星当前生产机型的产能倍率：基础机型产能 × 道具与软上限 */
  private prodOf(planet: Planet): number {
    if (planet.owner === OWNER.neutral) return 1
    const mods = planet.owner === OWNER.player ? this.mods : this.enemyMods
    const tier = Math.max(1, planet.activeTier ?? this.tierFor(planet.owner, planet.activeType))
    const key = `${planet.owner}:${planet.activeType}:${tier}`
    let prod = this.prodCache.get(key)
    if (prod === undefined) {
      prod = resolveStats(planet.activeType, tier, mods).prod
      this.prodCache.set(key, prod)
    }
    return prod
  }

  /** 某颗星当前的有效驻军上限：双方各自吃自己的上限道具 */
  garrisonCapOf(planet: Planet): number {
    if (planet.owner === OWNER.player) return planet.garrisonCap + this.mods.garrisonCap
    if (planet.owner === OWNER.enemy) return planet.garrisonCap + this.enemyMods.garrisonCap
    return planet.garrisonCap
  }

  /**
   * 开局清点：上一局返航/占领堆积的驻军可能超过上限，
   * 开战时一次性裁掉多余部队，让每局都从上限以内的兵力起步。
   * 只在战斗开始时调用；战斗中落地的返航舰船仍照常回补。
   */
  clampStartingGarrisons(): void {
    for (const planet of this.planets) trimGarrison(planet, this.garrisonCapOf(planet))
  }

  /** 玩家某机型的当前阶数；红方按自己编队的阶数，默认 1 阶 */
  private tierFor(owner: Owner, typeId: UnitTypeId): number {
    if (owner === OWNER.player) return this.rosterTiers[typeId] ?? 1
    if (owner === OWNER.enemy) return this.enemyRosterTiers[typeId] ?? 1
    return 1
  }

  // ---------------------------------------------------------------- 敌方 AI

  private stepAI(dt: number): void {
    if (!this.aiEnabled) return
    this.aiTimer -= dt
    if (this.recallCooldown > 0) this.recallCooldown -= dt
    if (this.aiTimer > 0) return
    // 每个决策间隔只做一个决策：增援 / 反打 / 一条进攻线
    this.aiTimer = this.contactMode ? Math.max(2, this.aiInterval) : this.aiInterval

    const tier = this.aiTier
    const profile = this.contactMode ? CONTACT_PROFILE : (AI_PROFILES[tier] as AiProfile)

    // T3 会拆自己的线，把在途兵力收回受攻的星
    if (tier >= 3) this.tryRecallLane()

    // 增援线只在该星还虚弱时保留，恢复或源头被抽干就撤掉
    this.pruneReinforceLanes(profile)

    const actions = this.collectAiActions(profile)
    let best: { action: AiAction; score: number; batch: number } | null = null
    for (const action of actions) {
      const scored = scoreAiAction(action.input)
      if (!best || scored.score > best.score) {
        best = { action, score: scored.score, batch: scored.batch }
      }
    }
    if (!best || best.score <= 0) return

    const from = this.planets[best.action.from]
    if (!from) return
    const available = Math.max(0, garrisonCount(from) - profile.reserve)
    if (available < 1) return
    const batch = Math.max(1, Math.min(best.batch, available))
    const lane = this.addLaneFor(OWNER.enemy, from.id, best.action.to, batch)
    if (lane && best.action.kind === 'reinforce') {
      if (lane.a === from.id) lane.autoAB = true
      else lane.autoBA = true
    }
  }

  /** 收集当前所有可执行的 AI 候选行动，交给评分竞价 */
  private collectAiActions(profile: AiProfile): AiAction[] {
    const actions: AiAction[] = []
    for (const from of this.planets) {
      if (from.owner !== OWNER.enemy) continue
      const sourceGarrison = garrisonCount(from)
      if (sourceGarrison < profile.reserve + 2) continue
      const sourceHasOutgoing = this.hasLaneFrom(from.id, OWNER.enemy)

      for (const to of this.neighborsOf(from.id)) {
        // 同一对星球只有一条线，已有同向线就不再作为新行动
        if (this.enemyLaneBetween(from.id, to.id)) continue
        let kind: AiActionKind
        let threatened = false
        if (to.owner === OWNER.enemy) {
          // 接触期不抢增援预算，只让本地生产守住
          if (this.contactMode) continue
          threatened = this.isThreatened(to)
          if (!threatened) continue
          // 守军已经比较充裕时不再抢增援预算，把行动让给进攻/占领
          if (garrisonCount(to) >= profile.reserve + profile.batch * 3) continue
          kind = 'reinforce'
        } else if (to.owner === OWNER.player) {
          // 接触期只守家，不主动进攻玩家
          if (this.contactMode) continue
          kind = 'attack'
        } else {
          kind = 'capture'
        }

        const targetGarrison = garrisonCount(to)
        const zone = this.zones[to.id]
        const ownAdjacency = this.neighborsOf(to.id).filter(
          (planet) => planet.owner === OWNER.enemy,
        ).length
        const value = to.home
          ? 0.6
          : to.gold
            ? 0.5
            : to.resource
              ? 0.25
              : to.owner === OWNER.player
                ? 0.25
                : 0
        const input: AiActionInput = {
          kind,
          distance: distance(from.x, from.y, to.x, to.y),
          sourceGarrison,
          targetGarrison,
          reserve: profile.reserve,
          ownAdjacency,
          targetThreatened: threatened,
          targetHasIncoming: this.hasIncomingAttack(to.id, OWNER.enemy),
          sourceHasOutgoing,
          duplicate: false,
          value,
          attackPressure: zone ? (zone.occupancy[OWNER.player] ?? 0) : 0,
        }
        actions.push({ from: from.id, to: to.id, kind, input })
      }
    }
    return actions
  }

  /** 自家星是否正被玩家攻击 */
  private isThreatened(planet: Planet): boolean {
    const zone = this.zones[planet.id]
    return (
      (zone && (zone.occupancy[OWNER.player] ?? 0) > 0) ||
      this.hasIncomingAttack(planet.id, OWNER.enemy)
    )
  }

  /** 是否已有敌方从 from 指向 to 的同向线 */
  private enemyLaneBetween(from: number, to: number): boolean {
    return this.lanes.some(
      (lane) =>
        lane.alive &&
        ((lane.a === from && lane.b === to && lane.ownerAB === OWNER.enemy) ||
          (lane.a === to && lane.b === from && lane.ownerBA === OWNER.enemy)),
    )
  }

  /** 增援线只在目标仍虚弱、且源头还有余力时保留 */
  private pruneReinforceLanes(profile: AiProfile): void {
    for (const lane of this.lanes) {
      if (!lane.alive) continue
      const dirAB = lane.ownerAB === OWNER.enemy && lane.autoAB
      const dirBA = lane.ownerBA === OWNER.enemy && lane.autoBA
      if (!dirAB && !dirBA) continue

      const from = this.planets[dirAB ? lane.a : lane.b]
      const to = this.planets[dirAB ? lane.b : lane.a]
      if (!from || !to) continue

      const targetSafe = to.owner !== OWNER.enemy || garrisonCount(to) >= profile.reserve
      const sourceDry = garrisonCount(from) < profile.batch * 2
      if (targetSafe || sourceDry) this.stopAutoFlow(lane, dirBA)
    }
  }

  /** T3：自家星受攻且驻军不足时，把在途兵力召回 */
  private tryRecallLane(): void {
    if (this.recallCooldown > 0) return
    for (const lane of this.lanes) {
      if (!lane.alive || lane.inFlight <= 0) continue
      const from =
        lane.ownerAB === OWNER.enemy ? lane.a : lane.ownerBA === OWNER.enemy ? lane.b : -1
      if (from < 0) continue
      const planet = this.planets[from]
      if (!planet || planet.owner !== OWNER.enemy) continue
      // 只有进攻中立星的线可以撤；与玩家交战的线必须打出结果
      const to = lane.ownerAB === OWNER.enemy ? lane.b : lane.a
      const target = this.planets[to]
      if (!target || target.owner !== OWNER.neutral) continue
      if (!this.hasIncomingAttack(from, OWNER.enemy)) continue
      if (garrisonCount(planet) >= 10) continue

      this.recallLane(lane, OWNER.enemy)
      this.recallCooldown = 4
      return
    }
  }

  /** 拆掉一条自己的线，在途舰船掉头回源星（兵力回收，不凭空消失） */
  private recallLane(lane: Lane, owner: Owner): void {
    let recalled = 0
    for (const ship of this.ships) {
      if (!ship.alive || ship.laneId !== lane.id || ship.owner !== owner) continue
      this.beginReturn(ship)
      recalled += 1
    }
    if (recalled > 0) this.destroyLane(lane)
  }

  private hasLaneFrom(planetId: number, owner: Owner): boolean {
    for (const lane of this.lanes) {
      if (!lane.alive) continue
      if (lane.a === planetId && lane.ownerAB === owner) return true
      if (lane.b === planetId && lane.ownerBA === owner) return true
    }
    return false
  }

  private hasIncomingAttack(planetId: number, owner: Owner): boolean {
    for (const lane of this.lanes) {
      if (!lane.alive) continue
      if (lane.b === planetId && lane.ownerAB !== null && lane.ownerAB !== owner) return true
      if (lane.a === planetId && lane.ownerBA !== null && lane.ownerBA !== owner) return true
    }
    return false
  }

  // ---------------------------------------------------------------- 战场上下文

  private updateZoneContext(): void {
    for (const zone of this.zones) {
      for (let owner = 0; owner < 3; owner++) {
        const centroid = zone.centroids[owner]
        if (!centroid) continue
        centroid.x = 0
        centroid.y = 0
        centroid.count = 0
      }
      for (const id of zone.ships) {
        const ship = this.ships[id]
        if (!ship || !ship.alive) continue
        const centroid = zone.centroids[ship.owner]
        if (!centroid) continue
        centroid.x += ship.x
        centroid.y += ship.y
        centroid.count += 1
      }
      for (const centroid of zone.centroids) {
        if (centroid.count > 0) {
          centroid.x /= centroid.count
          centroid.y /= centroid.count
        }
      }
    }

    // 清场后丢弃回巢余数（不保留不足一个母体的零头）
    const returning = new Set<number>()
    for (const ship of this.ships) {
      if (ship.alive && ship.state === 'return') returning.add(ship.originPlanet)
    }
    for (const zone of this.zones) {
      const planet = this.planets[zone.planetId]
      if (planet && zone.clearSince > 5 && !returning.has(planet.id)) {
        planet.swarmReturnBuffer = 0
      }

      // 只要还有敌对管线或圈内敌军，守军就必须留在场上布防
      const foeOwner: Owner = planet?.owner === OWNER.player ? OWNER.enemy : OWNER.player
      zone.threatened = planet
        ? this.hasIncomingAttack(zone.planetId, planet.owner) ||
          (zone.occupancy[foeOwner] ?? 0) > 0
        : false
    }
  }

  private updateWaypoints(): void {
    for (const ship of this.ships) {
      if (!ship.alive || ship.state !== 'travel') continue
      const planet = this.planets[ship.targetPlanet]
      if (!planet) continue
      const zone = this.zones[planet.id]
      const foeOwner = ship.owner === OWNER.player ? OWNER.enemy : OWNER.player
      const foe = zone ? (zone.centroids[foeOwner] ?? null) : null
      const waypoint = computeWaypoint(ship, planet, foe, () => this.rng.float())
      ship.waypointX = waypoint.x
      ship.waypointY = waypoint.y
    }
  }

  // ---------------------------------------------------------------- 生产

  /** 当前拥有的资源星给出的全军加成（易主后自动重算） */
  private resourceBonus(owner: Owner): {
    hp: number
    atk: number
    speed: number
    atkCd: number
    prod: number
  } {
    const bonus = { hp: 0, atk: 0, speed: 0, atkCd: 0, prod: 0 }
    for (const planet of this.planets) {
      if (planet.owner !== owner || !planet.resource) continue
      const def = RESOURCES[planet.resource]
      if (def.stat === 'hp') bonus.hp += def.value
      else if (def.stat === 'atk') bonus.atk += def.value
      else if (def.stat === 'speed') bonus.speed += def.value
      else if (def.stat === 'atkCd') bonus.atkCd += def.value
      else if (def.stat === 'prod') bonus.prod += def.value
    }
    return bonus
  }

  private stepProduction(dt: number): void {
    const prodBonus = [this.resourceBonus(OWNER.player).prod, this.resourceBonus(OWNER.enemy).prod]
    for (const planet of this.planets) {
      if (planet.owner === OWNER.neutral) continue
      if (this.time < planet.frozenUntil) {
        planet.prodAcc = 0
        continue
      }
      // 资源星属于谁，谁就吃到产能加成；易主后立即失效
      const bonus = prodBonus[planet.owner] ?? 0
      const cap = this.garrisonCapOf(planet)
      // 首战接触模式：红方不把每颗星都堆满，给新手留下能打下来的窗口
      const limit =
        this.contactMode && planet.owner === OWNER.enemy
          ? Math.min(cap, CONTACT_GARRISON_CAP)
          : cap
      let count = garrisonCount(planet)
      if (count >= limit) {
        planet.prodAcc = 0
        continue
      }
      planet.prodAcc += planet.baseProd * this.prodOf(planet) * (1 + bonus) * dt
      const tier = Math.max(1, planet.activeTier ?? this.tierFor(planet.owner, planet.activeType))
      while (planet.prodAcc >= 1 && count < limit) {
        planet.prodAcc -= 1
        addUnit(planet, planet.activeType, tier)
        count += 1
      }
    }
  }

  // ---------------------------------------------------------------- 自动防御

  private stepAutoDefense(dt: number): void {
    for (const zone of this.zones) {
      const planet = this.planets[zone.planetId]
      if (!planet || planet.owner === OWNER.neutral) continue
      const owner = planet.owner
      const foeOwner: Owner = owner === OWNER.player ? OWNER.enemy : OWNER.player

      if (zone.occupancy[foeOwner] <= 0 || garrisonCount(planet) <= 0) {
        zone.defenseAcc = 0
        continue
      }
      if (this.time < planet.frozenUntil) continue

      // 守军只维持"刚好顶住来袭规模"的倍数，不能堆满整个战场。
      // 否则防守方一轮爆兵就把战场塞成一堵墙，进攻方永远进不来。
      const enemyCount = zone.occupancy[foeOwner] ?? 0
      const desired = Math.min(this.cap, Math.ceil(enemyCount * DEFENSE_RATIO))
      if ((zone.occupancy[owner] ?? 0) >= desired) {
        zone.defenseAcc = 0
        continue
      }

      zone.defenseAcc += AUTO_DEFENSE_RATE * dt
      while (zone.defenseAcc >= 1) {
        if ((zone.occupancy[owner] ?? 0) >= desired) break
        if (garrisonCount(planet) <= 0) break
        const unit = this.takeDefender(planet)
        if (!unit) break
        zone.defenseAcc -= 1

        // 朝敌群方向出港，形成面朝威胁的一侧阵面，而不是随机撒在星球四周
        const foeCentroid = zone.centroids[foeOwner]
        const baseAngle =
          foeCentroid && foeCentroid.count > 0
            ? Math.atan2(foeCentroid.y - planet.y, foeCentroid.x - planet.x)
            : this.rng.range(0, Math.PI * 2)
        const angle = baseAngle + this.rng.range(-0.5, 0.5)
        const ship = this.spawnShip(
          owner,
          unit.typeId,
          unit.tier,
          planet.x + Math.cos(angle) * (planet.r + 10),
          planet.y + Math.sin(angle) * (planet.r + 10),
          planet.id,
          planet.id,
          -1,
        )
        if (!ship) break
        // 防御出港朝向威胁方向，而不是朝向母星内圈
        ship.heading = angle
        ship.state = 'fight'
        ship.departed = true
        ship.zoneId = zone.planetId
        zone.ships.push(ship.id)
        zone.occupancy[owner] += 1
      }
    }
  }

  /** 按 数量 × 防御价值 加权抽一个守军 */
  private takeDefender(planet: Planet): { typeId: UnitTypeId; tier: number } | null {
    let total = 0
    for (const stack of planet.stacks) total += stack.count * UNITS[stack.typeId].defenseValue
    if (total <= 0) return null

    let roll = this.rng.range(0, total)
    for (const stack of planet.stacks) {
      roll -= stack.count * UNITS[stack.typeId].defenseValue
      if (roll <= 0) {
        stack.count -= 1
        if (stack.count <= 0) {
          const index = planet.stacks.indexOf(stack)
          if (index >= 0) planet.stacks.splice(index, 1)
        } else {
          stack.topHp = Math.round(resolveUnitStats(stack.typeId, stack.tier).hp * FP)
        }
        return { typeId: stack.typeId, tier: stack.tier }
      }
    }
    return null
  }

  // ---------------------------------------------------------------- 反击

  /**
   * 自动反击：敌方管线指向我方星球、我方战场已清空且驻军充裕时，
   * 沿同一条走廊开反向输送，把兵打到对面源头，避免"1 点驻军永远牵制 200 守军"。
   * 只对玩家生效；自动开出来的方向在对面安全或驻军不足时撤销。
   */
  private stepCounterAttack(): void {
    for (const lane of this.lanes) {
      if (!lane.alive) continue
      const a = this.planets[lane.a]
      const b = this.planets[lane.b]
      if (!a || !b) continue

      if (lane.autoBA && !this.counterStillWorth(b, a)) this.stopAutoFlow(lane, true)
      if (lane.autoAB && !this.counterStillWorth(a, b)) this.stopAutoFlow(lane, false)
      if (!lane.alive) continue

      // 敌方从 a 打向 b，b 是我的星球：从 b 反推 a
      if (lane.ownerAB === OWNER.enemy && lane.ownerBA === null && b.owner === OWNER.player) {
        if (this.readyToCounter(b, a)) this.startAutoFlow(lane, true, this.counterBatch(b))
      }
      // 敌方从 b 打向 a，a 是我的星球：从 a 反推 b
      if (lane.ownerBA === OWNER.enemy && lane.ownerAB === null && a.owner === OWNER.player) {
        if (this.readyToCounter(a, b)) this.startAutoFlow(lane, false, this.counterBatch(a))
      }
    }
  }

  private readyToCounter(home: Planet, foe: Planet): boolean {
    if (home.owner !== OWNER.player) return false
    if (foe.owner === OWNER.player) return false
    const zone = this.zones[home.id]
    if (!zone) return false
    if ((zone.occupancy[OWNER.enemy] ?? 0) > 0) return false
    if (zone.clearSince < COUNTER_CLEAR_DELAY) return false
    return garrisonCount(home) >= COUNTER_MIN_GARRISON
  }

  private counterStillWorth(home: Planet, foe: Planet): boolean {
    if (home.owner !== OWNER.player) return false
    if (foe.owner === OWNER.player) return false
    return garrisonCount(home) >= Math.ceil(COUNTER_MIN_GARRISON / 2)
  }

  /** 反击规模跟着守军规模走：兵越多，压出去越狠 */
  private counterBatch(home: Planet): number {
    const garrison = garrisonCount(home)
    if (garrison >= 120) return 3
    if (garrison >= 50) return 2
    return 1
  }

  /** dirBA = true 表示 B→A 方向 */
  private startAutoFlow(lane: Lane, dirBA: boolean, batch: number): void {
    if (dirBA) {
      lane.ownerBA = OWNER.player
      lane.batchBA = batch
      lane.cooldownBA = 0
      lane.autoBA = true
    } else {
      lane.ownerAB = OWNER.player
      lane.batchAB = batch
      lane.cooldownAB = 0
      lane.autoAB = true
    }
    lane.width = laneWidth(lane.batchAB, lane.batchBA)
  }

  private stopAutoFlow(lane: Lane, dirBA: boolean): void {
    if (dirBA) {
      lane.ownerBA = null
      lane.batchBA = 1
      lane.autoBA = false
    } else {
      lane.ownerAB = null
      lane.batchAB = 1
      lane.autoAB = false
    }
    lane.width = laneWidth(lane.batchAB, lane.batchBA)
    if (lane.ownerAB === null && lane.ownerBA === null) this.destroyLane(lane)
  }

  // ---------------------------------------------------------------- 管线

  private stepLanes(dt: number): void {
    for (const lane of this.lanes) {
      if (!lane.alive) continue
      const a = this.planets[lane.a]
      const b = this.planets[lane.b]

      // 端点易主：该方向停止输送
      if (lane.ownerAB !== null && (!a || a.owner !== lane.ownerAB)) lane.ownerAB = null
      if (lane.ownerBA !== null && (!b || b.owner !== lane.ownerBA)) lane.ownerBA = null

      if (lane.cooldownAB > 0) lane.cooldownAB -= dt
      if (lane.cooldownBA > 0) lane.cooldownBA -= dt

      if (lane.ownerAB !== null && a && b && lane.cooldownAB <= 0) {
        lane.cooldownAB = LANE_INTERVAL
        this.tryEmit(lane, a, b, lane.ownerAB, lane.batchAB)
      }
      if (lane.ownerBA !== null && a && b && lane.cooldownBA <= 0) {
        lane.cooldownBA = LANE_INTERVAL
        this.tryEmit(lane, b, a, lane.ownerBA, lane.batchBA)
      }

      if (lane.ownerAB === null && lane.ownerBA === null) this.destroyLane(lane)
    }
  }

  private tryEmit(lane: Lane, source: Planet, target: Planet, owner: Owner, batch: number): void {
    const zone = this.zones[target.id]
    if (zone && (zone.occupancy[owner] ?? 0) >= this.cap) return

    const room = lane.capacity - lane.inFlight
    if (room <= 0) return

    const available = garrisonCount(source)
    const count = Math.min(batch, room, available)
    if (count <= 0) return

    const units = takeUnits(source, count, this.rng)
    const dx = target.x - source.x
    const dy = target.y - source.y
    const len = Math.hypot(dx, dy) || 1
    const nx = dx / len
    const ny = dy / len
    const halfWidth = Math.max(8, lane.width / 2 - 6)

    for (let i = 0; i < units.length; i++) {
      const unit = units[i] as { typeId: UnitTypeId; tier: number }
      // 沿走廊排开，横向铺满走廊宽度——不再是细线上的一串点
      const along = source.r + 6 + i * 20
      const spread = units.length > 1 ? i / (units.length - 1) - 0.5 : 0
      const lateral = spread * halfWidth * 1.6 + this.rng.range(-3, 3)
      const ship = this.spawnShip(
        owner,
        unit.typeId,
        unit.tier,
        source.x + nx * along - ny * lateral,
        source.y + ny * along + nx * lateral,
        target.id,
        source.id,
        lane.id,
      )
      if (!ship) break
      lane.inFlight += 1
    }
  }

  /** 反拖管线时，把正在驶向旧终点的己方舰船掉头，改为驶向新终点 */
  private reverseLaneShips(lane: Lane, owner: Owner, from: number, to: number): void {
    const destination = this.planets[to]
    if (!destination) return
    for (const ship of this.ships) {
      if (!ship.alive || ship.laneId !== lane.id || ship.owner !== owner) continue
      if (ship.targetPlanet !== from) continue
      this.leaveZone(ship)
      ship.targetPlanet = to
      ship.originPlanet = from
      ship.state = 'travel'
      ship.targetShip = -1
      ship.departed = true
      ship.waypointX = destination.x
      ship.waypointY = destination.y
    }
  }

  private destroyLane(lane: Lane): void {
    if (!lane.alive) return
    lane.alive = false
    lane.inFlight = 0
    for (const ship of this.ships) {
      if (ship.alive && ship.laneId === lane.id) this.beginReturn(ship)
    }
    this.events.push({ kind: 'laneRemoved', laneId: lane.id })
  }

  // ---------------------------------------------------------------- 飞船

  private stepShips(dt: number): void {
    for (const zone of this.zones) {
      const hostile = (zone.occupancy[0] ?? 0) > 0 && (zone.occupancy[1] ?? 0) > 0
      zone.clearSince = hostile ? 0 : zone.clearSince + dt
    }

    // 减速到期就恢复原速，避免效果永久挂着
    for (const ship of this.ships) {
      if (!ship.alive) continue
      if (ship.slowFactor < 1 && this.time >= ship.slowUntil) ship.slowFactor = 1
    }

    this.applyTransitForces()

    for (const ship of this.ships) {
      if (!ship.alive) continue
      if (ship.state === 'travel') {
        this.moveTravel(ship, dt)
        this.clampToLane(ship)
      } else if (ship.state === 'fight') this.updateFight(ship, dt)
      else if (ship.state === 'return') this.moveReturn(ship, dt)
    }
    this.applySeparation()
  }

  /**
   * 行军途中的排斥与排队：
   * 同阵营飞船在管线上互相挤开，后方的船跟前车太近时减速——
   * 这样一条管线看起来是一条流动的队列，而不是一坨叠在一起的点。
   */
  private applyTransitForces(): void {
    const travelers = this.travelList
    travelers.length = 0

    for (const ship of this.ships) {
      if (!ship.alive) continue
      this.transitFactor[ship.id] = 1
      if (ship.state === 'travel') travelers.push(ship)
    }

    for (let i = 0; i < travelers.length; i++) {
      const a = travelers[i] as Ship
      for (let j = i + 1; j < travelers.length; j++) {
        const b = travelers[j] as Ship
        if (a.owner !== b.owner) continue

        const dx = b.x - a.x
        const dy = b.y - a.y
        const d2 = dx * dx + dy * dy
        if (d2 > 900 || d2 === 0) continue

        const dist = Math.sqrt(d2)
        const nx = dx / dist
        const ny = dy / dist

        // `proj` 判断谁在谁前面（沿 a 的行进方向）
        const speedRef = Math.hypot(a.vx, a.vy) || 1
        const proj = dx * (a.vx / speedRef) + dy * (a.vy / speedRef)

        // 横向挤开
        if (dist < 20) {
          const push = (20 - dist) * 0.3
          a.x -= nx * push
          a.y -= ny * push
          b.x += nx * push
          b.y += ny * push
        }

        // 速度更快的船被前方的慢船挡住时才减速（同速编队互不影响）
        const speedA = Math.hypot(a.vx, a.vy)
        const speedB = Math.hypot(b.vx, b.vy)
        const aheadIsB = proj > 0
        const faster = aheadIsB ? speedA : speedB
        const slower = aheadIsB ? speedB : speedA

        if (faster > slower * 1.05 && dist < 26) {
          const target = Math.max(0.25, (slower * 0.92) / (faster || 1))
          if (aheadIsB) {
            this.transitFactor[a.id] = Math.min(this.transitFactor[a.id] ?? 1, target)
          } else {
            this.transitFactor[b.id] = Math.min(this.transitFactor[b.id] ?? 1, target)
          }
        }
      }
    }
  }

  private moveTravel(ship: Ship, dt: number): void {
    const target = this.planets[ship.targetPlanet]
    if (!target) {
      this.despawn(ship)
      return
    }

    // 攻击范围内有敌舰就停下先打；没有可打的才继续沿管线移动
    const foe = ship.targetShip >= 0 ? this.ships[ship.targetShip] : null
    if (foe && foe.alive) {
      const foeDist = Math.hypot(foe.x - ship.x, foe.y - ship.y)
      if (foeDist <= ship.attackRange + chargeHitR(foe)) {
        this.turnToward(ship, foe.x, foe.y, dt)
        this.brake(ship, dt)
        return
      }
    }

    const dx = ship.waypointX - ship.x
    const dy = ship.waypointY - ship.y
    const dist = Math.hypot(dx, dy)

    if (dist > 3) {
      this.steerTo(
        ship,
        ship.waypointX,
        ship.waypointY,
        dt,
        this.transitFactor[ship.id] ?? 1,
      )
    } else {
      this.brake(ship, dt)
    }

    // 友方目标：飞到星球表面才落地，不在战场边缘直接消失
    const targetPlanet = this.planets[ship.targetPlanet]
    if (
      targetPlanet &&
      targetPlanet.owner === ship.owner &&
      distance(ship.x, ship.y, targetPlanet.x, targetPlanet.y) <= targetPlanet.r + 6
    ) {
      this.landShip(targetPlanet, ship)
      return
    }

    const zoneIndex = zoneIndexAt(this.zones, ship.x, ship.y)

    // 只有"目标星球的战场"才算到达；路过其它战场不参战
    if (!ship.departed) {
      if (zoneIndex === ship.originPlanet) return
      ship.departed = true
      if (zoneIndex !== ship.targetPlanet) return
      this.tryEnter(ship, zoneIndex)
      return
    }

    if (zoneIndex === ship.targetPlanet && zoneIndex !== ship.zoneId) {
      this.tryEnter(ship, zoneIndex)
    }
  }

  private moveReturn(ship: Ship, dt: number): void {
    let planet = this.planets[ship.targetPlanet]
    if (!planet || planet.owner !== ship.owner) {
      const nearest = this.nearestFriendlyPlanet(ship)
      if (!nearest) {
        this.despawn(ship)
        return
      }
      ship.targetPlanet = nearest.id
      planet = nearest
    }

    const dist = distance(ship.x, ship.y, planet.x, planet.y)
    if (dist <= planet.r + 6) {
      this.landShip(planet, ship)
      return
    }

    // 返航途中视野内有敌舰：停下转身还击；敌人离开 1.2× 感知后继续回家
    const enemy = ship.targetShip >= 0 ? this.ships[ship.targetShip] : null
    if (enemy && enemy.alive) {
      const enemyDist = distance(ship.x, ship.y, enemy.x, enemy.y)
      if (enemyDist <= ship.acquireRadius * 1.2) {
        this.turnToward(ship, enemy.x, enemy.y, dt)
        this.brake(ship, dt)
        return
      }
    }

    this.steerTo(ship, planet.x, planet.y, dt)
  }

  /** 最近同阵营星球；没有则返回 null */
  private nearestFriendlyPlanet(ship: Ship): Planet | null {
    let best: Planet | null = null
    let bestDist = Number.POSITIVE_INFINITY
    for (const planet of this.planets) {
      if (planet.owner !== ship.owner) continue
      const dist = distance(ship.x, ship.y, planet.x, planet.y)
      if (dist < bestDist) {
        bestDist = dist
        best = planet
      }
    }
    return best
  }

  /** 在途船进入返航：飞向最近友方星，不凭空消失 */
  private beginReturn(ship: Ship): void {
    const planet = this.nearestFriendlyPlanet(ship)
    if (!planet) {
      this.despawn(ship)
      return
    }
    this.leaveZone(ship)
    ship.state = 'return'
    ship.laneId = -1
    ship.targetPlanet = planet.id
    ship.targetShip = -1
    ship.departed = true
    ship.vx = 0
    ship.vy = 0
  }

  /** 落地：普通舰变回同型驻军；蜂群子体按巢等级聚合 */
  private landShip(planet: Planet, ship: Ship): void {
    if (planet.owner !== ship.owner) {
      this.beginReturn(ship)
      return
    }
    if (ship.gen > 0) {
      this.aggregate(planet, ship)
      return
    }
    addUnit(planet, ship.typeId, ship.tier)
    this.despawn(ship)
  }

  /** 子体回巢：按当前蜂巢等级聚合，不足一个母体的余数在清场后舍弃 */
  private aggregate(planet: Planet, ship: Ship): void {
    const tier = this.hiveTier(planet)
    const need = hiveUnitCost(tier)
    planet.swarmReturnBuffer += 1
    while (planet.swarmReturnBuffer >= need) {
      planet.swarmReturnBuffer -= need
      addUnit(planet, 'drone', tier, 1)
    }
    this.despawn(ship)
  }

  private hiveTier(planet: Planet): number {
    for (const stack of planet.stacks) {
      if (stack.typeId === 'drone') return stack.tier
    }
    return 1
  }

  private tryEnter(ship: Ship, zoneIndex: number): void {
    const zone = this.zones[zoneIndex]
    const planet = this.planets[zone.planetId]
    if (!zone || !planet) return

    if (planet.owner === ship.owner) {
      // 友方星不在战场边缘收编：继续飞到星球表面再落地
      return
    }

    // 敌方或中立战场：限员内入场，否则停在边界排队
    if (zone.occupancy[ship.owner] < this.cap) {
      zone.occupancy[ship.owner] += 1
      zone.ships.push(ship.id)
      ship.zoneId = zoneIndex
      ship.state = 'fight'
      this.releasePipe(ship)
      if (ship.typeId === 'drone' && ship.splitLeft > 0) zone.splitQueue.push(ship.id)
      if (ship.owner !== planet.owner) zone.lastEnemyAt = this.time
    } else {
      ship.zoneId = zoneIndex
      ship.state = 'queued'
      zone.incoming.push(ship.id)
    }
  }

  private updateFight(ship: Ship, dt: number): void {
    const zone = this.zones[ship.zoneId]
    if (!zone) {
      this.despawn(ship)
      return
    }
    const planet = this.planets[zone.planetId]
    if (!planet) return

    // 己方战场刚清空：已经爆开的蜂群沿着来袭管线直接反攻，而不是回巢
    if (
      ship.gen > 0 &&
      planet.owner === ship.owner &&
      zone.clearSince > 0.8 &&
      (zone.occupancy[ship.owner === OWNER.player ? OWNER.enemy : OWNER.player] ?? 0) === 0
    ) {
      const lane = this.counterLaneFor(planet.id, ship.owner)
      if (lane) {
        this.sendToCounter(ship, planet, lane)
        return
      }
    }

    // 己方战场清空 3 秒、且没有敌对管线再指向本星时，场上的己方飞船收回驻军。
    // 只要攻击线还在，守军就留在场上布防——不能打一批就撤、下一批再来。
    if (planet.owner === ship.owner && !zone.threatened && zone.clearSince > 3) {
      addUnit(planet, ship.typeId, ship.tier)
      this.despawn(ship)
      return
    }

    // 蜂群子体：战场清空且不再被威胁时回巢（离场后不再占战场名额）
    if (ship.gen > 0 && ship.originPlanet >= 0 && !zone.threatened && zone.clearSince > 3) {
      ship.state = 'return'
      this.leaveZone(ship)
      return
    }

    // 攻击节拍统一由 updateTargets 推进，这里不再重复扣，否则战场内舰船射速是 2 倍
    // 本星守军：视野里有敌人就追（可以顺着走廊打回去），追太远则回防
    const isHomeGuard = planet.owner === ship.owner && ship.originPlanet === planet.id
    const chaseLimit = ZONE_RADIUS * 2

    const locked = ship.targetShip >= 0 ? this.ships[ship.targetShip] : null
    const enemy = locked && locked.alive ? locked : null

    if (enemy) {
      const fromPlanet = distance(ship.x, ship.y, planet.x, planet.y)
      if (isHomeGuard && fromPlanet > chaseLimit) {
        this.steerTo(ship, planet.x, planet.y, dt)
        return
      }
      // 长射程机型不与目标贴脸：在"我能打到你、你打不到我"的距离上站桩输出。
      // 只有比目标快（或对方正在聚能减速）才做得到，所以速度仍是硬通货。
      const reach = ship.attackRange + chargeHitR(enemy)
      if (ship.attackRange >= KITE_MIN_RANGE) {
        const gap = distance(ship.x, ship.y, enemy.x, enemy.y)
        if (gap > reach) {
          this.steerTo(ship, enemy.x, enemy.y, dt)
        } else if (gap < reach - 4 && chargeSpeed(ship) > chargeSpeed(enemy) * 1.05) {
          this.steerAway(ship, enemy, dt)
        } else {
          this.turnToward(ship, enemy.x, enemy.y, dt)
          this.brake(ship, dt)
        }
        return
      }
      this.steerTo(ship, enemy.x, enemy.y, dt)
      return
    }

    // 己方星球没有敌人可打：离得远的先归位，靠近的原地布防——
    // 不能像以前那样不分远近直接冻住，否则守军会永久停在圈外，占领判定一直卡住
    if (planet.owner === ship.owner) {
      const fromPlanet = distance(ship.x, ship.y, planet.x, planet.y)
      if (fromPlanet > planet.r + 24) {
        this.steerTo(ship, planet.x, planet.y, dt)
      } else {
        this.brake(ship, dt)
      }
      return
    }

    const dist = distance(ship.x, ship.y, planet.x, planet.y)
    if (dist <= planet.r + ship.attackRange && this.inFiringArc(ship, planet.x, planet.y)) {
      if (ship.atkTimer <= 0) {
        ship.atkTimer = ship.atkCd
        this.pending.push({
          kind: 'planet',
          target: planet.id,
          damage: ship.atk * PLANET_DAMAGE_MULT,
          crit: ship.crit,
          owner: ship.owner,
          typeId: ship.typeId,
          attackerId: ship.id,
          x: ship.x,
          y: ship.y,
          dist: Number.POSITIVE_INFINITY,
        })
        if (ship.typeId === 'jammer' && planet.owner !== ship.owner) {
          planet.frozenUntil = Math.min(this.time + 6, Math.max(planet.frozenUntil, this.time + 2))
        }
      }
    }

    // 俯冲：持续压向星球；飞过头后靠惯性与转向再转回来做下一次攻击 run
    this.steerTo(ship, planet.x, planet.y, dt)
  }

  /** 从本星出发、对端仍属于敌方的管线（用于防御成功后的反攻） */
  private counterLaneFor(planetId: number, owner: Owner): Lane | null {
    for (const lane of this.lanes) {
      if (!lane.alive) continue
      let otherId = -1
      if (lane.a === planetId) otherId = lane.b
      else if (lane.b === planetId) otherId = lane.a
      else continue
      const other = this.planets[otherId]
      if (!other || other.owner === owner) continue
      return lane
    }
    return null
  }

  /** 把战场里的蜂群子体送回走廊，朝管线另一端反攻 */
  private sendToCounter(ship: Ship, planet: Planet, lane: Lane): void {
    const otherId = lane.a === planet.id ? lane.b : lane.a
    const target = this.planets[otherId]
    if (!target) return

    this.leaveZone(ship)
    ship.state = 'travel'
    ship.laneId = lane.id
    ship.targetPlanet = otherId
    ship.originPlanet = planet.id
    ship.targetShip = -1
    ship.departed = true
    ship.vx = 0
    ship.vy = 0
    ship.waypointX = target.x
    ship.waypointY = target.y
    lane.inFlight += 1
  }

  /** 把朝向转向目标点；只转，不位移 */
  private turnToward(ship: Ship, tx: number, ty: number, dt: number): void {
    const dx = tx - ship.x
    const dy = ty - ship.y
    if (Math.abs(dx) < 0.001 && Math.abs(dy) < 0.001) return
    const desired = Math.atan2(dy, dx)
    ship.heading = rotateTowards(ship.heading, desired, Math.max(0.1, ship.turnRate) * dt)
  }

  /** 减速到停，保留朝向；用于站桩输出与排队 */
  private brake(ship: Ship, dt: number): void {
    const maxDelta = Math.max(1, ship.accel) * dt
    const speed = Math.hypot(ship.vx, ship.vy)
    if (speed <= maxDelta) {
      ship.vx = 0
      ship.vy = 0
    } else {
      const scale = (speed - maxDelta) / speed
      ship.vx *= scale
      ship.vy *= scale
    }
    ship.x += ship.vx * dt
    ship.y += ship.vy * dt
  }

  /**
   * 朝目标加速：先按转向速率转头，再沿机头方向推进。
   * 目标在背后时推力为 0，飞船只会在惯性里减速、转身，然后重新加速。
   */
  private steerTo(ship: Ship, tx: number, ty: number, dt: number, speedScale = 1): void {
    const dx = tx - ship.x
    const dy = ty - ship.y
    if (Math.abs(dx) < 0.001 && Math.abs(dy) < 0.001) {
      this.brake(ship, dt)
      return
    }
    const desired = Math.atan2(dy, dx)
    ship.heading = rotateTowards(ship.heading, desired, Math.max(0.1, ship.turnRate) * dt)

    const diff = Math.abs(angleDiff(desired, ship.heading))
    const thrust = Math.max(0, Math.cos(diff))
    const speed = chargeSpeed(ship) * speedScale * thrust
    const desiredVx = Math.cos(ship.heading) * speed
    const desiredVy = Math.sin(ship.heading) * speed
    const maxDelta = Math.max(1, ship.accel) * dt
    ship.vx = approach(ship.vx, desiredVx, maxDelta)
    ship.vy = approach(ship.vy, desiredVy, maxDelta)
    ship.x += ship.vx * dt
    ship.y += ship.vy * dt
  }

  /** 远离目标：长射程单位把距离拉回自己的射击带，不冲进对方射程 */
  private steerAway(ship: Ship, target: Ship, dt: number): void {
    const dx = ship.x - target.x
    const dy = ship.y - target.y
    const desired = Math.atan2(dy, dx)
    ship.heading = rotateTowards(ship.heading, desired, Math.max(0.1, ship.turnRate) * dt)

    const diff = Math.abs(angleDiff(desired, ship.heading))
    const thrust = Math.max(0, Math.cos(diff))
    const speed = chargeSpeed(ship) * thrust
    const desiredVx = Math.cos(ship.heading) * speed
    const desiredVy = Math.sin(ship.heading) * speed
    const maxDelta = Math.max(1, ship.accel) * dt
    ship.vx = approach(ship.vx, desiredVx, maxDelta)
    ship.vy = approach(ship.vy, desiredVy, maxDelta)
    ship.x += ship.vx * dt
    ship.y += ship.vy * dt
  }

  /** 目标方向是否在射界内 */
  private inFiringArc(ship: Ship, x: number, y: number): boolean {
    if (ship.firingArc >= Math.PI) return true
    const dx = x - ship.x
    const dy = y - ship.y
    if (Math.abs(dx) < 0.001 && Math.abs(dy) < 0.001) return true
    return withinArc(ship.heading, Math.atan2(dy, dx), ship.firingArc)
  }

  // ---------------------------------------------------------------- 蜂群分裂

  /**
   * 分裂前摇：母体察觉敌人后必须攒够准备时间，才能真的裂变。
   *
   * 这段时间里它不能分裂、移动迟缓、命中体积变大——就是一坨会走路的活靶子。
   * 射程够远的机型可以在这段窗口里把它点掉：母体一死，整串分裂链断掉。
   */
  private stepSplitCharge(dt: number): void {
    for (const ship of this.ships) {
      if (!ship.alive || ship.splitLeft <= 0) continue
      const target = ship.targetShip >= 0 ? this.ships[ship.targetShip] : null
      if (!target || !target.alive) {
        // 视野里没有敌人：不进入前摇，保留"开进空星立刻扩张"的产能特性
        ship.splitArmed = false
        ship.splitCharge = 0
        continue
      }
      ship.splitArmed = true
      if (ship.splitCharge < SPLIT_CHARGE) {
        ship.splitCharge = Math.min(SPLIT_CHARGE, ship.splitCharge + dt)
      }
    }
  }

  private stepSplit(dt: number): void {
    for (const zone of this.zones) {
      if (zone.splitQueue.length === 0) continue
      zone.splitTimer -= dt
      if (zone.splitTimer > 0) continue
      zone.splitTimer = 0.2

      // 只有攒够准备时间的母体才允许裂变；没攒够的留在队列里继续等
      for (let i = 0; i < zone.splitQueue.length; i++) {
        const mother = this.ships[zone.splitQueue[i] as number]
        if (!mother || !mother.alive) {
          zone.splitQueue.splice(i, 1)
          i -= 1
          continue
        }
        if (!canSplit(mother)) continue
        zone.splitQueue.splice(i, 1)
        this.performSplit(mother, zone)
        break
      }
    }
  }

  private performSplit(mother: Ship, zone: Zone): void {
    if (mother.splitLeft <= 0) return
    if (!canSplit(mother)) return
    // 至少有 1 个空位才允许整批分裂，溢出部分允许短暂超限
    if ((zone.occupancy[mother.owner] ?? 0) >= this.cap) {
      zone.splitQueue.push(mother.id)
      return
    }

    const owner = mother.owner
    const tier = mother.tier
    const origin = mother.originPlanet
    const splitLeft = mother.splitLeft - 1
    const x = mother.x
    const y = mother.y
    const motherHp = mother.hp
    const motherAtk = mother.atk

    this.despawn(mother)

    for (let i = 0; i < SPLIT_BASE; i++) {
      const angle = (Math.PI * 2 * i) / SPLIT_BASE + this.rng.range(0, 0.6)
      const child = this.spawnChild(
        owner,
        tier,
        x + Math.cos(angle) * 6,
        y + Math.sin(angle) * 6,
        origin,
        splitLeft,
        motherHp,
        motherAtk,
        mother.gen + 1,
        zone,
      )
      if (!child) break
      zone.occupancy[owner] = (zone.occupancy[owner] ?? 0) + 1
      zone.ships.push(child.id)
    }
  }

  private spawnChild(
    owner: Owner,
    tier: number,
    x: number,
    y: number,
    origin: number,
    splitLeft: number,
    motherHp: number,
    motherAtk: number,
    gen: number,
    zone: Zone,
  ): Ship | null {
    const index = this.acquireSlot()
    if (index < 0) return null
    const ship = this.ships[index]
    if (!ship) return null

    const hp = childHp(motherHp, gen)

    ship.id = index
    ship.alive = true
    ship.owner = owner
    ship.typeId = 'drone'
    ship.tier = tier
    ship.gen = gen
    ship.x = x
    ship.y = y
    ship.vx = 0
    ship.vy = 0
    ship.hp = hp
    ship.maxHp = hp
    ship.atk = childAtk(motherAtk, gen)
    ship.atkCd = 1
    ship.atkTimer = this.rng.range(0, 1)
    ship.armor = 0
    ship.shield = 0
    ship.crit = 0
    ship.hitR = 3
    ship.speed = DRONE_CHILD_SPEED
    ship.attackRange = DRONE_CHILD_RANGE
    ship.acquireRadius = DRONE_CHILD_ACQUIRE
    ship.pierce = 0
    ship.splash = 0
    ship.slow = 0
    ship.disable = 0
    ship.capture = 0
    ship.slowUntil = 0
    ship.slowFactor = 1
    ship.zoneId = zone.planetId
    ship.laneId = -1
    const homePlanet = this.planets[zone.planetId]
    ship.heading = homePlanet ? Math.atan2(homePlanet.y - y, homePlanet.x - x) : 0
    ship.turnRate = DRONE_TURN
    ship.accel = DRONE_ACCEL
    ship.firingArc = DRONE_ARC
    ship.state = 'fight'
    ship.targetPlanet = origin
    ship.originPlanet = origin
    ship.departed = true
    ship.behaviorId = 'swarm'
    ship.splitLeft = splitLeft
    ship.splitCharge = 0
    ship.splitArmed = false
    ship.waypointX = x
    ship.waypointY = y

    this.recordSpawn(owner, 'drone', { armor: 0, range: DRONE_CHILD_RANGE })
    if (splitLeft > 0) zone.splitQueue.push(ship.id)
    return ship
  }

  /**
   * 走廊内交战：行军中的蜂群只要自己的攻击范围内出现敌舰，就当场分裂。
   * 不再等进入战场圈——被敌舰咬住时不能干等着挨打。
   */
  private stepFieldSplit(dt: number): void {
    this.fieldSplitTimer -= dt
    if (this.fieldSplitTimer > 0) return

    for (const ship of this.ships) {
      if (!ship.alive) continue
      if (ship.state !== 'travel' || ship.splitLeft <= 0) continue
      if (!canSplit(ship)) continue
      const target = ship.targetShip >= 0 ? this.ships[ship.targetShip] : null
      if (!target || !target.alive) continue
      const dist = Math.hypot(target.x - ship.x, target.y - ship.y)
      if (dist > ship.attackRange + chargeHitR(target)) continue

      this.fieldSplitTimer = 0.1
      this.splitTraveler(ship)
      return
    }
  }

  /** 行军中的母体原地分裂：子体继承航线和目标，继续压向敌星 */
  private splitTraveler(mother: Ship): void {
    const owner = mother.owner
    const tier = mother.tier
    const x = mother.x
    const y = mother.y
    const origin = mother.originPlanet
    const target = mother.targetPlanet
    const laneId = mother.laneId
    const splitLeft = mother.splitLeft - 1
    const motherHp = mother.hp
    const motherAtk = mother.atk

    this.despawn(mother)

    for (let i = 0; i < SPLIT_BASE; i++) {
      const angle = (Math.PI * 2 * i) / SPLIT_BASE + this.rng.range(0, 0.6)
      const child = this.spawnTravelChild(
        owner,
        tier,
        x + Math.cos(angle) * 6,
        y + Math.sin(angle) * 6,
        origin,
        target,
        laneId,
        splitLeft,
        motherHp,
        motherAtk,
        mother.gen + 1,
      )
      if (!child) break
      const lane =
        laneId >= 0 ? this.lanes.find((item) => item.id === laneId && item.alive) : undefined
      if (lane) lane.inFlight += 1
    }
  }

  private spawnTravelChild(
    owner: Owner,
    tier: number,
    x: number,
    y: number,
    origin: number,
    target: number,
    laneId: number,
    splitLeft: number,
    motherHp: number,
    motherAtk: number,
    gen: number,
  ): Ship | null {
    const index = this.acquireSlot()
    if (index < 0) return null
    const ship = this.ships[index]
    if (!ship) return null

    const hp = childHp(motherHp, gen)

    ship.id = index
    ship.alive = true
    ship.owner = owner
    ship.typeId = 'drone'
    ship.tier = tier
    ship.gen = gen
    ship.x = x
    ship.y = y
    ship.vx = 0
    ship.vy = 0
    ship.hp = hp
    ship.maxHp = hp
    ship.atk = childAtk(motherAtk, gen)
    ship.atkCd = 1
    ship.atkTimer = this.rng.range(0, 1)
    ship.armor = 0
    ship.shield = 0
    ship.crit = 0
    ship.hitR = 3
    ship.speed = DRONE_CHILD_SPEED
    ship.attackRange = DRONE_CHILD_RANGE
    ship.acquireRadius = DRONE_CHILD_ACQUIRE
    ship.pierce = 0
    ship.splash = 0
    ship.slow = 0
    ship.disable = 0
    ship.capture = 0
    ship.slowUntil = 0
    ship.slowFactor = 1
    ship.zoneId = -1
    ship.laneId = laneId
    ship.state = 'travel'
    ship.targetPlanet = target
    ship.originPlanet = origin
    ship.departed = true
    ship.behaviorId = 'swarm'
    ship.splitLeft = splitLeft
    ship.splitCharge = 0
    ship.splitArmed = false

    const destination = this.planets[target]
    ship.heading = destination ? Math.atan2(destination.y - y, destination.x - x) : 0
    ship.turnRate = DRONE_TURN
    ship.accel = DRONE_ACCEL
    ship.firingArc = DRONE_ARC
    ship.waypointX = destination ? destination.x : x
    ship.waypointY = destination ? destination.y : y
    this.recordSpawn(owner, 'drone', { armor: 0, range: DRONE_CHILD_RANGE })
    return ship
  }

  /** 强制舰船待在管廊内：横向偏移不超过走廊半宽 */
  private clampToLane(ship: Ship): void {
    if (ship.laneId < 0) return
    const lane = this.lanes.find((item) => item.id === ship.laneId && item.alive)
    if (!lane) {
      ship.laneId = -1
      return
    }
    const a = this.planets[lane.a]
    const b = this.planets[lane.b]
    if (!a || !b) return

    const dx = b.x - a.x
    const dy = b.y - a.y
    const len = Math.hypot(dx, dy) || 1
    const ux = dx / len
    const uy = dy / len
    const relX = ship.x - a.x
    const relY = ship.y - a.y
    const along = relX * ux + relY * uy
    const half = Math.max(6, lane.width / 2 - 3)
    const lateral = -relX * uy + relY * ux
    if (Math.abs(lateral) <= half) return

    const clamped = Math.sign(lateral) * half
    ship.x = a.x + ux * along - uy * clamped
    ship.y = a.y + uy * along + ux * clamped
  }

  /**
   * 全局索敌：每艘舰都有"可视范围"，范围内出现敌舰就锁定它。
   * 交战不再受战场/走廊边界限制——这是为了应对管线反攻与蜂群在走廊里失效。
   */
  /** 飞船当前所在的航道；不在航道/航道已拆时为 null */
  private laneOf(ship: Ship): Lane | null {
    if (ship.laneId < 0) return null
    return this.lanes.find((lane) => lane.id === ship.laneId && lane.alive) ?? null
  }

  /** 飞船是否落在某条航道的拦截带内 */
  private nearLaneBand(ship: Ship, lane: Lane): boolean {
    if (!lane.alive) return false
    const a = this.planets[lane.a]
    const b = this.planets[lane.b]
    if (!a || !b) return false
    return distToSegment(ship.x, ship.y, a.x, a.y, b.x, b.y) <= interceptionBand(lane.len)
  }

  /** 同航道可交战；不同航道但靠近对方航道时，允许在途拦截 */
  private canEngage(a: Ship, b: Ship): boolean {
    if (sameChannel(a, b)) return true
    const laneA = this.laneOf(a)
    if (laneA && this.nearLaneBand(b, laneA)) return true
    const laneB = this.laneOf(b)
    if (laneB && this.nearLaneBand(a, laneB)) return true
    return false
  }

  private updateTargets(dt: number): void {
    const CELL = 96
    const cols = Math.ceil(this.gridWidth / CELL)
    const rows = Math.ceil(this.gridHeight / CELL)

    if (this.grid.length !== cols * rows) {
      this.grid = Array.from({ length: cols * rows }, () => [] as Ship[])
    } else {
      for (const bucket of this.grid) bucket.length = 0
    }

    for (const ship of this.ships) {
      if (!ship.alive) {
        ship.targetShip = -1
        continue
      }
      ship.atkTimer -= dt
      const cx = clamp(Math.floor(ship.x / CELL), 0, cols - 1)
      const cy = clamp(Math.floor(ship.y / CELL), 0, rows - 1)
      this.grid[cy * cols + cx]?.push(ship)
    }

    for (const ship of this.ships) {
      if (!ship.alive) continue

      const cx = Math.floor(ship.x / CELL)
      const cy = Math.floor(ship.y / CELL)
      const acquireSq = ship.acquireRadius * ship.acquireRadius

      // 两档索敌：
      // - 射程内的目标优先（长射程单位必须真的打出射程优势，而不是锁住够不着的远目标干看着）
      // - 射程内没有目标时，才锁全场最高分目标用于追击
      let bestId = -1
      let bestScore = -Infinity
      let bestDist = Infinity
      let nearId = -1
      let nearScore = -Infinity
      let nearDist = Infinity

      for (let gy = cy - 1; gy <= cy + 1; gy++) {
        if (gy < 0 || gy >= rows) continue
        for (let gx = cx - 1; gx <= cx + 1; gx++) {
          if (gx < 0 || gx >= cols) continue
          const bucket = this.grid[gy * cols + gx]
          if (!bucket) continue

          for (const other of bucket) {
            if (!other.alive || other.owner === ship.owner) continue
            // 同航道/同战场可交战；不同航道靠近时可被拦截
            if (!this.canEngage(ship, other)) continue
            const dx = other.x - ship.x
            const dy = other.y - ship.y
            const d2 = dx * dx + dy * dy
            // 同一个战场圈内不限制感知半径：守军要能看到星球另一侧的敌人
            const sameZone = ship.zoneId >= 0 && ship.zoneId === other.zoneId
            if (!sameZone && d2 > acquireSq) continue

            const score = targetScore(other)
            if (score > bestScore || (score === bestScore && d2 < bestDist)) {
              bestScore = score
              bestDist = d2
              bestId = other.id
            }

            // 聚能分裂中的母体命中体积更大，等于凭空多了几码射程
            const reach = ship.attackRange + chargeHitR(other)
            if (d2 <= reach * reach && (score > nearScore || (score === nearScore && d2 < nearDist))) {
              nearScore = score
              nearDist = d2
              nearId = other.id
            }
          }
        }
      }

      ship.targetShip = nearId >= 0 ? nearId : bestId

      // 进入射程：立刻开火（飞行中也能打）
      if (nearId >= 0 && ship.atkTimer <= 0) {
        const target = this.ships[nearId]
        if (target && target.alive) {
          const dist = Math.sqrt(nearDist)
          if (
            dist <= ship.attackRange + chargeHitR(target) &&
            this.inFiringArc(ship, target.x, target.y)
          ) {
            ship.atkTimer = ship.atkCd
            this.pending.push({
              kind: 'ship',
              target: target.id,
              damage: ship.atk,
              crit: ship.crit,
              owner: ship.owner,
              typeId: ship.typeId,
              attackerId: ship.id,
              x: (ship.x + target.x) * 0.5,
              y: (ship.y + target.y) * 0.5,
              dist,
            })
          }
        }
      }
    }
  }

  private applySeparation(): void {
    for (const zone of this.zones) {
      const list = zone.ships
      for (let i = 0; i < list.length; i++) {
        const a = this.ships[list[i] as number]
        if (!a || !a.alive) continue
        for (let j = i + 1; j < list.length; j++) {
          const b = this.ships[list[j] as number]
          if (!b || !b.alive || b.owner !== a.owner) continue
          const dx = b.x - a.x
          const dy = b.y - a.y
          const d2 = dx * dx + dy * dy
          if (d2 >= SEPARATION_SQ || d2 === 0) continue
          const dist = Math.sqrt(d2)
          const push = (SEPARATION - dist) * 0.25
          const nx = (dx / dist) * push
          const ny = (dy / dist) * push
          a.x -= nx
          a.y -= ny
          b.x += nx
          b.y += ny
        }
      }
    }
  }

  // ---------------------------------------------------------------- 结算

  private resolvePending(): void {
    for (const hit of this.pending) {
      // 暴击：暴击率为 0 时不掷骰，保持默认随机序列不变
      const crit = hit.crit > 0 ? damageOf(1, hit.crit, this.rng.float()) : 1
      const attacker = hit.attackerId >= 0 ? this.ships[hit.attackerId] : null
      if (hit.kind === 'ship') {
        const target = this.ships[hit.target]
        if (!target || !target.alive) continue
        if (target.shield > 0) {
          target.shield -= 1
          this.telemetryOf(target.owner).shieldAbsorbed += 1
        } else {
          // 歼击机破甲：对重甲目标额外 50%
          const flank = hit.typeId === 'striker' && target.armor >= 2 ? 1.5 : 1
          // 穿甲：按比例无视目标护甲
          const effectiveArmor = target.armor * (1 - (attacker?.pierce ?? 0))
          const damage = Math.max(1, Math.round(hit.damage * flank * crit * armorMultiplier(effectiveArmor)))
          target.hp -= damage
          const dealt = this.telemetryOf(hit.owner)
          dealt.damage[hit.typeId] = (dealt.damage[hit.typeId] ?? 0) + damage
          // 减速：命中后目标一段时间内移速下降
          if (attacker && attacker.slow > 0) {
            target.slowUntil = Math.max(target.slowUntil, this.time + 1.5)
            target.slowFactor = Math.min(target.slowFactor, 1 - attacker.slow)
          }
          // 溅射：对目标附近的敌舰按比例分摊伤害
          if (attacker && attacker.splash > 0) this.applySplash(target, damage * attacker.splash, hit)
          if (target.hp <= 0) this.killShip(target, hit.dist)
        }
      } else {
        const planet = this.planets[hit.target]
        if (!planet) continue
        planet.lastAttacker = hit.owner
        let damage = hit.damage * crit
        if (hit.typeId === 'colony') {
          planet.colonyMark = hit.owner
          if (planet.owner === OWNER.neutral) damage *= 2
        }
        damagePlanet(planet, damage)
        // 瘫痪：命中后冻结敌方产能
        if (attacker && attacker.disable > 0 && planet.owner !== hit.owner) {
          planet.frozenUntil = Math.min(this.time + 6, Math.max(planet.frozenUntil, this.time + attacker.disable))
          this.telemetryOf(hit.owner).disables += 1
        }
      }
      this.events.push({ kind: 'hit', x: hit.x, y: hit.y, owner: hit.owner })
    }
    this.pending.length = 0
  }

  /** 溅射：以命中点为圆心，对周围敌舰造成比例伤害（不递归溅射） */
  private applySplash(center: Ship, damage: number, hit: PendingHit): void {
    const radius = 28
    const radiusSq = radius * radius
    for (const other of this.ships) {
      if (!other.alive || other === center || other.owner === hit.owner) continue
      if (!sameChannel(other, center)) continue
      const dx = other.x - center.x
      const dy = other.y - center.y
      if (dx * dx + dy * dy > radiusSq) continue
      if (other.shield > 0) {
        other.shield -= 1
        this.telemetryOf(other.owner).shieldAbsorbed += 1
        continue
      }
      const splashDamage = Math.max(1, Math.round(damage * armorMultiplier(other.armor)))
      other.hp -= splashDamage
      const dealt = this.telemetryOf(hit.owner)
      dealt.damage[hit.typeId] = (dealt.damage[hit.typeId] ?? 0) + splashDamage
      if (other.hp <= 0) this.killShip(other, hit.dist)
    }
  }

  private stepPromote(): void {
    for (const zone of this.zones) {
      if (zone.incoming.length === 0) continue
      const planet = this.planets[zone.planetId]
      if (!planet) continue

      for (let owner = 0 as Owner; owner <= 1; owner = (owner + 1) as Owner) {
        let guard = 0
        while (zone.occupancy[owner] < this.cap && guard < 64) {
          guard += 1
          let index = -1
          for (let i = 0; i < zone.incoming.length; i++) {
            const candidate = this.ships[zone.incoming[i] as number]
            if (candidate && candidate.alive && candidate.owner === owner) {
              index = i
              break
            }
          }
          if (index < 0) break

          const shipId = zone.incoming[index] as number
          zone.incoming.splice(index, 1)
          const ship = this.ships[shipId]
          if (!ship || !ship.alive) continue

          if (planet.owner === ship.owner) {
            addUnit(planet, ship.typeId, ship.tier)
            this.despawn(ship)
            continue
          }

          zone.occupancy[owner] += 1
          zone.ships.push(shipId)
          ship.state = 'fight'
          this.releasePipe(ship)
        }
      }
    }
  }

  /**
   * 战场上某一方数量最多的机型：占领后沿用它继续生产。
   * 殖民船只是随队的占点单位，不算"生产机型"。
   */
  private dominantTypeInZone(zone: Zone | undefined, owner: Owner): UnitTypeId | null {
    if (!zone) return null
    const counts = new Map<UnitTypeId, number>()
    const collect = (id: number): void => {
      const ship = this.ships[id]
      if (!ship || !ship.alive || ship.owner !== owner) return
      if (ship.typeId === 'colony') return
      counts.set(ship.typeId, (counts.get(ship.typeId) ?? 0) + 1)
    }
    for (const id of zone.ships) collect(id)
    for (const id of zone.incoming) collect(id)

    let best: UnitTypeId | null = null
    let bestCount = 0
    for (const [typeId, count] of counts) {
      if (count > bestCount) {
        best = typeId
        bestCount = count
      }
    }
    return best
  }

  /**
   * 占领判定：改成「围困计时」，而不是「驻军一空就易主」。
   *
   * 旧规则下，把某颗星的守军全部调去支援（甚至只是送去自己另一颗星），
   * 驻军归零的瞬间就会被判给 lastAttacker——自己送兵反而把星送没了。
   *
   * 新规则：
   * - 只有敌对舰船真的在本星战场范围内，才开始计时；
   * - 计时期间守军/守舰还在，就暂停（不清零）；
   * - 守军清零且场上没有己方舰船，计时继续走；
   * - 敌方撤离，计时清零。
   * 于是「把兵送空」是安全的，只有敌人真的堵着打才会丢星。
   */
  private stepCapture(dt: number): void {
    for (const planet of this.planets) {
      const zone = this.zones[planet.id]

      // 找出正在围困本星的阵营：场上舰船最多的非本星阵营
      let besieger: Owner | null = null
      let besiegerCount = 0
      let friendlyCount = 0
      if (zone) {
        for (const owner of [OWNER.player, OWNER.enemy] as const) {
          const count = zone.occupancy[owner] ?? 0
          if (owner === planet.owner) friendlyCount = count
          else if (count > besiegerCount) {
            besieger = owner
            besiegerCount = count
          }
        }
      }

      // 注意：OWNER.player 的枚举值是 0，不能用 !besieger 判断
      if (besieger === null) {
        planet.siegeBy = null
        planet.siegeTimer = 0
        continue
      }

      // 换了围困方就从零开始算
      if (planet.siegeBy !== besieger) {
        planet.siegeBy = besieger
        planet.siegeTimer = 0
      }

      // 守军或守舰还在：计时暂停，但不清零（堵门杀时守军被打空后继续走）
      const exposed = garrisonCount(planet) === 0 && friendlyCount === 0
      if (!exposed) continue

      planet.siegeTimer += dt
      if (planet.siegeTimer < SIEGE_TIME) continue

      const previous: Owner = planet.owner
      const newOwner = besieger as Owner
      planet.owner = newOwner
      // 占领后按"打进来的这支舰队"的机型继续生产：
      // 以前写死成烈焰歼击机，玩家的构筑一占星就被换掉
      planet.activeType = this.dominantTypeInZone(zone, newOwner) ?? planet.activeType
      planet.prodAcc = 0
      planet.frozenUntil = 0
      planet.swarmReturnBuffer = 0
      planet.siegeBy = null
      planet.siegeTimer = 0

      // 管线两端任意一端易主，整条管线立刻断开。
      // 想继续从这颗星进攻，就重新拉一条线（避免老管线把后方星一直抽干）
      for (const lane of this.lanes) {
        if (!lane.alive) continue
        if (lane.a === planet.id || lane.b === planet.id) {
          lane.ownerAB = null
          lane.ownerBA = null
          this.destroyLane(lane)
        }
      }

      if (zone) {
        for (const id of zone.ships.slice()) {
          const ship = this.ships[id]
          if (ship && ship.alive && ship.owner === previous) this.killShip(ship)
        }
        zone.defenseAcc = 0
      }

      // 殖民船参与进攻：占领后立即 +5 驻军
      if (planet.colonyMark === newOwner) {
        addUnit(planet, 'colony', 1, 5)
      }
      planet.colonyMark = null

      // 占领道具：接管舰队里最高的"占领"属性，额外补充驻军
      if (zone && newOwner === OWNER.player) {
        let bonus = 0
        for (const id of zone.ships) {
          const ship = this.ships[id]
          if (ship && ship.alive && ship.owner === newOwner) bonus = Math.max(bonus, ship.capture)
        }
        if (bonus > 0) addUnit(planet, 'colony', 1, bonus)

        // 引力虹吸：占星后所有己方星球 +3 驻军
        if (this.mods.keywords.has('siphon')) {
          for (const owned of this.planets) {
            if (owned.owner === OWNER.player) addUnit(owned, 'colony', 1, 3)
          }
        }
      }

      this.events.push({ kind: 'capture', planetId: planet.id, owner: newOwner })
    }
  }

  private stepVictory(): void {
    if (this.battlefieldMode) {
      // 战场：所有行星（含中立）变成同一种颜色才结束
      const allPlayer = this.planets.every((planet) => planet.owner === OWNER.player)
      const allEnemy = this.planets.every((planet) => planet.owner === OWNER.enemy)
      if (allPlayer) {
        this.status = 'won'
        this.events.push({ kind: 'won' })
      } else if (allEnemy) {
        this.status = 'lost'
        this.events.push({ kind: 'lost' })
      }
      return
    }

    // 快速模式：胜负只看"还剩多少星球"
    const enemiesLeft = this.planets.some((planet) => planet.owner === OWNER.enemy)
    const mineLeft = this.planets.some((planet) => planet.owner === OWNER.player)

    if (!enemiesLeft) {
      this.status = 'won'
      this.events.push({ kind: 'won' })
    } else if (!mineLeft) {
      this.status = 'lost'
      this.events.push({ kind: 'lost' })
    }
  }

  // ---------------------------------------------------------------- 内部工具

  private spawnShip(
    owner: Owner,
    typeId: UnitTypeId,
    tier: number,
    x: number,
    y: number,
    targetPlanet: number,
    originPlanet: number,
    laneId: number,
  ): Ship | null {
    const index = this.acquireSlot()
    if (index < 0) return null
    const ship = this.ships[index]
    if (!ship) return null

    const stats =
      owner === OWNER.player
        ? resolveStats(typeId, tier, this.mods)
        : resolveStats(typeId, tier, this.enemyMods)
    this.recordSpawn(owner, typeId, stats)
    // 资源星加成只对当前拥有者生效，且全军统一生效
    const bonus = this.resourceBonus(owner)
    const hp = Math.max(1, Math.round(stats.hp * (1 + bonus.hp) * FP))

    ship.id = index
    ship.alive = true
    ship.owner = owner
    ship.typeId = typeId
    ship.tier = tier
    ship.gen = 0
    ship.x = x
    ship.y = y
    ship.vx = 0
    ship.vy = 0
    ship.hp = hp
    ship.maxHp = hp
    ship.atk = Math.max(1, Math.round(stats.atk * (1 + bonus.atk) * FP))
    ship.atkCd = Math.max(0.08, stats.atkCd * (1 - bonus.atkCd))
    ship.atkTimer = stats.atkCd * this.rng.float()
    ship.armor = stats.armor
    ship.shield = stats.shield
    ship.crit = stats.crit
    ship.hitR = stats.hitR
    ship.speed = stats.speed * (1 + bonus.speed)
    ship.attackRange = stats.range
    ship.acquireRadius = stats.acquire
    ship.pierce = stats.pierce
    ship.splash = stats.splash
    ship.slow = stats.slow
    ship.disable = stats.disable
    ship.capture = stats.capture
    ship.slowUntil = 0
    ship.slowFactor = 1
    ship.zoneId = -1
    ship.laneId = laneId
    ship.state = 'travel'
    ship.targetPlanet = targetPlanet
    ship.targetShip = -1
    ship.originPlanet = originPlanet
    ship.departed = false
    ship.behaviorId = UNITS[typeId].behavior
    ship.splitLeft = typeId === 'drone' ? tier + stats.splitGen : 0
    ship.splitCharge = 0
    ship.splitArmed = false

    const destination = this.planets[targetPlanet]
    ship.heading = destination ? Math.atan2(destination.y - y, destination.x - x) : 0
    ship.turnRate = stats.turnRate * (Math.PI / 180)
    ship.accel = stats.accel
    ship.firingArc = stats.firingArc * (Math.PI / 180)
    ship.waypointX = destination ? destination.x : x
    ship.waypointY = destination ? destination.y : y
    return ship
  }

  private acquireSlot(): number {
    for (let i = 0; i < this.ships.length; i++) {
      const index = (this.spawnCursor + i) % this.ships.length
      const ship = this.ships[index]
      if (ship && !ship.alive) {
        this.spawnCursor = (index + 1) % this.ships.length
        return index
      }
    }
    // 软上限：满了就按块扩容，绝不丢兵
    const start = this.ships.length
    const grow = 64
    for (let i = 0; i < grow; i += 1) this.ships.push(makeEmptyShip())
    this.spawnCursor = start + 1
    return start
  }

  private releasePipe(ship: Ship): void {
    if (ship.laneId < 0) return
    const lane = this.lanes.find((item) => item.id === ship.laneId)
    if (lane) lane.inFlight = Math.max(0, lane.inFlight - 1)
    ship.laneId = -1
  }

  private killShip(ship: Ship, killerDist = Number.POSITIVE_INFINITY): void {
    if (!ship.alive) return
    this.events.push({ kind: 'kill', x: ship.x, y: ship.y, owner: ship.owner })
    // 链式反应核心：玩家击毁敌机时概率原地分裂出一架无人机
    if (
      ship.owner !== OWNER.player &&
      ship.zoneId >= 0 &&
      this.mods.keywords.has('chain') &&
      this.rng.float() < 0.2
    ) {
      const zone = this.zones[ship.zoneId]
      if (zone) {
        const child = this.spawnChild(
          OWNER.player,
          1,
          ship.x,
          ship.y,
          zone.planetId,
          0,
          Math.round(FP * 0.7),
          Math.round(FP * 0.4),
          1,
          zone,
        )
        if (child) {
          zone.occupancy[OWNER.player] = (zone.occupancy[OWNER.player] ?? 0) + 1
          zone.ships.push(child.id)
        }
      }
    }
    // 近身被击杀：母体临死前把子体喷出来，分裂链不会断
    if (canBloomOnDeath(ship, killerDist)) {
      this.bloomOnDeath(ship)
      return
    }
    this.despawn(ship)
  }

  /**
   * 仓促裂变：母体在被贴脸打死的瞬间把准备好的子体全部放出来。
   *
   * 这是"近距离打不死蜂群"的体现——只有远距离一枪点掉母体，
   * 才能在它裂变前把整串分裂链（2^代数）直接砍断。
   */
  private bloomOnDeath(mother: Ship): void {
    const owner = mother.owner
    const tier = mother.tier
    const x = mother.x
    const y = mother.y
    const origin = mother.originPlanet
    const target = mother.targetPlanet
    const laneId = mother.laneId
    const splitLeft = mother.splitLeft - 1
    // 母体已经死了，按满血折算子体，避免子体血量被死亡时的负血量拖垮
    const motherHp = mother.maxHp
    const motherAtk = mother.atk
    const zone = mother.zoneId >= 0 ? this.zones[mother.zoneId] : undefined

    this.despawn(mother)

    for (let i = 0; i < SPLIT_BASE; i++) {
      const angle = (Math.PI * 2 * i) / SPLIT_BASE + this.rng.range(0, 0.6)
      const cx = x + Math.cos(angle) * 6
      const cy = y + Math.sin(angle) * 6

      if (zone) {
        const child = this.spawnChild(
          owner,
          tier,
          cx,
          cy,
          origin,
          splitLeft,
          motherHp,
          motherAtk,
          mother.gen + 1,
          zone,
        )
        if (!child) break
        zone.occupancy[owner] = (zone.occupancy[owner] ?? 0) + 1
        zone.ships.push(child.id)
      } else if (mother.state === 'travel') {
        const child = this.spawnTravelChild(
          owner,
          tier,
          cx,
          cy,
          origin,
          target,
          laneId,
          splitLeft,
          motherHp,
          motherAtk,
          mother.gen + 1,
        )
        if (!child) break
        const lane =
          laneId >= 0 ? this.lanes.find((item) => item.id === laneId && item.alive) : undefined
        if (lane) lane.inFlight += 1
      }
    }
  }

  private despawn(ship: Ship): void {
    if (!ship.alive) return
    ship.alive = false
    ship.hp = 0
    this.releasePipe(ship)
    this.leaveZone(ship)
  }

  /** 把飞船从战场登记里摘掉，释放它占用的名额 */
  private leaveZone(ship: Ship): void {
    if (ship.zoneId < 0) return
    const zone = this.zones[ship.zoneId]
    if (zone) {
      const shipIndex = zone.ships.indexOf(ship.id)
      if (shipIndex >= 0) {
        zone.ships.splice(shipIndex, 1)
        zone.occupancy[ship.owner] = Math.max(0, zone.occupancy[ship.owner] - 1)
      }
      const queueIndex = zone.incoming.indexOf(ship.id)
      if (queueIndex >= 0) zone.incoming.splice(queueIndex, 1)
    }
    ship.zoneId = -1
  }
}

function emptyTelemetry(): OwnerBattleTelemetry {
  return {
    spawns: {},
    damage: {},
    shieldAbsorbed: 0,
    armoredSpawns: 0,
    longRangeSpawns: 0,
    disables: 0,
    peakActive: 0,
  }
}

function cloneTelemetry(data: OwnerBattleTelemetry): OwnerBattleTelemetry {
  return {
    ...data,
    spawns: { ...data.spawns },
    damage: { ...data.damage },
  }
}

function makeEmptyShip(): Ship {
  return {
    id: -1,
    alive: false,
    owner: OWNER.player,
    typeId: 'scout',
    tier: 1,
    gen: 0,
    x: 0,
    y: 0,
    vx: 0,
    vy: 0,
    hp: 0,
    maxHp: 0,
    atk: 0,
    atkCd: 1,
    atkTimer: 0,
    armor: 0,
    shield: 0,
    crit: 0,
    hitR: 0,
    speed: 0,
    heading: 0,
    turnRate: 0,
    accel: 0,
    firingArc: 0,
    attackRange: 0,
    acquireRadius: 0,
    pierce: 0,
    splash: 0,
    slow: 0,
    disable: 0,
    capture: 0,
    slowUntil: 0,
    slowFactor: 1,
    zoneId: -1,
    laneId: -1,
    state: 'travel',
    targetPlanet: -1,
    targetShip: -1,
    originPlanet: -1,
    departed: false,
    behaviorId: 'assault',
    waypointX: 0,
    waypointY: 0,
    splitLeft: 0,
    splitCharge: 0,
    splitArmed: false,
  }
}
