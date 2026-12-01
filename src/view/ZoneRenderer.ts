import Phaser from 'phaser'
import type { Battle } from '../sim/battle'
import { COLORS, ownerColor } from './palette'

const SEGMENTS = 48

/** 战场：一圈虚线，只表示部署范围（交战已是全局视野） */
export class ZoneRenderer {
  private readonly gfx: Phaser.GameObjects.Graphics

  constructor(scene: Phaser.Scene) {
    this.gfx = scene.add.graphics().setDepth(0)
  }

  sync(battle: Battle): void {
    const g = this.gfx
    g.clear()

    for (const zone of battle.zones) {
      const active = zone.occupancy[0] > 0 || zone.occupancy[1] > 0
      const planet = battle.planets[zone.planetId]
      const color = planet ? ownerColor(planet.owner) : COLORS.grid

      // 外圈：虚线
      g.lineStyle(1.5, color, active ? 0.16 : 0.07)
      const step = (Math.PI * 2) / SEGMENTS
      for (let i = 0; i < SEGMENTS; i += 2) {
        g.beginPath()
        g.arc(zone.x, zone.y, zone.r, i * step, (i + 1) * step)
        g.strokePath()
      }
    }
  }
}
