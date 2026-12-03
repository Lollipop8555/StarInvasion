import { PLANET_KINDS } from '../data/planetKinds'
import { RESOURCES } from '../data/resources'
import type { Battlefield, Galaxy, GalaxyPlanet } from '../game/galaxy'
import { battlefieldStats, galaxyStats } from '../game/galaxy'
import { battleLabel, t } from '../i18n'
import { buildPhaseGraph } from '../sim/phase'
import { OWNER } from '../sim/types'
import type { RunState } from '../store'
import { CSS, UNIT_CSS } from '../view/palette'
import { drawShapeOnCanvas } from '../view/shapes'

const OWNER_CSS = [CSS.player, CSS.enemy, CSS.neutral]
/** 航线端头离站台边缘的空隙（屏幕像素），让线不贴着星球 */
const STATION_GAP = 11

export interface GalaxyRecordView {
  name: string
  result: 'won' | 'lost' | 'abandoned'
  battles: number
  galaxy: Galaxy
}

export interface GalaxyMapCallbacks {
  onStart(): void
}

export interface GalaxyMapOptions {
  /** 嵌在其它面板里：去掉全屏定位与内边距 */
  embedded?: boolean
  /** 首页背景：只画航线和站点，不显示文字、按钮与驻军 */
  backdrop?: boolean
}

/** 战后星图：显示星系全貌与系统选好的下一战场 */
export class GalaxyMap {
  readonly root: HTMLDivElement
  private readonly canvas: HTMLCanvasElement
  private readonly ctx: CanvasRenderingContext2D
  private readonly nameEl: HTMLDivElement
  private readonly metaEl: HTMLDivElement
  private readonly hintEl: HTMLSpanElement
  private readonly startBtn: HTMLButtonElement
  private readonly backdrop: boolean
  private galaxy: Galaxy | null = null
  private battlefield: Battlefield | null = null
  private record: GalaxyRecordView | null = null
  private battleIndex = 0
  private readonly onResize = (): void => {
    if (this.root.style.display !== 'none') this.draw()
  }

  constructor(parent: HTMLElement, callbacks: GalaxyMapCallbacks, options: GalaxyMapOptions = {}) {
    this.backdrop = options.backdrop === true
    this.root = document.createElement('div')
    this.root.className = [
      'galaxy-panel',
      options.embedded ? 'galaxy-panel--embedded' : '',
      this.backdrop ? 'galaxy-panel--backdrop' : '',
    ]
      .filter(Boolean)
      .join(' ')
    this.root.style.display = 'none'

    const head = document.createElement('div')
    head.className = 'galaxy-head'
    const titleBlock = document.createElement('div')
    titleBlock.className = 'galaxy-title-block'
    const tag = document.createElement('span')
    tag.className = 'tag'
    tag.textContent = t().galaxyLabel
    this.nameEl = document.createElement('div')
    this.nameEl.className = 'galaxy-name'
    titleBlock.append(tag, this.nameEl)
    this.metaEl = document.createElement('div')
    this.metaEl.className = 'galaxy-meta'
    head.append(titleBlock, this.metaEl)

    this.canvas = document.createElement('canvas')
    this.canvas.className = 'galaxy-canvas'

    const foot = document.createElement('div')
    foot.className = 'galaxy-foot'
    this.hintEl = document.createElement('span')
    this.hintEl.className = 'galaxy-hint'
    this.startBtn = document.createElement('button')
    this.startBtn.type = 'button'
    this.startBtn.className = 'galaxy-start'
    this.startBtn.textContent = t().startBattle
    this.startBtn.addEventListener('click', () => {
      if (this.battlefield && !this.record) callbacks.onStart()
    })
    foot.append(this.hintEl, this.startBtn)

    this.root.append(head, this.canvas, foot)
    parent.append(this.root)

    const ctx = this.canvas.getContext('2d')
    if (!ctx) throw new Error('galaxy map: 2d context unavailable')
    this.ctx = ctx
    window.addEventListener('resize', this.onResize)
  }

  render(run: RunState): void {
    this.galaxy = run.galaxy
    this.battlefield = run.battlefield
    this.record = null
    this.battleIndex = run.battleIndex
    this.updateText(run.name || run.galaxy.name)
    this.startBtn.style.display = 'inline-flex'
    this.startBtn.disabled = !run.battlefield
    this.draw()
  }

  renderRecord(record: GalaxyRecordView): void {
    this.galaxy = record.galaxy
    this.battlefield = null
    this.record = record
    this.battleIndex = record.battles
    this.updateText(record.name)
    this.startBtn.style.display = 'none'
    this.draw()
  }

  /** 首页背景：只展示当前对局的星图，不挂战场高亮 */
  showBackdrop(galaxy: Galaxy): void {
    this.galaxy = galaxy
    this.battlefield = null
    this.record = null
    this.root.style.display = 'flex'
    this.draw()
  }

  show(): void {
    this.root.style.display = 'flex'
    this.draw()
  }

  hide(): void {
    this.root.style.display = 'none'
  }

  destroy(): void {
    window.removeEventListener('resize', this.onResize)
    this.root.remove()
  }

  private updateText(name: string): void {
    this.nameEl.textContent = name
    const galaxy = this.galaxy
    const stats = galaxy ? galaxyStats(galaxy) : { player: 0, enemy: 0, neutral: 0, total: 0, fought: 0 }

    if (this.record) {
      const result =
        this.record.result === 'won'
          ? t().resultWon
          : this.record.result === 'lost'
            ? t().resultLost
            : t().resultAbandoned
      // 未参战行星不显示阵营，统计也只数参战过的
      let blue = 0
      let red = 0
      if (galaxy) {
        for (const planet of galaxy.planets) {
          if (planet.fought === 0) continue
          if (planet.owner === OWNER.player) blue += 1
          else if (planet.owner === OWNER.enemy) red += 1
        }
      }
      const counts = `${t().hudField} ${blue} · ${t().hudVs} ${red}`
      this.metaEl.textContent = `${result} · ${battleLabel(this.record.battles)} · ${counts}`
      this.hintEl.textContent = t().recordHint(stats.fought, stats.total)
      return
    }

    const percent = stats.total > 0 ? Math.round((stats.player / stats.total) * 100) : 0
    this.metaEl.textContent =
      `${battleLabel(this.battleIndex + 1)} · ${t().galaxyWide} ` +
      `${t().hudField} ${stats.player} · ${t().hudVs} ${stats.enemy} · ${percent}%`

    if (!this.battlefield) {
      this.hintEl.textContent = t().fieldNone
      return
    }
    const fieldStats = battlefieldStats(this.galaxy as Galaxy, this.battlefield)
    const state = this.battlefield.balanced ? t().fieldBalanced : t().fieldUnbalanced
    const large = this.battlefield.large ? ` · ${t().fieldLarge}` : ''
    this.hintEl.textContent =
      `${t().nextBattlefield} · ${t().fieldThis} ${this.battlefield.planets.length} ${t().planets} · ` +
      `${t().hudField} ${fieldStats.player} · ${t().hudVs} ${fieldStats.enemy} · ` +
      `${t().hudNeutral} ${fieldStats.neutral} · ${state}${large}`
  }

  private draw(): void {
    const galaxy = this.galaxy
    if (!galaxy) return
    const canvas = this.canvas
    const width = canvas.clientWidth
    const height = canvas.clientHeight
    if (width < 10 || height < 10) return

    const dpr = Math.min(2, window.devicePixelRatio || 1)
    canvas.width = Math.round(width * dpr)
    canvas.height = Math.round(height * dpr)
    const ctx = this.ctx
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    ctx.clearRect(0, 0, width, height)

    // 首页背景用 cover 铺满整屏（横屏裁一点边、竖屏裁两侧也好看），
    // 正常星图仍然完整留边显示
    const scale = this.backdrop
      ? Math.max(width / galaxy.width, height / galaxy.height)
      : Math.min((width - 60) / galaxy.width, (height - 60) / galaxy.height)
    const ox = (width - galaxy.width * scale) / 2
    const oy = (height - galaxy.height * scale) / 2
    const sx = (x: number): number => ox + x * scale
    const sy = (y: number): number => oy + y * scale

    if (this.battlefield) {
      const fieldPlanets = this.battlefield.planets
        .map((id) => galaxy.planets[id])
        .filter((planet): planet is GalaxyPlanet => Boolean(planet))
      const points = fieldPlanets.map((planet) => ({ x: sx(planet.x), y: sy(planet.y) }))
      const hull = convexHull(points)
      if (hull.length >= 3) {
        // 凸包取的是行星中心，直接填色会把角落行星切掉一半；
        // 先按最大站台半径向外扩一圈，保证每颗行星都被完整包住。
        const maxRadius = fieldPlanets.reduce(
          (max, planet) => Math.max(max, this.radiusOf(planet, scale)),
          0,
        )
        const margin = maxRadius + Math.min(16, maxRadius * 2.4)
        const region = offsetConvexPolygon(hull, margin)

        // 圆角半径不能超过最短边的一半，否则小屏上 arcTo 会扭曲
        let shortest = Infinity
        for (let i = 0; i < region.length; i++) {
          const p = region[i] as { x: number; y: number }
          const q = region[(i + 1) % region.length] as { x: number; y: number }
          shortest = Math.min(shortest, Math.hypot(q.x - p.x, q.y - p.y))
        }
        const corner = Math.max(10, Math.min(30, shortest * 0.28))

        // 下一战场：圆角软区域 + 外发光，比纯平涂更容易一眼认出来
        ctx.save()
        ctx.lineJoin = 'round'
        roundedPolygon(ctx, region, corner)
        ctx.shadowColor = 'rgba(246, 242, 234, 0.34)'
        ctx.shadowBlur = 30
        ctx.fillStyle = 'rgba(246, 242, 234, 0.11)'
        ctx.fill()
        ctx.restore()

        ctx.save()
        roundedPolygon(ctx, region, corner)
        ctx.strokeStyle = 'rgba(246, 242, 234, 0.28)'
        ctx.lineWidth = 2.5
        ctx.stroke()
        ctx.restore()
      }
    }

    // 航线网络：整张星图铺成一张地铁图，同阵营连成同色线路
    const graph = buildPhaseGraph(galaxy.planets)
    ctx.lineCap = 'round'
    for (const link of graph.links) {
      const a = galaxy.planets[link.a]
      const b = galaxy.planets[link.b]
      if (!a || !b) continue
      const ax = sx(a.x)
      const ay = sy(a.y)
      const bx = sx(b.x)
      const by = sy(b.y)
      const len = Math.hypot(bx - ax, by - ay) || 1
      const ux = (bx - ax) / len
      const uy = (by - ay) / len
      // 线在站台外留一圈空隙，不贴着星球；端头是圆的。
      // 小屏上星球本来就密，空隙按剩余长度收缩，保证线路还能看见。
      const ra = this.radiusOf(a, scale)
      const rb = this.radiusOf(b, scale)
      const gap = Math.min(STATION_GAP, Math.max(2, (len - ra - rb) * 0.3))
      const from = ra + gap
      const to = rb + gap
      if (len <= from + to + 3) continue
      const sameOwner = a.owner === b.owner && a.owner !== OWNER.neutral
      ctx.beginPath()
      ctx.moveTo(ax + ux * from, ay + uy * from)
      ctx.lineTo(bx - ux * to, by - uy * to)
      ctx.strokeStyle = sameOwner
        ? withAlpha(OWNER_CSS[a.owner] ?? CSS.neutral, 0.45)
        : withAlpha(CSS.neutral, 0.15)
      ctx.lineWidth = sameOwner ? 3.4 : 2.2
      ctx.stroke()
    }

    for (const planet of galaxy.planets) {
      this.drawPlanet(ctx, planet, sx(planet.x), sy(planet.y), scale)
    }

    if (this.battlefield) {
      for (const id of [this.battlefield.anchors.player, this.battlefield.anchors.enemy]) {
        const planet = galaxy.planets[id]
        if (!planet) continue
        ctx.beginPath()
        ctx.arc(sx(planet.x), sy(planet.y), this.radiusOf(planet, scale) + 5, 0, Math.PI * 2)
        ctx.strokeStyle = 'rgba(246, 242, 234, 0.85)'
        ctx.lineWidth = 2
        ctx.stroke()
      }
    }
  }

  /** 星图上的站台半径：航线端口、锚点圈和星球本体共用 */
  private radiusOf(planet: GalaxyPlanet, scale: number): number {
    return Math.max(3.8, planet.r * scale * 0.82)
  }

  private drawPlanet(
    ctx: CanvasRenderingContext2D,
    planet: GalaxyPlanet,
    x: number,
    y: number,
    scale: number,
  ): void {
    const pr = this.radiusOf(planet, scale)
    const kind = PLANET_KINDS[planet.kind]
    const kindColor = kind.css
    const unfought = Boolean(this.record) && planet.fought === 0

    // 黑底挖空：让航线像地铁图一样在站台边缘停住
    ctx.beginPath()
    ctx.arc(x, y, pr + 2.8, 0, Math.PI * 2)
    ctx.fillStyle = '#000000'
    ctx.fill()

    // 星球类型装饰
    const ringed = kind.id === 'gas' || kind.id === 'ice'
    if (ringed) {
      ctx.beginPath()
      ctx.ellipse(x, y, pr * 1.85, pr * 0.62, -0.3, 0, Math.PI * 2)
      ctx.strokeStyle = kindColor
      ctx.globalAlpha = 0.4
      ctx.lineWidth = 1.6
      ctx.stroke()
      ctx.globalAlpha = 1
    }

    const ownerCss = unfought ? '#26262b' : (OWNER_CSS[planet.owner] ?? CSS.neutral)
    ctx.beginPath()
    ctx.arc(x, y, pr, 0, Math.PI * 2)
    ctx.fillStyle = ownerCss
    ctx.fill()
    ctx.strokeStyle = unfought ? 'rgba(246, 242, 234, 0.16)' : withAlpha(ownerCss, 0.6)
    ctx.lineWidth = Math.min(2.4, Math.max(1.4, pr * 0.42))
    ctx.stroke()

    if (planet.resource) {
      ctx.beginPath()
      ctx.arc(x, y, pr * 1.95, 0, Math.PI * 2)
      ctx.strokeStyle = RESOURCES[planet.resource].css
      ctx.globalAlpha = 0.75
      ctx.lineWidth = 2
      ctx.stroke()
      ctx.globalAlpha = 1
    }

    const inField = !this.record && this.battlefield
      ? this.battlefield.planets.includes(planet.id)
      : false

    // 已参战但不在当前战场：淡圈标记
    if (!this.record && !inField && planet.fought > 0) {
      ctx.beginPath()
      ctx.arc(x, y, pr * 1.45, 0, Math.PI * 2)
      ctx.strokeStyle = 'rgba(246, 242, 234, 0.2)'
      ctx.lineWidth = 1.4
      ctx.stroke()
    }

    // 首页背景只保留站点本身，不画驻军图标和数字
    if (this.backdrop) return

    const showGarrison = Boolean(this.record) || inField
    if (!showGarrison) return

    const iconSize = Math.max(8, Math.min(14, pr * 1.8))
    this.drawUnitIcon(ctx, planet, x, y + pr * 2.1 + iconSize * 0.5, iconSize, unfought)

    const count = planet.stacks.reduce((sum, stack) => sum + stack.count, 0)
    const fontSize = Math.max(8.5, pr * 1.15)
    ctx.font = `${fontSize}px ui-monospace, SFMono-Regular, Menlo, monospace`
    ctx.textAlign = 'center'
    ctx.fillStyle = unfought ? CSS.dim : (OWNER_CSS[planet.owner] ?? CSS.dim)
    ctx.fillText(String(count), x, y + pr * 2.1 + iconSize + fontSize * 1.25)
  }

  /** 用统一形状画一个小兵种图标（与商店、游戏内飞船同形） */
  private drawUnitIcon(
    ctx: CanvasRenderingContext2D,
    planet: GalaxyPlanet,
    x: number,
    y: number,
    size: number,
    unfought: boolean,
  ): void {
    const color = unfought ? CSS.dim : (UNIT_CSS[planet.activeType] ?? CSS.text)
    ctx.save()
    ctx.globalAlpha = unfought ? 0.55 : 0.9
    drawShapeOnCanvas(ctx, `ship-${planet.activeType}`, x, y, size, color)
    ctx.restore()
  }
}

/** #RRGGBB + 透明度 → rgba()，星图航线用 */
function withAlpha(hex: string, alpha: number): string {
  const value = Number.parseInt(hex.replace('#', ''), 16)
  const r = (value >> 16) & 0xff
  const g = (value >> 8) & 0xff
  const b = value & 0xff
  return `rgba(${r}, ${g}, ${b}, ${alpha})`
}

/** 凸多边形向外平移：每个顶点沿两侧外法线的角平分线外移，保证角落行星被完整包住 */
function offsetConvexPolygon(
  points: Array<{ x: number; y: number }>,
  distance: number,
): Array<{ x: number; y: number }> {
  const count = points.length
  if (count < 3) return points
  const cx = points.reduce((sum, point) => sum + point.x, 0) / count
  const cy = points.reduce((sum, point) => sum + point.y, 0) / count

  const normals = points.map((point, index) => {
    const next = points[(index + 1) % count] as { x: number; y: number }
    const dx = next.x - point.x
    const dy = next.y - point.y
    const len = Math.hypot(dx, dy) || 1
    let nx = dy / len
    let ny = -dx / len
    const mx = (point.x + next.x) / 2 - cx
    const my = (point.y + next.y) / 2 - cy
    if (nx * mx + ny * my < 0) {
      nx = -nx
      ny = -ny
    }
    return { x: nx, y: ny }
  })

  return points.map((point, index) => {
    const prev = normals[(index - 1 + count) % count] as { x: number; y: number }
    const next = normals[index] as { x: number; y: number }
    let bx = prev.x + next.x
    let by = prev.y + next.y
    const blen = Math.hypot(bx, by)
    if (blen < 1e-6) return { x: point.x, y: point.y }
    bx /= blen
    by /= blen
    const cos = bx * prev.x + by * prev.y
    const step = distance / Math.max(0.3, cos)
    return { x: point.x + bx * step, y: point.y + by * step }
  })
}

/** 圆角多边形：把凸包尖角磨圆，和整体玩具感一致 */
function roundedPolygon(
  ctx: CanvasRenderingContext2D,
  points: Array<{ x: number; y: number }>,
  radius: number,
): void {
  if (points.length < 3) return
  const first = points[0] as { x: number; y: number }
  const second = points[1] as { x: number; y: number }
  ctx.beginPath()
  ctx.moveTo((first.x + second.x) / 2, (first.y + second.y) / 2)
  for (let i = 1; i <= points.length; i++) {
    const current = points[i % points.length] as { x: number; y: number }
    const next = points[(i + 1) % points.length] as { x: number; y: number }
    ctx.arcTo(current.x, current.y, next.x, next.y, radius)
  }
  ctx.closePath()
}

function convexHull(points: Array<{ x: number; y: number }>): Array<{ x: number; y: number }> {
  if (points.length < 3) return points
  const sorted = [...points].sort((a, b) => a.x - b.x || a.y - b.y)
  const cross = (o: { x: number; y: number }, a: { x: number; y: number }, b: { x: number; y: number }): number =>
    (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x)

  const lower: Array<{ x: number; y: number }> = []
  for (const point of sorted) {
    while (lower.length >= 2 && cross(lower[lower.length - 2]!, lower[lower.length - 1]!, point) <= 0) {
      lower.pop()
    }
    lower.push(point)
  }
  const upper: Array<{ x: number; y: number }> = []
  for (let i = sorted.length - 1; i >= 0; i--) {
    const point = sorted[i]!
    while (upper.length >= 2 && cross(upper[upper.length - 2]!, upper[upper.length - 1]!, point) <= 0) {
      upper.pop()
    }
    upper.push(point)
  }
  lower.pop()
  upper.pop()
  return lower.concat(upper)
}
