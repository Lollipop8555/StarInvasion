import Phaser from 'phaser'
import type { Battle } from '../sim/battle'
import { OWNER } from '../sim/types'
import { ownerColor } from './palette'

/**
 * 管线 = 双向走廊。
 * 因为两个方向都可能通行，不再画任何带方向的光流；
 * 只画两条走廊边线，让人看清"舰船被限制在这条带子里"。
 */
export class LaneRenderer {
  private readonly gfx: Phaser.GameObjects.Graphics

  constructor(scene: Phaser.Scene) {
    this.gfx = scene.add.graphics().setDepth(1)
  }

  sync(battle: Battle): void {
    const g = this.gfx
    g.clear()

    for (const lane of battle.lanes) {
      if (!lane.alive) continue
      const a = battle.planets[lane.a]
      const b = battle.planets[lane.b]
      if (!a || !b) continue

      const dx = b.x - a.x
      const dy = b.y - a.y
      const len = Math.hypot(dx, dy) || 1
      const px = -dy / len
      const py = dx / len
      const half = lane.width / 2

      // 走廊颜色跟随输送方：我方淡蓝、敌方淡粉
      const owner =
        lane.ownerAB === OWNER.player || lane.ownerBA === OWNER.player
          ? OWNER.player
          : lane.ownerAB === OWNER.enemy || lane.ownerBA === OWNER.enemy
            ? OWNER.enemy
            : OWNER.neutral
      const color = ownerColor(owner)

      // 极淡的走廊底色，帮助读出范围
      g.lineStyle(lane.width, color, 0.08)
      g.lineBetween(a.x, a.y, b.x, b.y)

      // 两条边线
      g.lineStyle(1.5, color, 0.55)
      g.lineBetween(a.x + px * half, a.y + py * half, b.x + px * half, b.y + py * half)
      g.lineBetween(a.x - px * half, a.y - py * half, b.x - px * half, b.y - py * half)
    }
  }
}
