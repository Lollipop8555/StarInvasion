import { ZONE_RADIUS } from '../constants'
import type { Planet, Zone } from './types'

export function createZones(planets: readonly Planet[]): Zone[] {
  return planets.map((planet) => ({
    planetId: planet.id,
    x: planet.x,
    y: planet.y,
    r: ZONE_RADIUS,
    occupancy: [0, 0, 0],
    incoming: [],
    splitQueue: [],
    ships: [],
    clearSince: 0,
    lastEnemyAt: -999,
    defenseAcc: 0,
    threatened: false,
    splitTimer: 0,
    centroids: [
      { x: 0, y: 0, count: 0 },
      { x: 0, y: 0, count: 0 },
      { x: 0, y: 0, count: 0 },
    ],
  }))
}

/** 返回命中的战场下标，未命中返回 -1。战场圆互不重叠，最多命中一个。 */
export function zoneIndexAt(zones: readonly Zone[], x: number, y: number): number {
  for (let i = 0; i < zones.length; i++) {
    const zone = zones[i] as Zone
    const dx = x - zone.x
    const dy = y - zone.y
    if (dx * dx + dy * dy <= zone.r * zone.r) return i
  }
  return -1
}
