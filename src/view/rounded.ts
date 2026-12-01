export type Point = [number, number]

/**
 * 把多边形顶点采样成圆角轮廓（二次曲线近似圆弧）。
 * 返回的折线首尾由 closePath 闭合，采样点直接用于画路径或量包围盒。
 */
export function roundedOutline(
  points: ReadonlyArray<Point>,
  radius: number,
  steps = 6,
): Point[] {
  const n = points.length
  const out: Point[] = []

  for (let i = 0; i < n; i++) {
    const prev = points[(i - 1 + n) % n] as Point
    const cur = points[i] as Point
    const next = points[(i + 1) % n] as Point

    const lenPrev = Math.hypot(prev[0] - cur[0], prev[1] - cur[1]) || 1
    const lenNext = Math.hypot(next[0] - cur[0], next[1] - cur[1]) || 1
    const v1 = { x: (prev[0] - cur[0]) / lenPrev, y: (prev[1] - cur[1]) / lenPrev }
    const v2 = { x: (next[0] - cur[0]) / lenNext, y: (next[1] - cur[1]) / lenNext }

    const dot = Math.max(-1, Math.min(1, v1.x * v2.x + v1.y * v2.y))
    const theta = Math.acos(dot)
    const tangent = Math.min(radius / Math.max(0.05, Math.tan(theta / 2)), lenPrev / 2, lenNext / 2)

    const p1: Point = [cur[0] + v1.x * tangent, cur[1] + v1.y * tangent]
    const p2: Point = [cur[0] + v2.x * tangent, cur[1] + v2.y * tangent]

    out.push(p1)
    for (let s = 1; s <= steps; s++) {
      const t = s / steps
      const mt = 1 - t
      out.push([
        mt * mt * p1[0] + 2 * mt * t * cur[0] + t * t * p2[0],
        mt * mt * p1[1] + 2 * mt * t * cur[1] + t * t * p2[1],
      ])
    }
  }
  return out
}

export interface Bounds {
  minX: number
  minY: number
  maxX: number
  maxY: number
  width: number
  height: number
  cx: number
  cy: number
}

export function boundsOf(points: ReadonlyArray<Point>): Bounds {
  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  for (const [x, y] of points) {
    if (x < minX) minX = x
    if (y < minY) minY = y
    if (x > maxX) maxX = x
    if (y > maxY) maxY = y
  }
  return {
    minX,
    minY,
    maxX,
    maxY,
    width: maxX - minX,
    height: maxY - minY,
    cx: (minX + maxX) / 2,
    cy: (minY + maxY) / 2,
  }
}
