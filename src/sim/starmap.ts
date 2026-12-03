import {
  WORLD_HEIGHT,
  WORLD_WIDTH,
  MIN_PLANET_DIST,
  GARRISON_CAP_BASE,
  RESOURCE_EXTRA_CAP_MIN,
  RESOURCE_EXTRA_CAP_MAX,
} from '../constants'
import type { LevelConfig } from '../data/levels'
import { PLANET_KIND_LIST } from '../data/planetKinds'
import type { PlanetKind } from '../data/planetKinds'
import { NON_GOLD_RESOURCES } from '../data/resources'
import type { ResourceId } from '../data/resources'
import { GALAXY_UNIT_ORDER } from '../data/units'
import { FP, clamp } from './math'
import { Rng } from './rng'
import type { Planet, UnitStack, UnitTypeId } from './types'
import { OWNER } from './types'

const MARGIN = 90

interface Point {
  x: number
  y: number
}

/** 选择行列数，使单元格的短边尽可能大 */
function pickRowsCols(count: number, width: number, height: number): { rows: number; cols: number } {
  let best = { rows: 1, cols: count, score: -1 }
  for (let rows = 1; rows <= count; rows++) {
    const cols = Math.ceil(count / rows)
    const score = Math.min(width / cols, height / rows)
    if (score > best.score) best = { rows, cols, score }
  }
  return { rows: best.rows, cols: best.cols }
}

/** 抖动网格 + 松弛：既自然又保证最小间距 */
function layout(rng: Rng, count: number): Point[] {
  const width = WORLD_WIDTH - MARGIN * 2
  const height = WORLD_HEIGHT - MARGIN * 2
  const { rows, cols } = pickRowsCols(count, width, height)
  const cellW = width / cols
  const cellH = height / rows

  const cells: Array<{ col: number; row: number }> = []
  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) cells.push({ col, row })
  }
  rng.shuffle(cells)

  const points: Point[] = cells.slice(0, count).map(({ col, row }) => ({
    x: MARGIN + (col + 0.5) * cellW + rng.range(-0.18, 0.18) * cellW,
    y: MARGIN + (row + 0.5) * cellH + rng.range(-0.18, 0.18) * cellH,
  }))

  for (let iteration = 0; iteration < 240; iteration++) {
    let moved = false
    for (let i = 0; i < points.length; i++) {
      const a = points[i] as Point
      for (let j = i + 1; j < points.length; j++) {
        const b = points[j] as Point
        const dx = b.x - a.x
        const dy = b.y - a.y
        const d = Math.hypot(dx, dy) || 0.001
        if (d < MIN_PLANET_DIST) {
          const push = (MIN_PLANET_DIST - d) * 0.5
          const nx = (dx / d) * push
          const ny = (dy / d) * push
          a.x -= nx
          a.y -= ny
          b.x += nx
          b.y += ny
          moved = true
        }
      }
    }
    for (const p of points) {
      p.x = clamp(p.x, MARGIN, WORLD_WIDTH - MARGIN)
      p.y = clamp(p.y, MARGIN, WORLD_HEIGHT - MARGIN)
    }
    if (!moved) break
  }

  return points
}

function makeStack(typeId: UnitTypeId, tier: number, count: number): UnitStack {
  return { typeId, tier, count, topHp: FP }
}

function dist2(a: Point, b: Point): number {
  const dx = a.x - b.x
  const dy = a.y - b.y
  return dx * dx + dy * dy
}

/**
 * 资源星额外屯军：用种子 + 星球下标做哈希，避免动主 RNG 序列。
 * 这样新增字段不会改变既有星图布局，v1 基线仍可对比。
 */
function extraCapFor(seed: number, index: number): number {
  const span = RESOURCE_EXTRA_CAP_MAX - RESOURCE_EXTRA_CAP_MIN + 1
  const mixed = Math.imul(seed ^ ((index + 1) * 0x9e3779b1), 0x85ebca6b) >>> 0
  return RESOURCE_EXTRA_CAP_MIN + (mixed % span)
}

export function generateStarMap(seed: number, cfg: LevelConfig): Planet[] {
  const rng = new Rng(seed ^ (cfg.level * 0x9e3779b1))
  const points = layout(rng, cfg.planets)

  // 两方母星固定选相距最远的一对星球，避免开局贴脸秒杀
  let anchorA = 0
  let anchorB = 1
  let farthest = -1
  for (let i = 0; i < points.length; i++) {
    for (let j = i + 1; j < points.length; j++) {
      const d2 = dist2(points[i] as Point, points[j] as Point)
      if (d2 > farthest) {
        farthest = d2
        anchorA = i
        anchorB = j
      }
    }
  }

  const sideCount = Math.max(1, Math.min(cfg.enemies, Math.floor((cfg.planets - 1) / 2)))
  const rest = points
    .map((_, index) => index)
    .filter((index) => index !== anchorA && index !== anchorB)

  // 蓝方：母星锚点 + 离它最近的几颗；红方同理，两组不重叠
  const playerIndices = [anchorA]
  const byPlayer = [...rest].sort(
    (x, y) =>
      dist2(points[x] as Point, points[anchorA] as Point) -
      dist2(points[y] as Point, points[anchorA] as Point),
  )
  for (const index of byPlayer) {
    if (playerIndices.length >= sideCount) break
    playerIndices.push(index)
  }
  const playerSet = new Set(playerIndices)

  const enemyIndices = [anchorB]
  const byEnemy = rest
    .filter((index) => !playerSet.has(index))
    .sort(
      (x, y) =>
        dist2(points[x] as Point, points[anchorB] as Point) -
        dist2(points[y] as Point, points[anchorB] as Point),
    )
  for (const index of byEnemy) {
    if (enemyIndices.length >= sideCount) break
    enemyIndices.push(index)
  }
  const enemySet = new Set(enemyIndices)

  const goldPool = rng.shuffle(
    points.map((_, index) => index).filter((index) => !playerSet.has(index) && !enemySet.has(index)),
  )
  const goldIndices = new Set(goldPool.slice(0, cfg.gold))

  // 非母星的普通星里再随机挑几颗做资源星；金矿本身也算资源星
  const reserved = new Set([anchorA, anchorB, ...goldIndices])
  const candidates = points.map((_, index) => index).filter((index) => !reserved.has(index))
  const resourceCount = Math.min(candidates.length, 1 + Math.floor((cfg.level - 1) / 3))
  const resourceByIndex = new Map<number, ResourceId>()
  for (const index of rng.shuffle(candidates).slice(0, resourceCount)) {
    resourceByIndex.set(index, NON_GOLD_RESOURCES[rng.int(0, NON_GOLD_RESOURCES.length)] as ResourceId)
  }

  return points.map((point, index) => {
    const isPlayerHome = index === anchorA
    const isEnemyHome = index === anchorB
    const isPlayer = playerSet.has(index)
    const isEnemy = enemySet.has(index)
    const isGold = goldIndices.has(index)
    const isResource = isGold || resourceByIndex.has(index)
    const extraCap = isResource ? extraCapFor(seed, index) : 0

    const owner = isPlayer ? OWNER.player : isEnemy ? OWNER.enemy : OWNER.neutral
    const r = 28 + rng.range(0, 8) + (isGold ? 2 : 0)

    const garrison = isPlayerHome || isEnemyHome
      ? 20
      : isPlayer
        ? rng.int(18, 27)
        : isEnemy
          ? rng.int(20, 29)
          : rng.int(56, 61)
    const activeType = isPlayerHome
      ? 'striker'
      : (GALAXY_UNIT_ORDER[rng.int(0, GALAXY_UNIT_ORDER.length)] as UnitTypeId)

    return {
      id: index,
      x: point.x,
      y: point.y,
      r,
      owner,
      home: isPlayerHome || isEnemyHome,
      kind: PLANET_KIND_LIST[rng.int(0, PLANET_KIND_LIST.length)] as PlanetKind,
      resource: isGold ? 'gold' : (resourceByIndex.get(index) ?? null),
      gold: isGold,
      stacks: [makeStack(activeType, 1, garrison)],
      activeType,
      prodAcc: 0,
      baseProd: 1,
      garrisonCap: GARRISON_CAP_BASE + extraCap,
      extraCap,
      frozenUntil: 0,
      swarmReturnBuffer: 0,
      lastAttacker: owner,
      siegeBy: null,
      siegeTimer: 0,
      colonyMark: null,
    } satisfies Planet
  })
}
