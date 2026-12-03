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
    // 内部按设备像素渲染，画布再用 CSS 缩回窗口尺寸；不使用 FIT，避免旋转后被拉伸
    mode: Phaser.Scale.NONE,
    autoCenter: Phaser.Scale.NO_CENTER,
    zoom: 1 / dpr,
  },
  render: {
    antialias: true,
  },
  scene: [BootScene, StartScene, ShopScene, BattleScene, ResultScene],
}

const game = new Phaser.Game(config)
game.canvas.style.width = `${window.innerWidth}px`
game.canvas.style.height = `${window.innerHeight}px`

// 窗口尺寸变化时同步内部渲染尺寸，保持铺满且不发虚
let resizeFrame = 0
const syncScale = (): void => {
  if (resizeFrame) cancelAnimationFrame(resizeFrame)
  resizeFrame = requestAnimationFrame(() => {
    resizeFrame = 0
    const scale = renderScale()
    const canvas = game.canvas
    if (!canvas) return

    if (Math.abs(game.scale.zoom - 1 / scale) > 0.001) {
      game.scale.setZoom(1 / scale)
    }
    game.scale.resize(
      Math.round(window.innerWidth * scale),
      Math.round(window.innerHeight * scale),
    )
    canvas.style.width = `${window.innerWidth}px`
    canvas.style.height = `${window.innerHeight}px`
  })
}

window.addEventListener('resize', syncScale)
window.addEventListener('orientationchange', () => {
  window.setTimeout(syncScale, 120)
})

// 开发期把实例挂到全局，方便在控制台/自动化里检查场景与纹理。
if (import.meta.env.DEV) {
  ;(globalThis as Record<string, unknown>).__game = game
}

// 生产构建注册 Service Worker：支持安装为 PWA、首次加载后可离线启动。
// 开发环境不注册，避免缓存干扰热更新。
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => {
      // 离线能力不可用（如非 HTTPS）时，游戏照常运行
    })
  })
}
