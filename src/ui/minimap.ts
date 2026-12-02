import { RESOURCES } from '../data/resources'
import { WORLD_HEIGHT, WORLD_WIDTH } from '../constants'
import { t } from '../i18n'
import type { Battle } from '../sim/battle'
import { ownerColor } from '../view/palette'

const WIDTH = 196
const HEIGHT = Math.round((WIDTH * WORLD_HEIGHT) / WORLD_WIDTH)
const ASPECT = WIDTH / HEIGHT

export interface ViewRect {
  x: number
  y: number
  w: number
  h: number
}

/** 小地图覆盖的世界范围：经典关卡是整个世界，银河战场是战场包围盒 */
export interface MapBounds {
  x: number
  y: number
  w: number
  h: number
}

/** 右下角战术图：星球色点、管线、相机视野框 */
export class Minimap {
  readonly root: HTMLDivElement
  private readonly canvas: HTMLCanvasElement
  private readonly ctx: CanvasRenderingContext2D
  private readonly coordEl: HTMLSpanElement
  private readonly onJump: (x: number, y: number) => void
  private bounds: MapBounds = { x: 0, y: 0, w: WORLD_WIDTH, h: WORLD_HEIGHT }
  private accumulator = 0

  constructor(parent: HTMLElement, onJump: (x: number, y: number) => void) {
    this.onJump = onJump
    this.root = document.createElement('div')
    this.root.className = 'minimap panel'

    const head = document.createElement('div')
    head.className = 'minimap-head'
    const label = document.createElement('span')
    label.className = 'minimap-title'
    label.textContent = t().minimap
    this.coordEl = document.createElement('span')
    this.coordEl.className = 'minimap-count'
    this.coordEl.textContent = '—'
    head.append(label, this.coordEl)

    this.canvas = document.createElement('canvas')
    this.canvas.width = WIDTH
    this.canvas.height = HEIGHT

    this.root.append(head, this.canvas)
    parent.append(this.root)

    const ctx = this.canvas.getContext('2d')
    if (!ctx) throw new Error('minimap: 2d context unavailable')
    this.ctx = ctx

    this.canvas.addEventListener('pointerdown', (event) => {
      const rect = this.canvas.getBoundingClientRect()
      this.onJump(
        this.bounds.x + ((event.clientX - rect.left) / rect.width) * this.bounds.w,
        this.bounds.y + ((event.clientY - rect.top) / rect.height) * this.bounds.h,
      )
    })
  }

  /**
   * 设定小地图覆盖的世界范围。
   * 银河战场的坐标远超经典世界的 1600×900，必须按战场包围盒缩放，
   * 否则所有星球都会画到画布外面。
   *
   * 包围盒是按星球中心算的，外圈星球会贴着画布边缘，圆点/资源环被裁掉一半。
   * 这里统一留 6% 安全边距，让最外圈的行星标记也完整可见。
   */
  setBounds(bounds: MapBounds): void {
    const pad = Math.max(bounds.w, bounds.h) * 0.06
    const rawX = bounds.x - pad
    const rawY = bounds.y - pad
    const rawW = Math.max(1, bounds.w + pad * 2)
    const rawH = Math.max(1, bounds.h + pad * 2)

    let w = rawW
    let h = rawH
    // 保持与小地图画布一致的比例，避免星球圆点被拉扁
    if (w / h > ASPECT) h = w / ASPECT
    else w = h * ASPECT
    this.bounds = {
      x: rawX + (rawW - w) / 2,
      y: rawY + (rawH - h) / 2,
      w,
      h,
    }
  }

  setVisible(visible: boolean): void {
    this.root.style.display = visible ? 'block' : 'none'
  }

  update(battle: Battle, dt: number, view?: ViewRect): void {
    if (this.root.style.display === 'none') return
    this.accumulator += dt
    if (this.accumulator < 0.1) return
    this.accumulator = 0

    const ctx = this.ctx
    ctx.clearRect(0, 0, WIDTH, HEIGHT)

    const sx = WIDTH / this.bounds.w
    const sy = HEIGHT / this.bounds.h
    const px = (x: number): number => (x - this.bounds.x) * sx
    const py = (y: number): number => (y - this.bounds.y) * sy

    ctx.fillStyle = '#000000'
    ctx.fillRect(0, 0, WIDTH, HEIGHT)

    // 网格
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.06)'
    ctx.lineWidth = 1
    for (let i = 1; i < 4; i++) {
      const x = (WIDTH / 4) * i
      ctx.beginPath()
      ctx.moveTo(x, 0)
      ctx.lineTo(x, HEIGHT)
      ctx.stroke()
    }
    for (let i = 1; i < 3; i++) {
      const y = (HEIGHT / 3) * i
      ctx.beginPath()
      ctx.moveTo(0, y)
      ctx.lineTo(WIDTH, y)
      ctx.stroke()
    }

    // 管线
    for (const lane of battle.lanes) {
      if (!lane.alive) continue
      const from = battle.planets[lane.a]
      const to = battle.planets[lane.b]
      if (!from || !to) continue
      const owner = lane.ownerAB ?? lane.ownerBA ?? 0
      ctx.strokeStyle = owner === 0 ? 'rgba(155, 216, 242, 0.5)' : 'rgba(247, 168, 184, 0.5)'
      ctx.lineWidth = 1
      ctx.beginPath()
      ctx.moveTo(px(from.x), py(from.y))
      ctx.lineTo(px(to.x), py(to.y))
      ctx.stroke()
    }

    // 星球：颜色永远按归属，金矿星只画得更大
    for (const planet of battle.planets) {
      const color = ownerColor(planet.owner)
      const hex = `#${color.toString(16).padStart(6, '0')}`
      const x = px(planet.x)
      const y = py(planet.y)

      ctx.fillStyle = hex
      ctx.beginPath()
      ctx.arc(x, y, planet.gold ? 3.6 : 2.8, 0, Math.PI * 2)
      ctx.fill()

      if (planet.resource) {
        ctx.strokeStyle = RESOURCES[planet.resource].css
        ctx.lineWidth = 1
        ctx.beginPath()
        ctx.arc(x, y, planet.gold ? 5.2 : 4.4, 0, Math.PI * 2)
        ctx.stroke()
      }

      if (planet.owner === 0) {
        ctx.strokeStyle = hex
        ctx.globalAlpha = 0.45
        ctx.beginPath()
        ctx.arc(x, y, 5, 0, Math.PI * 2)
        ctx.stroke()
        ctx.globalAlpha = 1
      }
    }

    // 相机视野
    if (view) {
      ctx.strokeStyle = 'rgba(246, 242, 234, 0.35)'
      ctx.lineWidth = 1
      ctx.strokeRect(
        px(view.x),
        py(view.y),
        Math.max(4, view.w * sx),
        Math.max(4, view.h * sy),
      )
    }

    ctx.strokeStyle = 'rgba(255, 255, 255, 0.12)'
    ctx.strokeRect(0.5, 0.5, WIDTH - 1, HEIGHT - 1)

    const owned = battle.planets.filter((planet) => planet.owner === 0).length
    this.coordEl.textContent = `${owned}/${battle.planets.length}`
  }

  destroy(): void {
    this.root.remove()
  }
}
