import Phaser from 'phaser'
import { GAME_HEIGHT, GAME_WIDTH } from './constants'
import { BootScene } from './scenes/BootScene'
import { StartScene } from './scenes/StartScene'
import { BattleScene } from './scenes/BattleScene'
import { ShopScene } from './scenes/ShopScene'

const config: Phaser.Types.Core.GameConfig = {
  type: Phaser.WEBGL,
  parent: 'game',
  width: GAME_WIDTH,
  height: GAME_HEIGHT,
  backgroundColor: '#000000',
  scale: {
    mode: Phaser.Scale.FIT,
    autoCenter: Phaser.Scale.CENTER_BOTH,
  },
  render: {
    antialias: true,
  },
  scene: [BootScene, StartScene, ShopScene, BattleScene],
}

const game = new Phaser.Game(config)

// 开发期把实例挂到全局，方便在控制台/自动化里检查场景与纹理。
if (import.meta.env.DEV) {
  ;(globalThis as Record<string, unknown>).__game = game
}
