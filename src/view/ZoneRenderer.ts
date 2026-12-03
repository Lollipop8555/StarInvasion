import Phaser from 'phaser'
import type { Battle } from '../sim/battle'
import { COLORS, ownerColor } from './palette'

/** 战场：一圈柔和光晕，只表示部署范围（交战已是全局视野） */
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

      // 柔和的一圈光晕 + 圆环，不用虚线（虚线太像工程图）
      // 只有正在使用的星球才画范围，安静时完全不占画面
      if (!active) continue
      g.fillStyle(color, 0.028)
      g.fillCircle(zone.x, zone.y, zone.r)
      g.lineStyle(3, color, 0.12)
      g.strokeCircle(zone.x, zone.y, zone.r)
    }
  }
}
