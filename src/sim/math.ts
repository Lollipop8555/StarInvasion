/** 定点数与几何工具。sim 层只用这里的基础函数，避免引入 Phaser。 */

/** 定点倍率：1 点血量 = 100 */
export const FP = 100

export function clamp(value: number, min: number, max: number): number {
  return value < min ? min : value > max ? max : value
}

export function distSq(ax: number, ay: number, bx: number, by: number): number {
  const dx = ax - bx
  const dy = ay - by
  return dx * dx + dy * dy
}

export function distance(ax: number, ay: number, bx: number, by: number): number {
  return Math.sqrt(distSq(ax, ay, bx, by))
}

/** 点到线段的最短距离 */
export function distToSegment(
  px: number,
  py: number,
  ax: number,
  ay: number,
  bx: number,
  by: number,
): number {
  const dx = bx - ax
  const dy = by - ay
  const lenSq = dx * dx + dy * dy
  if (lenSq === 0) return distance(px, py, ax, ay)
  let t = ((px - ax) * dx + (py - ay) * dy) / lenSq
  t = clamp(t, 0, 1)
  return distance(px, py, ax + dx * t, ay + dy * t)
}

/**
 * 线段与圆是否相交，返回沿线段最先命中的参数 t∈[0,1]，未命中返回 -1。
 * 用于拖拽判定与高速飞船的扫掠检测。
 */
export function segmentCircleHit(
  ax: number,
  ay: number,
  bx: number,
  by: number,
  cx: number,
  cy: number,
  radius: number,
): number {
  const dx = bx - ax
  const dy = by - ay
  const fx = ax - cx
  const fy = ay - cy
  const a = dx * dx + dy * dy
  const b = 2 * (fx * dx + fy * dy)
  const c = fx * fx + fy * fy - radius * radius

  if (c <= 0) return 0
  if (a === 0) return -1

  const disc = b * b - 4 * a * c
  if (disc < 0) return -1

  const sqrtDisc = Math.sqrt(disc)
  const t1 = (-b - sqrtDisc) / (2 * a)
  const t2 = (-b + sqrtDisc) / (2 * a)

  if (t1 >= 0 && t1 <= 1) return t1
  if (t2 >= 0 && t2 <= 1) return t2
  return -1
}

export function angleTo(ax: number, ay: number, bx: number, by: number): number {
  return Math.atan2(by - ay, bx - ax)
}
