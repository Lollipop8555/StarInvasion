import Phaser from 'phaser'
import { COLORS } from './palette'
import { TEX } from './textures'

const BURST_COUNT = 20

/**
 * 命中火花 + 卡通爆炸。
 *
 * 爆炸不用小圆点堆：一个八角星快速放大淡出，叠一个白色闪心，
 * 再撒几颗火花。短、亮、形状明确，符合纯几何美术。
 */
export class Effects {
  private readonly scene: Phaser.Scene
  private readonly emitter: Phaser.GameObjects.Particles.ParticleEmitter
  private readonly bursts: Phaser.GameObjects.Star[] = []
  private readonly flashes: Phaser.GameObjects.Arc[] = []
  private burstCursor = 0
  private budget = 0
  private lowDetail = false

  constructor(scene: Phaser.Scene) {
    this.scene = scene
    this.emitter = scene.add
      .particles(0, 0, TEX.spark, {
        speed: { min: 40, max: 150 },
        lifespan: { min: 120, max: 260 },
        scale: { start: 1.1, end: 0 },
        alpha: { start: 0.9, end: 0 },
        blendMode: Phaser.BlendModes.ADD,
        emitting: false,
      })
      .setDepth(4)

    for (let i = 0; i < BURST_COUNT; i++) {
      this.bursts.push(
        scene.add
          .star(0, 0, 8, 4, 13, COLORS.gold, 1)
          .setStrokeStyle(2, COLORS.text, 0.9)
          .setDepth(4)
          .setVisible(false),
      )
      this.flashes.push(
        scene.add.circle(0, 0, 3, COLORS.text, 0.95).setDepth(4).setVisible(false),
      )
    }
  }

  /** 高密度战斗时降级：关命中火花，只保留少量击毁/占领反馈 */
  setLowDetail(low: boolean): void {
    this.lowDetail = low
  }

  /** 每帧重置粒子预算，避免交火过密时打爆上限 */
  beginFrame(): void {
    this.budget = this.lowDetail ? 8 : 60
  }

  hit(x: number, y: number): void {
    if (this.lowDetail) return
    if (this.budget <= 0) return
    this.budget -= 1
    this.emitter.emitParticleAt(x, y, 1)
  }

  kill(x: number, y: number): void {
    if (this.budget < 3) return
    this.budget -= 3

    const index = this.burstCursor % BURST_COUNT
    this.burstCursor += 1
    const burst = this.bursts[index] as Phaser.GameObjects.Star
    const flash = this.flashes[index] as Phaser.GameObjects.Arc

    this.scene.tweens.killTweensOf(burst)
    this.scene.tweens.killTweensOf(flash)

    const startScale = this.lowDetail ? 0.3 : 0.42
    const endScale = this.lowDetail ? 1.0 : 1.65

    burst
      .setPosition(x, y)
      .setScale(startScale)
      .setAlpha(1)
      .setAngle(Math.random() * 360)
      .setVisible(true)
    flash.setPosition(x, y).setScale(0.6).setAlpha(0.95).setVisible(true)

    this.scene.tweens.add({
      targets: burst,
      scaleX: endScale,
      scaleY: endScale,
      angle: burst.angle + 70,
      alpha: 0,
      duration: 240,
      ease: 'Cubic.Out',
      onComplete: () => burst.setVisible(false),
    })
    this.scene.tweens.add({
      targets: flash,
      scaleX: 2.6,
      scaleY: 2.6,
      alpha: 0,
      duration: 170,
      ease: 'Quad.Out',
      onComplete: () => flash.setVisible(false),
    })

    this.emitter.explode(this.lowDetail ? 2 : 6, x, y)
  }
}
