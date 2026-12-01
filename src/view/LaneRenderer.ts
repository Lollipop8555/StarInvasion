import Phaser from 'phaser'
import type { Battle } from '../sim/battle'
import { OWNER } from '../sim/types'
import type { Owner } from '../sim/types'
import { ownerColor } from './palette'

/**
 * 管线 = 双向走廊。
 * 因为两个方向都可能通行，不再画任何带方向的光流；
 * 只画两条走廊边线，让人看清"舰船被限制在这条带子里"。
 *
 * 靠近星球时只让透明度渐隐，走廊宽度保持不变，
 * 避免小星球盖不住走廊、在星球旁边露出一截生硬的线头。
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
      const dirX = dx / len
      const dirY = dy / len
      const px = -dirY
      const py = dirX

      // 走廊颜色跟随输送方：我方淡蓝、敌方淡粉
      const owner: Owner =
        lane.ownerAB === OWNER.player || lane.ownerBA === OWNER.player
          ? OWNER.player
          : lane.ownerAB === OWNER.enemy || lane.ownerBA === OWNER.enemy
            ? OWNER.enemy
            : OWNER.neutral
      const color = ownerColor(owner)

      const fadeA = Math.max(55, a.r * 2.2)
      const fadeB = Math.max(55, b.r * 2.2)
      const aSolid = a.r + fadeA
      const bSolid = len - b.r - fadeB
      const aEnd = a.r
      const bEnd = len - b.r

      if (aSolid < bSolid) {
        this.drawFade(g, a, dirX, dirY, px, py, lane.width, color, aEnd, aSolid, (d) =>
          (d - aEnd) / fadeA,
        )
        this.drawSolid(g, a, dirX, dirY, px, py, lane.width, color, aSolid, bSolid)
        this.drawFade(g, a, dirX, dirY, px, py, lane.width, color, bSolid, bEnd, (d) =>
          (bEnd - d) / fadeB,
        )
      } else {
        // 两颗星太近：整段都做渐变
        this.drawFade(g, a, dirX, dirY, px, py, lane.width, color, aEnd, bEnd, (d) =>
          Math.min((d - aEnd) / fadeA, (bEnd - d) / fadeB),
        )
      }
    }
  }

  /** 中段：完整宽度与颜色 */
  private drawSolid(
    g: Phaser.GameObjects.Graphics,
    a: { x: number; y: number },
    dirX: number,
    dirY: number,
    px: number,
    py: number,
    width: number,
    color: number,
    from: number,
    to: number,
  ): void {
    const half = width / 2
    const x0 = a.x + dirX * from
    const y0 = a.y + dirY * from
    const x1 = a.x + dirX * to
    const y1 = a.y + dirY * to

    g.lineStyle(width, color, 0.08)
    g.lineBetween(x0, y0, x1, y1)

    g.lineStyle(1.5, color, 0.55)
    g.lineBetween(x0 + px * half, y0 + py * half, x1 + px * half, y1 + py * half)
    g.lineBetween(x0 - px * half, y0 - py * half, x1 - px * half, y1 - py * half)
  }

  /** 靠近星球的一段：宽度不变，只让透明度渐变到 0 */
  private drawFade(
    g: Phaser.GameObjects.Graphics,
    a: { x: number; y: number },
    dirX: number,
    dirY: number,
    px: number,
    py: number,
    width: number,
    color: number,
    from: number,
    to: number,
    alphaAt: (distance: number) => number,
  ): void {
    const step = 8
    const start = Math.min(from, to)
    const end = Math.max(from, to)
    const half = width / 2
    let d = Math.max(0, start)

    while (d < end) {
      const d1 = Math.min(end, d + step)
      const alpha = Math.max(0, Math.min(1, alphaAt((d + d1) / 2)))
      if (alpha > 0.015) {
        const x0 = a.x + dirX * d
        const y0 = a.y + dirY * d
        const x1 = a.x + dirX * (d1 + 0.6)
        const y1 = a.y + dirY * (d1 + 0.6)

        g.lineStyle(width, color, 0.08 * alpha)
        g.lineBetween(x0, y0, x1, y1)

        g.lineStyle(1.5, color, 0.55 * alpha)
        g.lineBetween(x0 + px * half, y0 + py * half, x1 + px * half, y1 + py * half)
        g.lineBetween(x0 - px * half, y0 - py * half, x1 - px * half, y1 - py * half)
      }
      d = d1
    }
  }
}
