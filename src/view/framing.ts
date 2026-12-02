/** 战场取景：把一组世界坐标围成一个盒，算出"一屏装下"需要的缩放 */

import { segmentCircleHit } from '../sim/math'

export interface FramingBox {
  x: number
  y: number
  w: number
  h: number
}

/** 包围盒（世界坐标，含每颗星自己的半径） */
export function boundsOf(points: ReadonlyArray<{ x: number; y: number; r?: number }>): FramingBox {
  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  for (const point of points) {
    const r = point.r ?? 0
    if (point.x - r < minX) minX = point.x - r
    if (point.y - r < minY) minY = point.y - r
    if (point.x + r > maxX) maxX = point.x + r
    if (point.y + r > maxY) maxY = point.y + r
  }
  return { x: minX, y: minY, w: Math.max(1, maxX - minX), h: Math.max(1, maxY - minY) }
}

/**
 * 视口（CSS 像素）装下整个包围盒所需的缩放。
 * pad 是留给星球描边、标签的余量（世界像素）。
 */
export function fitZoomFor(box: FramingBox, viewWidth: number, viewHeight: number, pad: number): number {
  return Math.min(
    viewWidth / (box.w + pad * 2),
    viewHeight / (box.h + pad * 2),
  )
}


/** 拖拽终点判定所需的最小星球形状 */
export interface DragPlanet {
  id: number
  x: number
  y: number
  r: number
}

/**
 * 指针落在哪颗星球上：取"最靠近指针"的那颗，而不是数组里第一个命中的。
 *
 * 星球挨得近时判定圈会重叠，按先来后到取会把点击判给相邻的星，
 * 于是"从 A 拖"变成了"从 B 拖"。
 */
export function pickPlanetAt<T extends DragPlanet>(
  planets: readonly T[],
  x: number,
  y: number,
  hitScale: number,
): T | null {
  let best: T | null = null
  let bestScore = Infinity
  for (const planet of planets) {
    const radius = planet.r * hitScale
    const dx = x - planet.x
    const dy = y - planet.y
    const d2 = dx * dx + dy * dy
    if (d2 > radius * radius) continue
    // 归一化距离：以各自判定半径为单位，避免大星球靠半径占便宜
    const score = d2 / (radius * radius)
    if (score < bestScore) {
      bestScore = score
      best = planet
    }
  }
  return best
}

/**
 * 拖拽终点：起点固定，终点只由指针决定。
 *
 * 不能沿拖拽线段收集"途经的己方星"——A→C 的路径擦过 B 时，
 * B 只是挡在中间，不应该也被当成发兵源。
 *
 * 优先取指针落点所在的星球；指针在空白处时，取线段最后穿过的那颗。
 */
export function pickDragTarget<T extends DragPlanet>(
  source: T,
  planets: readonly T[],
  x: number,
  y: number,
  hitScale: number,
): T | null {
  const direct = pickPlanetAt(planets, x, y, hitScale)
  if (direct && direct.id !== source.id) return direct

  let last: T | null = null
  let lastT = -1
  for (const planet of planets) {
    if (planet.id === source.id) continue
    const t = segmentCircleHit(source.x, source.y, x, y, planet.x, planet.y, planet.r * hitScale)
    if (t > lastT) {
      lastT = t
      last = planet
    }
  }
  return last
}
