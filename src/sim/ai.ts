import { distance } from './math'
import { garrisonCount } from './planet'
import type { Planet } from './types'
import { OWNER } from './types'

/**
 * 敌方选靶：偏好"弱、近、值钱"的星球。
 * 只做单步评估，靠出兵频率与数量形成压力。
 */
export function pickTarget(source: Planet, planets: readonly Planet[]): Planet | null {
  let best: Planet | null = null
  let bestScore = -Infinity

  for (const planet of planets) {
    if (planet.owner === source.owner) continue

    const dist = distance(source.x, source.y, planet.x, planet.y) || 1
    const strength = garrisonCount(planet)
    const weakness = 1 / (1 + strength * 0.12)
    const proximity = 620 / (dist + 260)
    const gold = planet.gold ? 1.5 : 1
    const priority = planet.owner === OWNER.player ? 1.15 : 1
    const score = weakness * proximity * gold * priority

    if (score > bestScore) {
      bestScore = score
      best = planet
    }
  }

  return best
}
