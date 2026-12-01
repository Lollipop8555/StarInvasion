import Phaser from 'phaser'
import { renderScale } from './constants'
import { BootScene } from './scenes/BootScene'
import { StartScene } from './scenes/StartScene'
import { BattleScene } from './scenes/BattleScene'
import { ShopScene } from './scenes/ShopScene'
import { ResultScene } from './scenes/ResultScene'

const dpr = renderScale()
const config: Phaser.Types.Core.GameConfig = {
  type: Phaser.WEBGL,
  parent: 'game',
  width: Math.round(window.innerWidth * dpr),
  height: Math.round(window.innerHeight * dpr),
  backgroundColor: '#000000',
  scale: {
    // 内部按设备像素渲染，再由 FIT 缩放到窗口，避免高分屏发虚
    mode: Phaser.Scale.FIT,
    autoCenter: Phaser.Scale.CENTER_BOTH,
  },
  render: {
    antialias: true,
  },
  scene: [BootScene, StartScene, ShopScene, BattleScene, ResultScene],
}

const game = new Phaser.Game(config)

// 窗口尺寸变化时同步内部渲染尺寸，保持铺满且不发虚
window.addEventListener('resize', () => {
  const scale = renderScale()
  game.scale.resize(
    Math.round(window.innerWidth * scale),
    Math.round(window.innerHeight * scale),
  )
})

// 开发期把实例挂到全局，方便在控制台/自动化里检查场景与纹理。
if (import.meta.env.DEV) {
  ;(globalThis as Record<string, unknown>).__game = game
}
