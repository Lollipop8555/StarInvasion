/** 惯性/朝向的纯数学工具：不依赖 Battle，方便单测。 */

const TWO_PI = Math.PI * 2

/** 把角度归一化到 [-π, π] */
export function normalizeAngle(angle: number): number {
  let value = angle % TWO_PI
  if (value > Math.PI) value -= TWO_PI
  if (value < -Math.PI) value += TWO_PI
  return value
}

/** target 相对 current 的最短角差 */
export function angleDiff(target: number, current: number): number {
  return normalizeAngle(target - current)
}

/** 以 maxStep 为上限，把 current 转向 target */
export function rotateTowards(current: number, target: number, maxStep: number): number {
  const diff = angleDiff(target, current)
  const step = Math.max(0, maxStep)
  if (Math.abs(diff) <= step) return target
  return current + Math.sign(diff) * step
}

/** 以 maxDelta 为上限，把 current 逼近 target */
export function approach(current: number, target: number, maxDelta: number): number {
  const delta = Math.max(0, maxDelta)
  if (current < target) return Math.min(target, current + delta)
  return Math.max(target, current - delta)
}

/** 目标方向是否落在射界内（半角，弧度） */
export function withinArc(heading: number, targetAngle: number, halfAngle: number): boolean {
  if (halfAngle >= Math.PI) return true
  return Math.abs(angleDiff(targetAngle, heading)) <= halfAngle
}
