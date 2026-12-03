import { GARRISON_CAP_BASE } from '../constants'
import { applyDifficulty, contactAiEnabled } from '../difficulty'
import { PLANET_KIND_LIST } from '../data/planetKinds'
import type { PlanetKind } from '../data/planetKinds'
import { NON_GOLD_RESOURCES } from '../data/resources'
import type { ResourceId } from '../data/resources'
import { GALAXY_UNIT_ORDER } from '../data/units'
import type { LevelConfig } from '../data/levels'
import { unitHp } from '../sim/planet'
import { buildPhaseGraph } from '../sim/phase'
import { aiStrengthOf, aiTierOf } from '../sim/ai'
import { Rng } from '../sim/rng'
import type { Owner, Planet, UnitStack, UnitTypeId } from '../sim/types'
import { OWNER } from '../sim/types'

export const GALAXY_WIDTH = 4800
export const GALAXY_HEIGHT = 3200
/** 星图生成版本：旧存档载入时据此重做星图 */
export const GALAXY_VERSION = 5

/** 行星最小间距：必须大于两个战场圆半径之和 */
const MIN_DIST = 280
/** 常规战场固定 8~10 颗，避免出现 3 颗星这种小得没法打的图 */
const BATTLE_SOFT_MIN = 8
const BATTLE_SOFT_MAX = 10
/** 常规配对时每方取几颗（4V4 = 8 颗） */
const BATTLE_SIDE_MAX = 4

/**
 * 开局领地比例：红方是“盘踞星系的大帝国”，蓝方是远道而来的入侵者。
 * 红方星多意味着每次胜利最多只能吃掉 4 颗，战役天然要打满 8~12 场，
 * 而不是赢三局就把对手打光、提前结算。
 */
const PLAYER_SHARE_MIN = 0.19
const PLAYER_SHARE_MAX = 0.22
const ENEMY_SHARE_MIN = 0.44
const ENEMY_SHARE_MAX = 0.5

/** 开局验收：每方至少多少颗星、至少分布在几个象限 */
const GENERATION_MIN_PLAYER = 10
const GENERATION_MIN_ENEMY = 22
const GENERATION_MIN_QUADRANTS = 3
/** 相位图上的开局质量门槛：接壤前线要宽、敌方要有纵深 */
const GENERATION_MIN_FRONTIER_LINKS = 4
const GENERATION_MIN_FRONTIER_QUADRANTS = 3
const GENERATION_MIN_ENEMY_REAR = 6
const GENERATION_MIN_PLAYER_REAR = 2
const GENERATION_ATTEMPTS = 6

export interface GalaxyPlanet {
  id: number
  x: number
  y: number
  r: number
  owner: Owner
  kind: PlanetKind
  resource: ResourceId | null
  gold: boolean
  activeType: UnitTypeId
  /** 当前星球的默认生产阶数；缺省时回退到编队里该机型的最高阶 */
  activeTier?: number
  /** 玩家是否手动指定过这颗星的生产；false/undefined 时跟随编队第一张卡 */
  manual?: boolean
  fought: number
  stacks: UnitStack[]
}

export interface Sector {
  id: number
  planets: number[]
  neighbors: number[]
}

export interface Galaxy {
  seed: number
  name: string
  width: number
  height: number
  planets: GalaxyPlanet[]
  sectors: Sector[]
  /** 生成规则版本；旧存档可据此重建星图 */
  version?: number
}

export interface Battlefield {
  /** 星系行星 id，按战场顺序 */
  planets: number[]
  /** 双方锚点（星系行星 id）；enemy = -1 表示清剿中立星的单向战场 */
  anchors: { player: number; enemy: number }
  /** 是否通过裁切强行配平 */
  balanced: boolean
  /** 系统估算的规模提示 */
  large: boolean
}

export interface BattleSetup {
  battlefield: Battlefield
  planets: Planet[]
  /** 本地下标 -> 星系行星 id */
  localToGalaxy: number[]
  config: LevelConfig
}

// ---------------------------------------------------------------- 命名

const NAME_LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ'

/** 1~4 个字母 + 0~5 位数字，由种子派生 */
export function galaxyName(seed: number): string {
  const rng = new Rng((seed ^ 0x9e3779b9) >>> 0)
  const letterCount = 1 + rng.int(0, 4)
  let name = ''
  for (let i = 0; i < letterCount; i++) {
    name += NAME_LETTERS[rng.int(0, NAME_LETTERS.length)]
  }
  const digitCount = rng.int(0, 6)
  for (let i = 0; i < digitCount; i++) name += String(rng.int(0, 10))
  return name
}

// ---------------------------------------------------------------- 生成

function dist(ax: number, ay: number, bx: number, by: number): number {
  return Math.hypot(ax - bx, ay - by)
}

/** 有机边界内均匀采样：不是铺满矩形，也不聚成星团 */
function samplePoints(rng: Rng, count: number): Array<{ x: number; y: number }> {
  const points: Array<{ x: number; y: number }> = []
  const cx = GALAXY_WIDTH / 2
  const cy = GALAXY_HEIGHT / 2
  const rx = GALAXY_WIDTH * 0.45
  const ry = GALAXY_HEIGHT * 0.45
  const phaseA = rng.range(0, Math.PI * 2)
  const phaseB = rng.range(0, Math.PI * 2)

  const inside = (x: number, y: number): boolean => {
    const dx = (x - cx) / rx
    const dy = (y - cy) / ry
    const angle = Math.atan2(dy, dx)
    // 低频扰动轮廓，避免边界变成矩形/正圆
    const edge =
      1 +
      Math.sin(angle * 3 + phaseA) * 0.05 +
      Math.sin(angle * 5 + phaseB) * 0.03 +
      Math.sin(angle * 2 - phaseA) * 0.02
    return Math.hypot(dx, dy) <= edge
  }

  const randomInside = (): { x: number; y: number } | null => {
    for (let i = 0; i < 60; i++) {
      const x = rng.range(80, GALAXY_WIDTH - 80)
      const y = rng.range(80, GALAXY_HEIGHT - 80)
      if (inside(x, y)) return { x, y }
    }
    return null
  }

  // 最远点采样：每轮在多个候选里挑离现有行星最远的，间距均匀且不会挤成团
  for (let n = 0; n < count; n++) {
    let best: { x: number; y: number } | null = null
    let bestGap = -1
    for (let c = 0; c < 96; c++) {
      const candidate = randomInside()
      if (!candidate) continue
      let gap = Infinity
      for (const p of points) {
        gap = Math.min(gap, dist(candidate.x, candidate.y, p.x, p.y))
      }
      if (gap > bestGap) {
        bestGap = gap
        best = candidate
      }
    }
    if (!best) break
    if (points.length > 0 && bestGap < MIN_DIST) break
    points.push(best)
  }
  return points
}

function makeStack(typeId: UnitTypeId, count: number): UnitStack[] {
  return [{ typeId, tier: 1, count, topHp: unitHp(typeId, 1) }]
}

/** 生成一张星系图：先分区并验收，不合规就换个内部种子重生成 */
export function generateGalaxy(seed: number): Galaxy {
  const base = seed >>> 0
  const name = galaxyName(base)
  let fallback: Galaxy | null = null
  let fallbackScore = -Infinity
  for (let attempt = 0; attempt < GENERATION_ATTEMPTS; attempt += 1) {
    const variant = attempt === 0 ? base : (base ^ Math.imul(attempt + 1, 0x9e3779b1)) >>> 0
    const galaxy = buildGalaxy(variant)
    // 名字只认玩家的那一局种子，重试不改名
    galaxy.name = name
    galaxy.seed = base
    if (isCampaignReady(galaxy)) return galaxy
    // 全部尝试都没达标时返回“相位图上最健康”的一张，而不是最后一张
    const score = layoutScore(galaxyLayout(galaxy))
    if (score > fallbackScore) {
      fallback = galaxy
      fallbackScore = score
    }
  }
  return fallback as Galaxy
}

/**
 * 相位图上的开局布局指标。
 *
 * 星系级别也跑一遍相位图（和战斗中同一套 MST + 近邻），用来衡量：
 * - frontierLinks：蓝红直接接壤的航道数，太少说明双方只隔一个隘口，容易被一战打穿；
 * - frontierQuadrants：接壤前线横跨几个象限，保证多线开战而不是“在一个角落单挑”；
 * - enemyRear / playerRear：离对方领地 >= 2 跳的“后方星”，是战役纵深的来源；
 * - enemyDepth / playerDepth：对方打到本方最深处要几跳。
 */
export interface GalaxyLayout {
  frontierLinks: number
  frontierQuadrants: number
  enemyRear: number
  playerRear: number
  enemyDepth: number
  playerDepth: number
}

export function galaxyLayout(galaxy: Galaxy): GalaxyLayout {
  const planets = galaxy.planets
  const graph = buildPhaseGraph(planets)
  const count = planets.length

  const distanceFrom = (owner: Owner): number[] => {
    const hops = new Array<number>(count).fill(Number.POSITIVE_INFINITY)
    const queue: number[] = []
    for (let i = 0; i < count; i += 1) {
      if (planets[i]!.owner !== owner) continue
      hops[i] = 0
      queue.push(i)
    }
    for (let head = 0; head < queue.length; head += 1) {
      const index = queue[head] as number
      const next = (hops[index] as number) + 1
      for (const other of graph.adjacency[index] as number[]) {
        if ((hops[other] as number) <= next) continue
        hops[other] = next
        queue.push(other)
      }
    }
    return hops
  }

  const blueHops = distanceFrom(OWNER.player)
  const redHops = distanceFrom(OWNER.enemy)
  const byId = new Map<number, GalaxyPlanet>()
  for (const planet of planets) byId.set(planet.id, planet)

  let frontierLinks = 0
  const frontierQuadrants = new Set<number>()
  for (const link of graph.links) {
    const a = byId.get(link.a)
    const b = byId.get(link.b)
    if (!a || !b) continue
    const opposed =
      (a.owner === OWNER.player && b.owner === OWNER.enemy) ||
      (a.owner === OWNER.enemy && b.owner === OWNER.player)
    if (!opposed) continue
    frontierLinks += 1
    const q =
      ((a.x + b.x) / 2 >= GALAXY_WIDTH / 2 ? 1 : 0) +
      ((a.y + b.y) / 2 >= GALAXY_HEIGHT / 2 ? 2 : 0)
    frontierQuadrants.add(q)
  }

  let enemyRear = 0
  let enemyDepth = 0
  let playerRear = 0
  let playerDepth = 0
  for (let i = 0; i < count; i += 1) {
    const owner = planets[i]!.owner
    if (owner === OWNER.enemy) {
      const hops = blueHops[i] as number
      if (hops >= 2) enemyRear += 1
      if (hops < Number.POSITIVE_INFINITY) enemyDepth = Math.max(enemyDepth, hops)
    } else if (owner === OWNER.player) {
      const hops = redHops[i] as number
      if (hops >= 2) playerRear += 1
      if (hops < Number.POSITIVE_INFINITY) playerDepth = Math.max(playerDepth, hops)
    }
  }

  return {
    frontierLinks,
    frontierQuadrants: frontierQuadrants.size,
    enemyRear,
    playerRear,
    enemyDepth,
    playerDepth,
  }
}

function layoutScore(layout: GalaxyLayout): number {
  return (
    layout.frontierQuadrants * 8 +
    Math.min(layout.frontierLinks, 12) * 2 +
    Math.min(layout.enemyRear, 18) +
    Math.min(layout.playerRear, 8)
  )
}

/**
 * 开局就验收地图：双方规模与分布够不够、首个战场是不是两边都有人。
 * 一方只剩一小坨或者全挤在一角，就会出现"前几场把对面全打完、后面没对手"的局。
 * 红方还要有足够的相位纵深（enemyRear），否则三场就能从边境推到腹地。
 */
function isCampaignReady(galaxy: Galaxy): boolean {
  const stats = galaxyStats(galaxy)
  if (stats.player < GENERATION_MIN_PLAYER) return false
  if (stats.enemy < GENERATION_MIN_ENEMY) return false
  if (sideQuadrants(galaxy, OWNER.player) < GENERATION_MIN_QUADRANTS) return false
  if (sideQuadrants(galaxy, OWNER.enemy) < GENERATION_MIN_QUADRANTS) return false

  const layout = galaxyLayout(galaxy)
  if (layout.frontierLinks < GENERATION_MIN_FRONTIER_LINKS) return false
  if (layout.frontierQuadrants < GENERATION_MIN_FRONTIER_QUADRANTS) return false
  if (layout.enemyRear < GENERATION_MIN_ENEMY_REAR) return false
  if (layout.playerRear < GENERATION_MIN_PLAYER_REAR) return false

  // 预先分区一次：第一场必须双方都有人，而不是一整片中立星
  const field = selectBattlefield(galaxy, 0)
  if (!field) return false
  const counts = countsOf(galaxy, field.planets)
  return counts.blue >= 2 && counts.red >= 2
}

/** 某一方在几个象限里有星：用来判断势力是不是被挤在一角 */
function sideQuadrants(galaxy: Galaxy, owner: Owner): number {
  const seen = new Set<number>()
  for (const planet of galaxy.planets) {
    if (planet.owner !== owner) continue
    seen.add((planet.x >= GALAXY_WIDTH / 2 ? 1 : 0) + (planet.y >= GALAXY_HEIGHT / 2 ? 2 : 0))
  }
  return seen.size
}

function buildGalaxy(seed: number): Galaxy {
  const rng = new Rng(seed >>> 0)
  const target = rng.int(52, 69)
  const points = samplePoints(rng, target)
  const count = points.length
  const name = galaxyName(seed)
  const kinds = PLANET_KIND_LIST

  // 先铺行星，再按空间均匀分配星区归属；不把某一方塞到星系一角
  const planets: GalaxyPlanet[] = points.map((point, index) => ({
    id: index,
    x: point.x,
    y: point.y,
    r: 28 + rng.range(0, 8),
    owner: OWNER.neutral,
    kind: kinds[rng.int(0, kinds.length)] as PlanetKind,
    resource: null,
    gold: false,
    activeType: rng.pick(GALAXY_UNIT_ORDER) as UnitTypeId,
    fought: 0,
    stacks: [],
  }))

  const sectors = buildSectors(planets, rng)
  const playerTarget = Math.max(
    GENERATION_MIN_PLAYER,
    Math.round(count * rng.range(PLAYER_SHARE_MIN, PLAYER_SHARE_MAX)),
  )
  const enemyTarget = Math.max(
    GENERATION_MIN_ENEMY,
    Math.min(
      Math.round(count * rng.range(ENEMY_SHARE_MIN, ENEMY_SHARE_MAX)),
      count - playerTarget - 4,
    ),
  )
  assignSectorOwners(planets, sectors, playerTarget, enemyTarget, rng)

  // 资源按阵营轮转分配：金矿与资源星在蓝/红之间大致均分，余量给中立
  const buckets = new Map<Owner, number[]>()
  for (const index of rng.shuffle(points.map((_, index) => index))) {
    const owner = planets[index]!.owner
    const list = buckets.get(owner)
    if (list) list.push(index)
    else buckets.set(owner, [index])
  }
  const takeSpread = (amount: number): number[] => {
    const picked: number[] = []
    const order = [OWNER.player, OWNER.enemy, OWNER.neutral]
    while (picked.length < amount) {
      let progressed = false
      for (const owner of order) {
        const list = buckets.get(owner)
        if (!list || list.length === 0) continue
        picked.push(list.shift() as number)
        progressed = true
        if (picked.length >= amount) break
      }
      if (!progressed) break
    }
    return picked
  }

  const goldCount = Math.max(1, Math.round(count / 24))
  const goldIndices = new Set(takeSpread(goldCount))

  const resourceCount = Math.max(3, Math.round(count * 0.14))
  const resourceByIndex = new Map<number, ResourceId>()
  for (const index of takeSpread(resourceCount)) {
    resourceByIndex.set(index, NON_GOLD_RESOURCES[rng.int(0, NON_GOLD_RESOURCES.length)] as ResourceId)
  }

  for (const planet of planets) {
    const isGold = goldIndices.has(planet.id)
    planet.gold = isGold
    planet.resource = isGold ? 'gold' : (resourceByIndex.get(planet.id) ?? null)
    const garrison = planet.owner === OWNER.player || planet.owner === OWNER.enemy
      ? rng.int(12, 19)
      : rng.int(6, 15)
    planet.stacks = makeStack(planet.activeType, garrison)
  }

  return {
    seed: seed >>> 0,
    name,
    width: GALAXY_WIDTH,
    height: GALAXY_HEIGHT,
    planets,
    sectors,
    version: GALAXY_VERSION,
  }
}

/** 把坐标压成 Morton 序，让同一阵营的星区在全图上均匀散开 */
function mortonCode(x: number, y: number): number {
  const spread = (value: number): number => {
    let v = Math.max(0, Math.min(0xffff, Math.floor(value / 32)))
    v = (v | (v << 8)) & 0x00ff00ff
    v = (v | (v << 4)) & 0x0f0f0f0f
    v = (v | (v << 2)) & 0x33333333
    v = (v | (v << 1)) & 0x55555555
    return v
  }
  return spread(x) | (spread(y) << 1)
}

function sectorCentroid(planets: GalaxyPlanet[], ids: number[]): { x: number; y: number } {
  let x = 0
  let y = 0
  for (const id of ids) {
    const planet = planets[id] as GalaxyPlanet
    x += planet.x
    y += planet.y
  }
  return { x: x / ids.length, y: y / ids.length }
}

/** 星区均匀发色：按象限分区、Morton 空间序轮转，保证每个区域都有双方 */
function assignSectorOwners(
  planets: GalaxyPlanet[],
  sectors: Sector[],
  playerTarget: number,
  enemyTarget: number,
  rng: Rng,
): void {
  const total = planets.length
  const playerShare = playerTarget / Math.max(1, total)
  const enemyShare = enemyTarget / Math.max(1, total)

  const quadrants = new Map<number, Sector[]>()
  for (const sector of sectors) {
    const c = sectorCentroid(planets, sector.planets)
    const q =
      (c.x >= GALAXY_WIDTH / 2 ? 1 : 0) + (c.y >= GALAXY_HEIGHT / 2 ? 2 : 0)
    const list = quadrants.get(q)
    if (list) list.push(sector)
    else quadrants.set(q, [sector])
  }

  const pattern: Owner[] = [OWNER.player, OWNER.enemy, OWNER.neutral, OWNER.neutral]
  for (const [quadrant, list] of quadrants) {
    list.sort((a, b) => {
      const ca = sectorCentroid(planets, a.planets)
      const cb = sectorCentroid(planets, b.planets)
      return mortonCode(ca.x, ca.y) - mortonCode(cb.x, cb.y)
    })
    list.forEach((sector, index) => {
      const owner = pattern[(index + quadrant) % pattern.length] as Owner
      for (const id of sector.planets) (planets[id] as GalaxyPlanet).owner = owner
    })

    const ids = list.flatMap((sector) => sector.planets)
    // 每个象限按全局比例发星，红方天然比蓝方多占一截
    const playerHere = Math.max(1, Math.round(ids.length * playerShare))
    const enemyHere = Math.max(1, Math.round(ids.length * enemyShare))
    balanceOwnerIn(planets, ids, OWNER.player, playerHere, rng)
    balanceOwnerIn(planets, ids, OWNER.enemy, enemyHere, rng)
  }

  // 各象限四舍五入后总和可能差一两颗，再全局校正一次
  balanceOwner(planets, OWNER.player, playerTarget, rng)
  balanceOwner(planets, OWNER.enemy, enemyTarget, rng)
}

function balanceOwnerIn(
  planets: GalaxyPlanet[],
  ids: number[],
  owner: Owner,
  target: number,
  rng: Rng,
): void {
  const candidates = ids.map((id) => planets[id] as GalaxyPlanet)
  const owned = candidates.filter((planet) => planet.owner === owner)
  if (owned.length > target) {
    const excess = [...owned]
    rng.shuffle(excess)
    for (const planet of excess.slice(0, owned.length - target)) planet.owner = OWNER.neutral
    return
  }
  if (owned.length >= target) return

  const neutral = candidates.filter((planet) => planet.owner === OWNER.neutral)
  neutral.sort((a, b) => {
    let da = Infinity
    let db = Infinity
    for (const planet of owned) {
      da = Math.min(da, dist(a.x, a.y, planet.x, planet.y))
      db = Math.min(db, dist(b.x, b.y, planet.x, planet.y))
    }
    return da - db
  })
  for (const planet of neutral.slice(0, target - owned.length)) planet.owner = owner
}

function balanceOwner(
  planets: GalaxyPlanet[],
  owner: Owner,
  target: number,
  rng: Rng,
): void {
  let owned = planets.filter((planet) => planet.owner === owner)
  if (owned.length > target) {
    const excess = [...owned]
    rng.shuffle(excess)
    for (const planet of excess.slice(0, owned.length - target)) planet.owner = OWNER.neutral
    return
  }
  if (owned.length >= target) return

  const need = target - owned.length
  const neutral = planets.filter((planet) => planet.owner === OWNER.neutral)
  neutral.sort((a, b) => {
    let da = Infinity
    let db = Infinity
    for (const planet of owned) {
      da = Math.min(da, dist(a.x, a.y, planet.x, planet.y))
      db = Math.min(db, dist(b.x, b.y, planet.x, planet.y))
    }
    return da - db
  })
  for (const planet of neutral.slice(0, need)) planet.owner = owner
}

/** 预拆星区：最近种子 + 2~4 颗/区 + 邻接 */
function buildSectors(planets: GalaxyPlanet[], rng: Rng): Sector[] {
  const indices = planets.map((planet) => planet.id)
  const seedCount = Math.max(4, Math.ceil(planets.length / 2))
  const seeds = rng.shuffle(indices.slice()).slice(0, seedCount)
  const groups: number[][] = seeds.map(() => [])

  for (const planet of planets) {
    let best = 0
    let bestD = Infinity
    for (let i = 0; i < seeds.length; i++) {
      const seedPlanet = planets[seeds[i] as number] as GalaxyPlanet
      const d = dist(planet.x, planet.y, seedPlanet.x, seedPlanet.y)
      if (d < bestD) {
        bestD = d
        best = i
      }
    }
    ;(groups[best] as number[]).push(planet.id)
  }

  const rebalance = (): void => {
    let guard = 0
    let changed = true
    while (changed && guard < 400) {
      guard += 1
      changed = false
      for (let gi = 0; gi < groups.length; gi++) {
        const group = groups[gi] as number[]
        if (group.length <= 4) continue

        // 取离本区种子最远的行星移走
        const seedPlanet = planets[seeds[gi] as number] as GalaxyPlanet
        let farIndex = 0
        let farD = -1
        for (let i = 0; i < group.length; i++) {
          const p = planets[group[i] as number] as GalaxyPlanet
          const d = dist(seedPlanet.x, seedPlanet.y, p.x, p.y)
          if (d > farD) {
            farD = d
            farIndex = i
          }
        }
        const moving = group[farIndex] as number
        const movingPlanet = planets[moving] as GalaxyPlanet

        // 只移到还没满 4 颗的区，保证一定收敛
        let target = -1
        let targetD = Infinity
        for (let i = 0; i < seeds.length; i++) {
          if (i === gi) continue
          if ((groups[i] as number[]).length === 0) continue
          if ((groups[i] as number[]).length >= 4) continue
          const s = planets[seeds[i] as number] as GalaxyPlanet
          const d = dist(movingPlanet.x, movingPlanet.y, s.x, s.y)
          if (d < targetD) {
            targetD = d
            target = i
          }
        }
        if (target < 0) {
          // 实在没有空位：找任意非空且未满的兜底（正常不会触发）
          for (let i = 0; i < seeds.length; i++) {
            if (i === gi) continue
            const size = (groups[i] as number[]).length
            if (size > 0 && size < 4) {
              target = i
              break
            }
          }
        }
        if (target < 0) break
        group.splice(farIndex, 1)
        ;(groups[target] as number[]).push(moving)
        changed = true
      }
    }
  }

  rebalance()

  // 孤星区合并进最近的其它区
  for (let i = 0; i < groups.length; i++) {
    const group = groups[i] as number[]
    if (group.length !== 1) continue
    const planet = planets[group[0] as number] as GalaxyPlanet
    let best = -1
    let bestD = Infinity
    for (let j = 0; j < groups.length; j++) {
      if (j === i) continue
      for (const id of groups[j] as number[]) {
        const other = planets[id] as GalaxyPlanet
        const d = dist(planet.x, planet.y, other.x, other.y)
        if (d < bestD) {
          bestD = d
          best = j
        }
      }
    }
    if (best >= 0) {
      ;(groups[best] as number[]).push(planet.id)
      group.length = 0
    }
  }

  rebalance()

  const sectors: Sector[] = groups
    .filter((group) => group.length > 0)
    .map((group, index) => ({ id: index, planets: group, neighbors: [] }))

  for (let i = 0; i < sectors.length; i++) {
    for (let j = i + 1; j < sectors.length; j++) {
      if (sectorsTouch(sectors[i] as Sector, sectors[j] as Sector, planets)) {
        ;(sectors[i] as Sector).neighbors.push(j)
        ;(sectors[j] as Sector).neighbors.push(i)
      }
    }
  }
  return sectors
}

function sectorsTouch(a: Sector, b: Sector, planets: GalaxyPlanet[]): boolean {
  for (const idA of a.planets) {
    const pa = planets[idA] as GalaxyPlanet
    for (const idB of b.planets) {
      const pb = planets[idB] as GalaxyPlanet
      if (dist(pa.x, pa.y, pb.x, pb.y) < 650) return true
    }
  }
  return false
}

// ---------------------------------------------------------------- 统计

export interface GalaxyStats {
  player: number
  enemy: number
  neutral: number
  total: number
  fought: number
}

export function galaxyStats(galaxy: Galaxy): GalaxyStats {
  let player = 0
  let enemy = 0
  let neutral = 0
  let fought = 0
  for (const planet of galaxy.planets) {
    if (planet.owner === OWNER.player) player += 1
    else if (planet.owner === OWNER.enemy) enemy += 1
    else neutral += 1
    if (planet.fought > 0) fought += 1
  }
  return { player, enemy, neutral, total: galaxy.planets.length, fought }
}

export function missionStatus(galaxy: Galaxy): 'running' | 'won' | 'lost' {
  const stats = galaxyStats(galaxy)
  // 己方全灭即负（哪怕还剩中立星）
  if (stats.player === 0) return 'lost'
  // 红方全灭即胜：剩下的中立星不再算对手，不用再打清剿战
  if (stats.enemy === 0) return 'won'
  return 'running'
}

// ---------------------------------------------------------------- 选战场

function planetOf(galaxy: Galaxy, id: number): GalaxyPlanet {
  return galaxy.planets[id] as GalaxyPlanet
}

function subsetPlanets(galaxy: Galaxy, sectorIds: number[]): number[] {
  const ids: number[] = []
  for (const sectorId of sectorIds) {
    const sector = galaxy.sectors[sectorId]
    if (!sector) continue
    for (const id of sector.planets) ids.push(id)
  }
  return ids
}

function countsOf(galaxy: Galaxy, ids: number[]): { blue: number; red: number; neutral: number; fought: number } {
  let blue = 0
  let red = 0
  let neutral = 0
  let fought = 0
  for (const id of ids) {
    const planet = planetOf(galaxy, id)
    if (planet.owner === OWNER.player) blue += 1
    else if (planet.owner === OWNER.enemy) red += 1
    else neutral += 1
    if (planet.fought > 0) fought += 1
  }
  return { blue, red, neutral, fought }
}

function spanOf(galaxy: Galaxy, ids: number[]): number {
  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  for (const id of ids) {
    const planet = planetOf(galaxy, id)
    if (planet.x < minX) minX = planet.x
    if (planet.y < minY) minY = planet.y
    if (planet.x > maxX) maxX = planet.x
    if (planet.y > maxY) maxY = planet.y
  }
  return Math.hypot(maxX - minX, maxY - minY)
}

/** 双方重心距离 / 战场跨度：越大越像“双方各在一端” */
function sideSeparation(galaxy: Galaxy, ids: number[]): number {
  let bx = 0
  let by = 0
  let bc = 0
  let rx = 0
  let ry = 0
  let rc = 0
  for (const id of ids) {
    const planet = planetOf(galaxy, id)
    if (planet.owner === OWNER.player) {
      bx += planet.x
      by += planet.y
      bc += 1
    } else if (planet.owner === OWNER.enemy) {
      rx += planet.x
      ry += planet.y
      rc += 1
    }
  }
  if (bc === 0 || rc === 0) return 0
  const span = Math.max(1, spanOf(galaxy, ids))
  return Math.hypot(bx / bc - rx / rc, by / bc - ry / rc) / span
}

function anchorsOf(galaxy: Galaxy, ids: number[]): { player: number; enemy: number } | null {
  let playerAnchor = -1
  let enemyAnchor = -1
  let best = -1
  for (const a of ids) {
    const pa = planetOf(galaxy, a)
    if (pa.owner === OWNER.neutral) continue
    for (const b of ids) {
      if (a === b) continue
      const pb = planetOf(galaxy, b)
      if (pb.owner === OWNER.neutral) continue
      const opposite =
        (pa.owner === OWNER.player && pb.owner === OWNER.enemy) ||
        (pa.owner === OWNER.enemy && pb.owner === OWNER.player)
      if (!opposite) continue
      const d = dist(pa.x, pa.y, pb.x, pb.y)
      if (d > best) {
        best = d
        if (pa.owner === OWNER.player) {
          playerAnchor = a
          enemyAnchor = b
        } else {
          playerAnchor = b
          enemyAnchor = a
        }
      }
    }
  }
  if (playerAnchor < 0 || enemyAnchor < 0) return null
  return { player: playerAnchor, enemy: enemyAnchor }
}

function frontierValue(galaxy: Galaxy, ids: number[]): number {
  const set = new Set(ids)
  let value = 0
  for (const id of ids) {
    const planet = planetOf(galaxy, id)
    for (const other of galaxy.planets) {
      if (set.has(other.id)) continue
      if (other.owner === planet.owner) continue
      if (dist(planet.x, planet.y, other.x, other.y) < 700) {
        value += 1
        break
      }
    }
  }
  return value
}

/** 系统选择下一战场：星区整块拼装优先，其次领地配对，最后失衡兜底 */
export function selectBattlefield(galaxy: Galaxy, _battleIndex: number): Battlefield | null {
  const picked =
    selectBySectors(galaxy) ??
    selectByTerritories(galaxy) ??
    selectUnbalanced(galaxy) ??
    selectCleanup(galaxy)
  if (!picked) return null
  return ensureBothSides(galaxy, picked)
}

/**
 * 战场里必须有对手。
 * 选出的片区只够一方（失衡局面：对面只剩远处一小坨）时，把离战场最近的敌方领地
 * 整片并进来——等于把两场战斗的范围合并成一场，而不是打一场没有对手的仗。
 */
export function ensureBothSides(galaxy: Galaxy, field: Battlefield): Battlefield {
  const stats = galaxyStats(galaxy)
  // 整个星系只剩一方：这是清剿中立星的单向战场，天然没有对手，保持原样
  if (stats.player === 0 || stats.enemy === 0) return field

  let ids = [...new Set(field.planets)]
  let counts = countsOf(galaxy, ids)
  if (counts.blue > 0 && counts.red > 0) return field

  for (let guard = 0; guard < 3 && (counts.blue === 0 || counts.red === 0); guard += 1) {
    if (counts.blue === 0) ids = mergeClosestSide(galaxy, ids, OWNER.player)
    if (counts.red === 0) ids = mergeClosestSide(galaxy, ids, OWNER.enemy)
    counts = countsOf(galaxy, ids)
  }

  const anchors = anchorsOf(galaxy, ids) ?? field.anchors
  return {
    planets: ids,
    anchors,
    balanced: counts.blue === counts.red,
    large: field.large || ids.length > BATTLE_SOFT_MAX,
  }
}

/** 把离当前战场最近的某一阵营领地整片并为同一战场 */
function mergeClosestSide(galaxy: Galaxy, ids: number[], owner: Owner): number[] {
  let seed = -1
  let best = Infinity
  for (const planet of galaxy.planets) {
    if (planet.owner !== owner) continue
    const gap = minGapTo(galaxy, planet.id, ids)
    if (gap < best) {
      best = gap
      seed = planet.id
    }
  }
  if (seed < 0) return ids

  const anchor = planetOf(galaxy, seed)
  const merged = new Set(ids)
  for (const planet of galaxy.planets) {
    if (planet.owner !== owner) continue
    if (dist(planet.x, planet.y, anchor.x, anchor.y) <= 900) merged.add(planet.id)
  }
  // 两片战场之间夹着的中立星一起带上，别把中间挖空
  const added = [...merged].filter((id) => !ids.includes(id))
  for (const planet of galaxy.planets) {
    if (planet.owner !== OWNER.neutral || merged.has(planet.id)) continue
    if (minGapTo(galaxy, planet.id, ids) > 650) continue
    if (minGapTo(galaxy, planet.id, added) > 650) continue
    merged.add(planet.id)
  }
  return [...merged]
}

function selectBySectors(galaxy: Galaxy): Battlefield | null {
  const sectors = galaxy.sectors
  const seen = new Set<string>()
  const walked = new Set<string>()
  let best: { ids: number[]; score: number; balanced: boolean } | null = null
  const targetSize = 8
  const sizeCap = BATTLE_SOFT_MAX

  const evaluate = (sectorIds: number[]): void => {
    const key = [...sectorIds].sort((a, b) => a - b).join(',')
    if (seen.has(key)) return
    seen.add(key)

    const ids = subsetPlanets(galaxy, sectorIds)
    if (ids.length < BATTLE_SOFT_MIN || ids.length > sizeCap) return
    const counts = countsOf(galaxy, ids)
    if (counts.blue === 0 || counts.red === 0) return
    // 战场以交战星为主，中立星只能少量夹带，避免变成逛中立星
    if (counts.neutral > Math.max(2, counts.blue + counts.red)) return
    const balanced = counts.blue === counts.red
    if (!balanced) return
    if (!anchorsOf(galaxy, ids)) return

    // 战场必须是局部小图：跨度太大宁可走领地配对
    const span = spanOf(galaxy, ids)
    if (span > 1800) return
    // 双方重心必须分居战场两端，不能你中有我
    const separation = sideSeparation(galaxy, ids)
    if (separation < 0.3) return

    // 越紧凑越好：避免把战场拉成横跨大半张星系的长条
    const score =
      3 * (ids.length - counts.fought) +
      1.5 * counts.neutral +
      2 * frontierValue(galaxy, ids) +
      2 * separation -
      0.5 * counts.fought -
      Math.abs(ids.length - targetSize) * 0.6 -
      span / 220
    if (!best || score > best.score) {
      best = { ids, score, balanced }
    }
  }

  const walk = (sectorIds: number[], candidates: number[], depth: number): void => {
    const key = [...sectorIds].sort((a, b) => a - b).join(',')
    if (walked.has(key)) return
    walked.add(key)
    evaluate(sectorIds)
    if (depth >= 4) return
    for (const next of candidates) {
      const sector = sectors[next]
      if (!sector) continue
      const expanded = [...sectorIds, next]
      const nextCandidates = [...candidates.filter((id) => id !== next)]
      for (const neighbor of sector.neighbors) {
        if (!sectorIds.includes(neighbor) && !nextCandidates.includes(neighbor)) {
          nextCandidates.push(neighbor)
        }
      }
      walk(expanded, nextCandidates, depth + 1)
    }
  }

  for (let i = 0; i < sectors.length; i++) {
    walk([i], [...(sectors[i] as Sector).neighbors], 1)
  }

  if (!best) return null
  const chosen = best as { ids: number[]; balanced: boolean }
  const anchors = anchorsOf(galaxy, chosen.ids)
  if (!anchors) return null
  return {
    planets: chosen.ids,
    anchors,
    balanced: chosen.balanced,
    large: chosen.ids.length > BATTLE_SOFT_MAX,
  }
}

/** 领地：按行星距离连通、同阵营 */
function territories(galaxy: Galaxy): Array<{ owner: Owner; planets: number[] }> {
  const planets = galaxy.planets
  const seen = new Set<number>()
  const result: Array<{ owner: Owner; planets: number[] }> = []
  for (const start of planets) {
    if (start.owner === OWNER.neutral || seen.has(start.id)) continue
    const list: number[] = []
    const stack = [start.id]
    seen.add(start.id)
    while (stack.length > 0) {
      const id = stack.pop() as number
      list.push(id)
      const current = planetOf(galaxy, id)
      for (const other of planets) {
        if (other.owner !== current.owner || seen.has(other.id)) continue
        if (dist(current.x, current.y, other.x, other.y) < 650) {
          seen.add(other.id)
          stack.push(other.id)
        }
      }
    }
    result.push({ owner: start.owner, planets: list })
  }
  return result
}

function selectByTerritories(galaxy: Galaxy): Battlefield | null {
  const groups = territories(galaxy)
  const blue = groups.filter((group) => group.owner === OWNER.player)
  const red = groups.filter((group) => group.owner === OWNER.enemy)
  if (blue.length === 0 || red.length === 0) return null

  let mergePair: { blue: number[]; red: number[]; score: number } | null = null
  let normal: { ids: number[]; anchors: { player: number; enemy: number }; score: number } | null =
    null

  for (const b of blue) {
    for (const r of red) {
      let gap = Infinity
      for (const idB of b.planets) {
        const pb = planetOf(galaxy, idB)
        for (const idR of r.planets) {
          const pr = planetOf(galaxy, idR)
          gap = Math.min(gap, dist(pb.x, pb.y, pr.x, pr.y))
        }
      }
      const n = Math.min(b.planets.length, r.planets.length, BATTLE_SIDE_MAX)
      if (n < 1) continue
      const blueSlice = borderSlice(galaxy, b.planets, r.planets, n)
      const redSlice = borderSlice(galaxy, r.planets, b.planets, n)
      const ids = fillNeutrals(
        galaxy,
        [
          ...blueSlice,
          ...redSlice,
          ...neutralPlanetsBetween(galaxy, blueSlice, redSlice).slice(0, 2),
        ],
        BATTLE_SOFT_MIN,
      )
      const anchors = anchorsOf(galaxy, ids)
      if (!anchors) continue
      const separation = sideSeparation(galaxy, ids)
      const score = separation * 10 - gap / 300
      if (!normal || score > normal.score) normal = { ids, anchors, score }

      const mergeScore = -gap + Math.min(b.planets.length, r.planets.length) * 4
      if (!mergePair || mergeScore > mergePair.score) {
        mergePair = { blue: b.planets, red: r.planets, score: mergeScore }
      }
    }
  }

  if (!mergePair) return null

  // 拆分代价过高：两片领地整块再打，不设上限
  const mergeCount = Math.min(mergePair.blue.length, mergePair.red.length, BATTLE_SOFT_MAX)
  if (mergeCount > 0 && shouldMergeWhole(galaxy, mergePair.blue, mergePair.red, mergeCount)) {
    const ids = [
      ...mergePair.blue,
      ...mergePair.red,
      ...neutralPlanetsBetween(galaxy, mergePair.blue, mergePair.red),
    ]
    const anchors = anchorsOf(galaxy, ids)
    if (!anchors) return null
    const counts = countsOf(galaxy, ids)
    return { planets: ids, anchors, balanced: counts.blue === counts.red, large: true }
  }

  // 常规配对：取“双方重心最分开”的那一对领地
  if (!normal) return null
  return {
    planets: normal.ids,
    anchors: normal.anchors,
    balanced: true,
    large: false,
  }
}

/** 夹在两片领地之间的中立星（不计入平衡） */
function neutralPlanetsBetween(galaxy: Galaxy, blue: number[], red: number[]): number[] {
  const result: number[] = []
  for (const planet of galaxy.planets) {
    if (planet.owner !== OWNER.neutral) continue
    if (minGapTo(galaxy, planet.id, blue) > 650) continue
    if (minGapTo(galaxy, planet.id, red) > 650) continue
    result.push(planet.id)
  }
  return result
}

/** 战场太小时，用离战场最近的中立星补到常规规模，避免出现 3 颗星的小图 */
function fillNeutrals(galaxy: Galaxy, ids: number[], target: number): number[] {
  if (ids.length >= target) return ids
  const selected = new Set(ids)
  const candidates = galaxy.planets
    .filter((planet) => planet.owner === OWNER.neutral && !selected.has(planet.id))
    .map((planet) => ({ id: planet.id, gap: minGapTo(galaxy, planet.id, ids) }))
    .sort((a, b) => a.gap - b.gap)

  const result = [...ids]
  for (const candidate of candidates) {
    if (result.length >= target) break
    result.push(candidate.id)
  }
  return result
}

/** 裁切后剩下的领地小于这个规模，视为“被切碎” */
const SLIVER = 3

/** 两片领地之间最近的一对行星的中点：战场围绕这个接触点展开 */
function contactOf(
  galaxy: Galaxy,
  territory: number[],
  others: number[],
): { x: number; y: number } {
  let best = Infinity
  let point = { x: 0, y: 0 }
  for (const idA of territory) {
    const a = planetOf(galaxy, idA)
    for (const idB of others) {
      const b = planetOf(galaxy, idB)
      const d = dist(a.x, a.y, b.x, b.y)
      if (d < best) {
        best = d
        point = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }
      }
    }
  }
  return point
}

/** 从领地靠近接触点的一侧取 n 颗，并保证取出的部分在领地内连续、尽量紧凑 */
function borderSlice(
  galaxy: Galaxy,
  territory: number[],
  others: number[],
  count: number,
): number[] {
  if (count <= 0) return []
  if (count >= territory.length) return [...territory]

  const contact = contactOf(galaxy, territory, others)
  const distanceToContact = (id: number): number => {
    const planet = planetOf(galaxy, id)
    return dist(planet.x, planet.y, contact.x, contact.y)
  }
  const ordered = [...territory].sort((a, b) => distanceToContact(a) - distanceToContact(b))
  const start = ordered[0] as number
  const slice = [start]
  const taken = new Set<number>([start])

  while (slice.length < count) {
    let best = -1
    let bestDistance = Infinity
    for (const id of slice) {
      const planet = planetOf(galaxy, id)
      for (const candidate of territory) {
        if (taken.has(candidate)) continue
        const other = planetOf(galaxy, candidate)
        // 只沿领地内部连通关系扩展
        if (dist(planet.x, planet.y, other.x, other.y) >= 650) continue
        const d = distanceToContact(candidate)
        if (d < bestDistance) {
          bestDistance = d
          best = candidate
        }
      }
    }
    if (best < 0) {
      // 领地本身不连通：退化为按接触点距离补足，至少保持数量
      for (const candidate of ordered) {
        if (taken.has(candidate)) continue
        best = candidate
        break
      }
    }
    if (best < 0) break
    taken.add(best)
    slice.push(best)
  }
  return slice
}

/** 从领地边缘取走 taken 后，剩余部分是否碎成多块或只剩小条 */
function cutLeavesFragments(galaxy: Galaxy, territory: number[], taken: number[]): boolean {
  const removed = new Set(taken)
  const remainder = territory.filter((id) => !removed.has(id))
  if (remainder.length === 0) return false
  if (remainder.length < SLIVER) return true

  const seen = new Set<number>()
  let components = 0
  for (const start of remainder) {
    if (seen.has(start)) continue
    components += 1
    const stack = [start]
    seen.add(start)
    while (stack.length > 0) {
      const id = stack.pop() as number
      const planet = planetOf(galaxy, id)
      for (const otherId of remainder) {
        if (seen.has(otherId)) continue
        const other = planetOf(galaxy, otherId)
        if (dist(planet.x, planet.y, other.x, other.y) < 650) {
          seen.add(otherId)
          stack.push(otherId)
        }
      }
    }
  }
  return components > 1
}

/**
 * 是否应该改成“两片领地整块对打”。
 * 条件：至少一方超过软上限、两片领地都已打过、且按常规裁切会在某片剩余部分留下碎片。
 */
function shouldMergeWhole(
  galaxy: Galaxy,
  blue: number[],
  red: number[],
  takeCount: number,
): boolean {
  if (blue.length <= BATTLE_SOFT_MAX && red.length <= BATTLE_SOFT_MAX) return false
  if (blue.length + red.length <= BATTLE_SOFT_MAX) return false

  const replayed = (ids: number[]): boolean => {
    let fought = 0
    for (const id of ids) {
      if (planetOf(galaxy, id).fought > 0) fought += 1
    }
    return fought * 2 >= ids.length
  }
  if (!replayed(blue) || !replayed(red)) return false

  const blueCut = borderSlice(galaxy, blue, red, takeCount)
  const redCut = borderSlice(galaxy, red, blue, takeCount)
  return (
    cutLeavesFragments(galaxy, blue, blueCut) ||
    cutLeavesFragments(galaxy, red, redCut)
  )
}

function minGapTo(galaxy: Galaxy, id: number, others: number[]): number {
  const planet = planetOf(galaxy, id)
  let best = Infinity
  for (const otherId of others) {
    const other = planetOf(galaxy, otherId)
    best = Math.min(best, dist(planet.x, planet.y, other.x, other.y))
  }
  return best
}

function selectUnbalanced(galaxy: Galaxy): Battlefield | null {
  const groups = territories(galaxy)
  const blue = groups.filter((group) => group.owner === OWNER.player)
  const red = groups.filter((group) => group.owner === OWNER.enemy)
  if (blue.length === 0 || red.length === 0) return null

  let best: { blue: number[]; red: number[]; score: number } | null = null
  for (const b of blue) {
    for (const r of red) {
      let gap = Infinity
      for (const idB of b.planets) {
        const pb = planetOf(galaxy, idB)
        for (const idR of r.planets) {
          const pr = planetOf(galaxy, idR)
          gap = Math.min(gap, dist(pb.x, pb.y, pr.x, pr.y))
        }
      }
      const score = -gap
      if (!best || score > best.score) best = { blue: b.planets, red: r.planets, score }
    }
  }
  if (!best) return null
  const blueSlice = borderSlice(
    galaxy,
    best.blue,
    best.red,
    Math.min(best.blue.length, BATTLE_SIDE_MAX),
  )
  const redSlice = borderSlice(
    galaxy,
    best.red,
    best.blue,
    Math.min(best.red.length, BATTLE_SIDE_MAX),
  )
  const ids = fillNeutrals(galaxy, [...blueSlice, ...redSlice], BATTLE_SOFT_MIN)
  const anchors = anchorsOf(galaxy, ids)
  if (!anchors) return null
  const counts = countsOf(galaxy, ids)
  return { planets: ids, anchors, balanced: counts.blue === counts.red, large: false }
}

/** 敌方清空后清剿剩余中立星的单向战场（锚点 enemy = -1） */
function selectCleanup(galaxy: Galaxy): Battlefield | null {
  const playerIds = galaxy.planets
    .filter((planet) => planet.owner === OWNER.player)
    .map((planet) => planet.id)
  const neutralIds = galaxy.planets
    .filter((planet) => planet.owner === OWNER.neutral)
    .map((planet) => planet.id)
  if (playerIds.length === 0 || neutralIds.length === 0) return null

  const orderedNeutral = [...neutralIds].sort(
    (a, b) => minGapTo(galaxy, a, playerIds) - minGapTo(galaxy, b, playerIds),
  )
  const seed = planetOf(galaxy, orderedNeutral[0] as number)
  const candidates = [...playerIds, ...neutralIds].sort((a, b) => {
    const pa = planetOf(galaxy, a)
    const pb = planetOf(galaxy, b)
    return dist(seed.x, seed.y, pa.x, pa.y) - dist(seed.x, seed.y, pb.x, pb.y)
  })
  const ids = candidates.slice(0, Math.min(BATTLE_SOFT_MAX, candidates.length))

  const anchor =
    [...playerIds].sort(
      (a, b) => minGapTo(galaxy, a, neutralIds) - minGapTo(galaxy, b, neutralIds),
    )[0] ?? -1
  if (anchor < 0) return null

  const hasNeutral = ids.some((id) => planetOf(galaxy, id).owner === OWNER.neutral)
  const hasPlayer = ids.some((id) => planetOf(galaxy, id).owner === OWNER.player)
  if (!hasNeutral) ids.push(orderedNeutral[0] as number)
  if (!hasPlayer) ids[ids.length - 1] = anchor

  return {
    planets: [...new Set(ids)],
    anchors: { player: anchor, enemy: -1 },
    balanced: false,
    large: false,
  }
}

// ---------------------------------------------------------------- 战斗接入

export function battlefieldStats(galaxy: Galaxy, battlefield: Battlefield): GalaxyStats {
  return galaxyStats({
    ...galaxy,
    planets: battlefield.planets.map((id) => planetOf(galaxy, id)),
  })
}

/** 把星系战场实例化成 Battle 可用的行星数组 */
export function buildBattle(
  galaxy: Galaxy,
  battlefield: Battlefield,
  battleIndex: number,
): BattleSetup {
  // 兜底：存档里残留的单边战场（没有对手）在开打前先并进对面
  const field = ensureBothSides(galaxy, battlefield)
  const localToGalaxy = field.planets
  const stats = galaxyStats(galaxy)
  const crisis = Math.max(-1, Math.min(1, (stats.player - stats.enemy) / Math.max(1, stats.player + stats.enemy)))
  const ai = aiStrengthOf(battleIndex, crisis)
  const tier = aiTierOf(battleIndex, crisis)
  const cap = Math.min(120, 60 + battleIndex * 4)

  const planets: Planet[] = localToGalaxy.map((galaxyId, localId) => {
    const source = planetOf(galaxy, galaxyId)
    const isPlayerAnchor = galaxyId === field.anchors.player
    const isEnemyAnchor = galaxyId === field.anchors.enemy
    const stacks = source.stacks.map((stack) => ({ ...stack }))
    const extraCap = source.gold || source.resource !== null ? 10 + (galaxyId % 11) : 0
    if (source.fought === 0 && (isPlayerAnchor || isEnemyAnchor) && stacks.length > 0) {
      const first = stacks[0] as UnitStack
      first.count = 20
      first.topHp = unitHp(first.typeId, first.tier)
    }
    return {
      id: localId,
      x: source.x,
      y: source.y,
      r: source.r,
      owner: source.owner,
      home: isPlayerAnchor,
      kind: source.kind,
      resource: source.resource,
      gold: source.gold,
      stacks,
      activeType: source.activeType,
      activeTier: source.activeTier ?? 1,
      manual: source.manual ?? false,
      prodAcc: 0,
      baseProd: 1,
      garrisonCap: GARRISON_CAP_BASE + extraCap,
      extraCap,
      frozenUntil: 0,
      swarmReturnBuffer: 0,
      lastAttacker: source.owner,
      siegeBy: null,
      siegeTimer: 0,
      colonyMark: null,
    }
  })

  const config: LevelConfig = {
    level: battleIndex + 1,
    planets: planets.length,
    enemies: planets.filter((planet) => planet.owner === OWNER.enemy).length,
    gold: planets.filter((planet) => planet.gold).length,
    cap,
    ai,
    tier,
  }

  const tuned = applyDifficulty(config)
  if (contactAiEnabled(battleIndex)) tuned.contact = true
  return { battlefield: field, planets, localToGalaxy, config: tuned }
}

/** 把战场结果写回星系 */
export function applyBattleResult(
  galaxy: Galaxy,
  localToGalaxy: number[],
  planets: Planet[],
): void {
  planets.forEach((planet, localId) => {
    const galaxyId = localToGalaxy[localId]
    if (galaxyId === undefined) return
    const target = planetOf(galaxy, galaxyId)
    target.owner = planet.owner
    target.activeType = planet.activeType
    target.activeTier = planet.activeTier ?? target.activeTier ?? 1
    target.manual = planet.manual ?? target.manual ?? false
    target.stacks = planet.stacks.map((stack) => ({ ...stack }))
    target.fought += 1
  })
}
