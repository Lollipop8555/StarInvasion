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

/**
 * 真正的圆角多边形：每个顶点用圆弧倒角，圆弧半径按相邻边长自适应，
 * 尖角一定被完全磨掉，且不会像二次曲线近似那样在锐角处扭曲。
 */
export function roundPolygon(points: ReadonlyArray<Point>, radius: number, steps = 8): Point[] {
  const n = points.length
  if (n < 3) return points.map((p) => [p[0], p[1]] as Point)

  let area = 0
  for (let i = 0; i < n; i++) {
    const a = points[i] as Point
    const b = points[(i + 1) % n] as Point
    area += a[0] * b[1] - b[0] * a[1]
  }
  const orient = area >= 0 ? 1 : -1
  const out: Point[] = []

  for (let i = 0; i < n; i++) {
    const prev = points[(i - 1 + n) % n] as Point
    const cur = points[i] as Point
    const next = points[(i + 1) % n] as Point

    const vx1 = prev[0] - cur[0]
    const vy1 = prev[1] - cur[1]
    const vx2 = next[0] - cur[0]
    const vy2 = next[1] - cur[1]
    const len1 = Math.hypot(vx1, vy1) || 1
    const len2 = Math.hypot(vx2, vy2) || 1

    const dot = Math.max(-1, Math.min(1, (vx1 * vx2 + vy1 * vy2) / (len1 * len2)))
    const alpha = Math.acos(dot)
    const half = alpha / 2
    const tanHalf = Math.max(Math.tan(half), 1e-4)

    const d1x = cur[0] - prev[0]
    const d1y = cur[1] - prev[1]
    const d2x = next[0] - cur[0]
    const d2y = next[1] - cur[1]
    const turn = d1x * d2y - d1y * d2x
    const convex = turn * orient > 0
    const bisectSign = convex ? 1 : -1

    const tangent = Math.min(radius / tanHalf, len1 / 2, len2 / 2)
    const arcR = tangent * tanHalf
    const centerDist = arcR / Math.max(Math.sin(half), 1e-4)

    const bx = (vx1 / len1 + vx2 / len2) * bisectSign
    const by = (vy1 / len1 + vy2 / len2) * bisectSign
    const bLen = Math.hypot(bx, by) || 1
    const cx = cur[0] + (bx / bLen) * centerDist
    const cy = cur[1] + (by / bLen) * centerDist

    const p1: Point = [cur[0] + (vx1 / len1) * tangent, cur[1] + (vy1 / len1) * tangent]
    const p2: Point = [cur[0] + (vx2 / len2) * tangent, cur[1] + (vy2 / len2) * tangent]

    const a1 = Math.atan2(p1[1] - cy, p1[0] - cx)
    const a2 = Math.atan2(p2[1] - cy, p2[0] - cx)
    let delta = a2 - a1
    while (delta <= -Math.PI) delta += Math.PI * 2
    while (delta > Math.PI) delta -= Math.PI * 2

    out.push(p1)
    for (let s = 1; s <= steps; s++) {
      const angle = a1 + (delta * s) / steps
      out.push([cx + Math.cos(angle) * arcR, cy + Math.sin(angle) * arcR])
    }
    out.push(p2)
  }

  return out
}
