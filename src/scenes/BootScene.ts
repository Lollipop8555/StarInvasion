import Phaser from 'phaser'
import { bakeTextures } from '../view/textures'

export class BootScene extends Phaser.Scene {
  constructor() {
    super('Boot')
  }

  create(): void {
    bakeTextures(this)
    this.scene.start('Start')
  }
}
