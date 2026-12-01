import type { Planet, Ship } from './types'

/** 绕后时与目标点的距离 */
const REAR_OFFSET = 90
/** 判断"已到达绕后点"的容差 */
const REAR_REACHED = 60

export interface Centroid {
  x: number
  y: number
  count: number
}

/**
 * 计算行军航点。行为只影响航点，不改变物理与碰撞。
 * 每 0.2s 重算一次即可（按 id 错峰）。
 */
export function computeWaypoint(
  ship: Ship,
  planet: Planet,
  foe: Centroid | null,
  random: () => number,
): { x: number; y: number } {
  const hasFoe = foe !== null && foe.count > 0

  switch (ship.behaviorId) {
    case 'screen': {
      // 主动压向敌群，站到最前面
      if (hasFoe) return { x: (foe as Centroid).x, y: (foe as Centroid).y }
      return { x: planet.x, y: planet.y }
    }

    case 'flank': {
      // 绕到敌群背面，再切入
      if (hasFoe) {
        const centroid = foe as Centroid
        const dx = centroid.x - planet.x
        const dy = centroid.y - planet.y
        const dist = Math.hypot(dx, dy) || 1
        const rearX = centroid.x + (dx / dist) * REAR_OFFSET
        const rearY = centroid.y + (dy / dist) * REAR_OFFSET
        if (Math.hypot(ship.x - rearX, ship.y - rearY) > REAR_REACHED) {
          return { x: rearX, y: rearY }
        }
      }
      return { x: planet.x, y: planet.y }
    }

    case 'support': {
      // 从敌人来的方向绕开，停在星球背侧
      if (hasFoe) {
        const centroid = foe as Centroid
        const dx = planet.x - centroid.x
        const dy = planet.y - centroid.y
        const dist = Math.hypot(dx, dy) || 1
        const radius = planet.r + 60
        return { x: planet.x + (dx / dist) * radius, y: planet.y + (dy / dist) * radius }
      }
      return { x: planet.x, y: planet.y }
    }

    case 'disrupt': {
      // 贴地低空盘旋
      const angle = Math.atan2(ship.y - planet.y, ship.x - planet.x) + 0.5
      const radius = planet.r + 14
      return { x: planet.x + Math.cos(angle) * radius, y: planet.y + Math.sin(angle) * radius }
    }

    case 'swarm': {
      // 随机漂移，配合分离力铺满空间
      const angle = random() * Math.PI * 2
      const radius = planet.r * 0.6 * random()
      return { x: planet.x + Math.cos(angle) * radius, y: planet.y + Math.sin(angle) * radius }
    }

    default:
      return { x: planet.x, y: planet.y }
  }
}
