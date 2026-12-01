import { PLANET_KINDS } from '../data/planetKinds'
import { RESOURCES } from '../data/resources'
import type { Battlefield, Galaxy, GalaxyPlanet } from '../game/galaxy'
import { battlefieldStats, galaxyStats } from '../game/galaxy'
import { battleLabel, t } from '../i18n'
import { OWNER } from '../sim/types'
import type { RunState } from '../store'
import { CSS, UNIT_CSS, UNIT_GLYPH } from '../view/palette'

const OWNER_CSS = [CSS.player, CSS.enemy, CSS.neutral]

const GLYPH_CACHE = new Map<string, Path2D>()

function glyphPath(typeId: string): Path2D | null {
  if (typeof Path2D === 'undefined') return null
  const cached = GLYPH_CACHE.get(typeId)
  if (cached) return cached
  const d = UNIT_GLYPH[typeId]
  if (!d) return null
  const path = new Path2D(d)
  GLYPH_CACHE.set(typeId, path)
  return path
}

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
  private galaxy: Galaxy | null = null
  private battlefield: Battlefield | null = null
  private record: GalaxyRecordView | null = null
  private battleIndex = 0
  private readonly onResize = (): void => {
    if (this.root.style.display !== 'none') this.draw()
  }

  constructor(parent: HTMLElement, callbacks: GalaxyMapCallbacks, options: GalaxyMapOptions = {}) {
    this.root = document.createElement('div')
    this.root.className = options.embedded ? 'galaxy-panel galaxy-panel--embedded' : 'galaxy-panel'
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

    const pad = 30
    const scale = Math.min((width - pad * 2) / galaxy.width, (height - pad * 2) / galaxy.height)
    const ox = (width - galaxy.width * scale) / 2
    const oy = (height - galaxy.height * scale) / 2
    const sx = (x: number): number => ox + x * scale
    const sy = (y: number): number => oy + y * scale

    if (this.battlefield) {
      const points = this.battlefield.planets
        .map((id) => galaxy.planets[id])
        .filter((planet): planet is GalaxyPlanet => Boolean(planet))
        .map((planet) => ({ x: sx(planet.x), y: sy(planet.y) }))
      const hull = convexHull(points)
      if (hull.length >= 3) {
        ctx.beginPath()
        hull.forEach((point, index) => {
          if (index === 0) ctx.moveTo(point.x, point.y)
          else ctx.lineTo(point.x, point.y)
        })
        ctx.closePath()
        ctx.fillStyle = 'rgba(246, 242, 234, 0.05)'
        ctx.fill()
        ctx.setLineDash([5, 4])
        ctx.lineWidth = 1.4
        ctx.strokeStyle = 'rgba(246, 242, 234, 0.45)'
        ctx.stroke()
        ctx.setLineDash([])
      }
    }

    for (const planet of galaxy.planets) {
      this.drawPlanet(ctx, planet, sx(planet.x), sy(planet.y), scale)
    }

    if (this.battlefield) {
      for (const id of [this.battlefield.anchors.player, this.battlefield.anchors.enemy]) {
        const planet = galaxy.planets[id]
        if (!planet) continue
        ctx.beginPath()
        ctx.arc(sx(planet.x), sy(planet.y), Math.max(7, planet.r * scale * 0.55) + 4, 0, Math.PI * 2)
        ctx.strokeStyle = 'rgba(246, 242, 234, 0.8)'
        ctx.lineWidth = 1.3
        ctx.stroke()
      }
    }
  }

  private drawPlanet(
    ctx: CanvasRenderingContext2D,
    planet: GalaxyPlanet,
    x: number,
    y: number,
    scale: number,
  ): void {
    const pr = Math.max(3, planet.r * scale * 0.55)
    const kind = PLANET_KINDS[planet.kind]
    const kindColor = kind.css
    const unfought = Boolean(this.record) && planet.fought === 0

    // 星球类型装饰
    const ringed = kind.id === 'gas' || kind.id === 'ice'
    if (ringed) {
      ctx.beginPath()
      ctx.ellipse(x, y, pr * 1.9, pr * 0.7, -0.3, 0, Math.PI * 2)
      ctx.strokeStyle = kindColor
      ctx.globalAlpha = 0.35
      ctx.lineWidth = 1.2
      ctx.stroke()
      ctx.globalAlpha = 1
    }
    const moons =
      kind.id === 'gas' ? 2 : kind.id === 'ice' ? 1 : kind.id === 'rocky' ? 1 : kind.id === 'lava' ? 3 : 0
    if (moons > 0) {
      ctx.fillStyle = kindColor
      ctx.globalAlpha = 0.55
      for (let i = 0; i < moons; i++) {
        const angle = (i * Math.PI * 2) / moons + planet.id * 0.9
        ctx.beginPath()
        ctx.arc(
          x + Math.cos(angle) * pr * 1.8,
          y + Math.sin(angle) * pr * 0.7,
          Math.max(1, pr * 0.22),
          0,
          Math.PI * 2,
        )
        ctx.fill()
      }
      ctx.globalAlpha = 1
    }

    ctx.beginPath()
    ctx.arc(x, y, pr, 0, Math.PI * 2)
    ctx.fillStyle = unfought ? '#3a3a44' : (OWNER_CSS[planet.owner] ?? CSS.neutral)
    ctx.fill()
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.35)'
    ctx.lineWidth = 1
    ctx.stroke()

    if (planet.resource) {
      ctx.beginPath()
      ctx.arc(x, y, pr * 2.1, 0, Math.PI * 2)
      ctx.strokeStyle = RESOURCES[planet.resource].css
      ctx.globalAlpha = 0.8
      ctx.lineWidth = 1
      ctx.stroke()
      ctx.globalAlpha = 1
    }

    const inField = !this.record && this.battlefield
      ? this.battlefield.planets.includes(planet.id)
      : false

    // 已参战但不在当前战场：淡圈标记
    if (!this.record && !inField && planet.fought > 0) {
      ctx.beginPath()
      ctx.arc(x, y, pr * 1.35, 0, Math.PI * 2)
      ctx.strokeStyle = 'rgba(246, 242, 234, 0.22)'
      ctx.lineWidth = 1
      ctx.stroke()
    }

    const showGarrison = Boolean(this.record) || inField
    if (!showGarrison) return

    const iconSize = Math.max(7, Math.min(13, pr * 1.7))
    this.drawUnitIcon(ctx, planet, x, y + pr * 2.2 + iconSize * 0.5, iconSize, unfought)

    const count = planet.stacks.reduce((sum, stack) => sum + stack.count, 0)
    const fontSize = Math.max(8, pr * 1.1)
    ctx.font = `${fontSize}px ui-monospace, SFMono-Regular, Menlo, monospace`
    ctx.textAlign = 'center'
    ctx.fillStyle = unfought ? CSS.dim : (OWNER_CSS[planet.owner] ?? CSS.dim)
    ctx.fillText(String(count), x, y + pr * 2.2 + iconSize + fontSize * 1.2)
  }

  /** 用机型几何路径画一个小兵种图标（与飞船同形） */
  private drawUnitIcon(
    ctx: CanvasRenderingContext2D,
    planet: GalaxyPlanet,
    x: number,
    y: number,
    size: number,
    unfought: boolean,
  ): void {
    const path = glyphPath(planet.activeType)
    if (!path) return
    ctx.save()
    ctx.translate(x - size / 2, y - size / 2)
    ctx.scale(size / 24, size / 24)
    ctx.fillStyle = unfought ? CSS.dim : (UNIT_CSS[planet.activeType] ?? CSS.text)
    ctx.globalAlpha = unfought ? 0.55 : 0.9
    ctx.fill(path)
    ctx.restore()
  }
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
