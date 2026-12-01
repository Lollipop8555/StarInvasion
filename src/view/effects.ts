import Phaser from 'phaser'
import { TEX } from './textures'

/** 火花与爆炸：一个共享 emitter，统一 ADD 混合。 */
export class Effects {
  private readonly emitter: Phaser.GameObjects.Particles.ParticleEmitter
  private budget = 0

  constructor(scene: Phaser.Scene) {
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
  }

  /** 每帧重置粒子预算，避免交火过密时打爆上限 */
  beginFrame(): void {
    this.budget = 60
  }

  hit(x: number, y: number): void {
    if (this.budget <= 0) return
    this.budget -= 1
    this.emitter.emitParticleAt(x, y, 1)
  }

  kill(x: number, y: number): void {
    if (this.budget < 3) return
    this.budget -= 3
    this.emitter.emitParticleAt(x, y, 3)
  }
}
