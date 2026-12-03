import Phaser from 'phaser'
import { PLANET_KINDS } from '../data/planetKinds'
import type { PlanetKind } from '../data/planetKinds'
import { RESOURCES } from '../data/resources'
import { resourceBonus, resourceName } from '../i18n'
import { garrisonCount } from '../sim/planet'
import type { Battle } from '../sim/battle'
import type { Planet, UnitTypeId } from '../sim/types'
import { OWNER } from '../sim/types'
import { CSS, ownerColor, UNIT_COLORS } from './palette'
import { TEX } from './textures'

/** 目标字号（屏幕 CSS 像素）——与缩放无关的固定可读尺寸 */
const LABEL_CSS_SIZE = 13
const LABEL_MIN = 11
const LABEL_MAX = 40
const RES_LABEL_CSS_SIZE = 9.5

const UNIT_TEX: Record<UnitTypeId, string> = {
  scout: TEX.scout,
  guard: TEX.guard,
  striker: TEX.striker,
  drone: TEX.drone,
  colony: TEX.colony,
  jammer: TEX.jammer,
  lancer: TEX.lancer,
  bastion: TEX.bastion,
  wraith: TEX.wraith,
  salvager: TEX.salvager,
  warden: TEX.warden,
  arc: TEX.arc,
}

interface PlanetDecor {
  moons: number
  moonSize: number
  /** 卫星轨道半径 = 星球半径 × 该系数 */
  orbit: number
  ring: 'none' | 'thin' | 'thick' | 'double'
  dashed: boolean
}

/** 装饰只跟“星球本身的类型”有关，与阵营、生产兵种都无关 */
const KIND_DECOR: Record<PlanetKind, PlanetDecor> = {
  rocky: { moons: 1, moonSize: 3.8, orbit: 1.62, ring: 'none', dashed: false },
  gas: { moons: 2, moonSize: 3.4, orbit: 1.72, ring: 'thick', dashed: false },
  ice: { moons: 1, moonSize: 3.4, orbit: 1.6, ring: 'thin', dashed: true },
  barren: { moons: 0, moonSize: 0, orbit: 1.5, ring: 'none', dashed: true },
  lava: { moons: 3, moonSize: 2.9, orbit: 1.55, ring: 'none', dashed: false },
}

/** 同色系压暗，用作星球内部的兵种水印 */
function shade(color: number, factor: number): number {
  const r = Math.round(((color >> 16) & 0xff) * factor)
  const g = Math.round(((color >> 8) & 0xff) * factor)
  const b = Math.round((color & 0xff) * factor)
  return (r << 16) | (g << 8) | b
}

/**
 * 星球：Mini Metro 式站点。
 * 数字挂在圆外下方，并且按"屏幕像素"反算字号——
 * 无论相机怎么缩放、画布多大，读到的都是同一个大小。
 */
export class PlanetRenderer {
  private readonly gfx: Phaser.GameObjects.Graphics
  private readonly labels: Phaser.GameObjects.Text[] = []
  private readonly resourceLabels: Phaser.GameObjects.Text[] = []
  private readonly icons: Phaser.GameObjects.Image[] = []
  private readonly stackIcons: Phaser.GameObjects.Image[][] = []
  private readonly planets: Planet[]
  private readonly battle: Battle
  private fontSize = 0
  private resourceFontSize = 0

  constructor(scene: Phaser.Scene, battle: Battle) {
    this.planets = battle.planets
    this.battle = battle
    this.gfx = scene.add.graphics().setDepth(2)

    for (const planet of this.planets) {
      const label = scene.add
        .text(planet.x, planet.y, '0', {
          fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
          fontSize: `${LABEL_CSS_SIZE}px`,
          color: CSS.text,
        })
        .setOrigin(0.5)
        .setDepth(4)
      this.labels.push(label)

      const resourceLabel = scene.add
        .text(planet.x, planet.y, '', {
          fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
          fontSize: `${RES_LABEL_CSS_SIZE}px`,
          color: CSS.dim,
        })
        .setOrigin(0.5)
        .setDepth(4)
        .setVisible(false)
      this.resourceLabels.push(resourceLabel)

      // 星球内部：中间是当前生产兵种，周围是其他驻军兵种
      const icon = scene.add
        .image(planet.x, planet.y, UNIT_TEX[planet.activeType])
        .setOrigin(0.5)
        .setDepth(3)
      this.icons.push(icon)

      const small: Phaser.GameObjects.Image[] = []
      for (let i = 0; i < 5; i++) {
        small.push(
          scene.add
            .image(planet.x, planet.y, UNIT_TEX[planet.activeType])
            .setOrigin(0.5)
            .setDepth(3)
            .setVisible(false),
        )
      }
      this.stackIcons.push(small)
    }
  }

  /**
   * @param cssPerWorld 1 个世界单位对应多少屏幕 CSS 像素（= zoom × 画布显示缩放）
   */
  sync(battle: Battle, cssPerWorld: number, time = 0): void {
    const g = this.gfx
    g.clear()

    const want = clamp(LABEL_CSS_SIZE / Math.max(0.08, cssPerWorld), LABEL_MIN, LABEL_MAX)
    if (Math.abs(want - this.fontSize) > 0.5) {
      this.fontSize = want
      for (const label of this.labels) label.setFontSize(want)
    }
    const fontSize = this.fontSize

    const wantRes = clamp(RES_LABEL_CSS_SIZE / Math.max(0.08, cssPerWorld), 8, 26)
    if (Math.abs(wantRes - this.resourceFontSize) > 0.5) {
      this.resourceFontSize = wantRes
      for (const label of this.resourceLabels) label.setFontSize(wantRes)
    }
    const resourceFont = this.resourceFontSize || wantRes

    for (const planet of battle.planets) {
      // 底色永远按归属渲染
      const color = ownerColor(planet.owner)
      const claimed = planet.owner !== OWNER.neutral

      // 轨道/星环的后半段先画，随后被星球本体挡住
      this.drawDecor(g, planet, time, 'back')

      // 站点本体：实心马卡龙圆 + 同色系深一档的粗描边，像一颗棋子
      if (claimed) {
        g.fillStyle(color, 1)
        g.fillCircle(planet.x, planet.y, planet.r)
        g.lineStyle(Math.max(2, planet.r * 0.075), shade(color, 0.55), 0.95)
        g.strokeCircle(planet.x, planet.y, planet.r)
      } else {
        g.fillStyle(color, 0.16)
        g.fillCircle(planet.x, planet.y, planet.r)
        g.lineStyle(Math.max(2.5, planet.r * 0.085), color, 0.55)
        g.strokeCircle(planet.x, planet.y, planet.r)
      }

      // 前半段画在本体之上
      this.drawDecor(g, planet, time, 'front')
      this.syncIcons(planet, color, claimed)
      if (planet.resource) this.drawResourceRing(g, planet)
      this.drawLabel(planet, color, claimed, fontSize)
      this.drawResourceLabel(planet, resourceFont)
    }
  }

  /** 装饰：星球类型自己的卫星 / 星环，前半与后半分开画以形成遮挡 */
  private drawDecor(
    g: Phaser.GameObjects.Graphics,
    planet: Planet,
    time: number,
    phase: 'back' | 'front',
  ): void {
    const decor = KIND_DECOR[planet.kind]
    const color = shade(PLANET_KINDS[planet.kind].color, 0.78)
    const tilt = -0.32
    const from = phase === 'back' ? Math.PI : 0
    const to = phase === 'back' ? Math.PI * 2 : Math.PI

    if (decor.ring === 'thick') {
      this.strokeOrbit(g, planet.x, planet.y, planet.r * 1.35, planet.r * 1.35 * 0.42, tilt, color, 0.45, 3, false, from, to)
    } else if (decor.ring === 'thin') {
      this.strokeOrbit(g, planet.x, planet.y, planet.r * 1.48, planet.r * 1.48 * 0.42, tilt, color, 0.34, 1.8, false, from, to)
    } else if (decor.ring === 'double') {
      this.strokeOrbit(g, planet.x, planet.y, planet.r * 1.32, planet.r * 1.32 * 0.48, tilt, color, 0.4, 2, false, from, to)
      this.strokeOrbit(g, planet.x, planet.y, planet.r * 1.52, planet.r * 1.52 * 0.44, tilt, color, 0.26, 1.5, false, from, to)
    }

    if (decor.moons <= 0) return

    const rx = planet.r * decor.orbit
    const ry = rx * 0.54
    this.strokeOrbit(
      g,
      planet.x,
      planet.y,
      rx,
      ry,
      tilt,
      color,
      decor.dashed ? 0.26 : 0.16,
      1,
      decor.dashed,
      from,
      to,
    )

    for (let i = 0; i < decor.moons; i++) {
      const angle = time * 0.35 + (i * Math.PI * 2) / decor.moons + planet.id * 1.3
      const norm = ((angle % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2)
      const isBack = norm >= Math.PI && norm <= Math.PI * 2
      if ((phase === 'back') !== isBack) continue

      const moon = ellipsePoint(planet.x, planet.y, rx, ry, tilt, angle)
      g.fillStyle(color, isBack ? 0.55 : 0.9)
      g.fillCircle(moon.x, moon.y, decor.moonSize)
    }
  }

  /** 描一条可倾斜的椭圆轨道；可只画角度区间，从而分前后两段 */
  private strokeOrbit(
    g: Phaser.GameObjects.Graphics,
    cx: number,
    cy: number,
    rx: number,
    ry: number,
    tilt: number,
    color: number,
    alpha: number,
    width = 1,
    dashed = false,
    from = 0,
    to = Math.PI * 2,
  ): void {
    g.lineStyle(width, color, alpha)
    const steps = 44
    for (let i = 0; i < steps; i++) {
      if (dashed && i % 2 === 1) continue
      const a0 = (Math.PI * 2 * i) / steps
      const a1 = (Math.PI * 2 * (i + 1)) / steps
      const mid = a0 + (a1 - a0) / 2
      if (mid < from || mid >= to) continue
      const p0 = ellipsePoint(cx, cy, rx, ry, tilt, a0)
      const p1 = ellipsePoint(cx, cy, rx, ry, tilt, a1)
      g.lineBetween(p0.x, p0.y, p1.x, p1.y)
    }
  }

  /** 星球内部：中间大图标 = 当前生产兵种；周围小图标 = 其他已有兵种 */
  private syncIcons(planet: Planet, color: number, claimed: boolean): void {
    const central = this.icons[planet.id]
    if (!central) return

    const others: UnitTypeId[] = []
    for (const stack of planet.stacks) {
      if (stack.count <= 0) continue
      if (stack.typeId === planet.activeType) continue
      if (!others.includes(stack.typeId)) others.push(stack.typeId)
    }

    const tint = shade(color, claimed ? 0.5 : 0.72)
    const texture = UNIT_TEX[planet.activeType]
    if (central.texture.key !== texture) central.setTexture(texture)
    const centralSize = planet.r * (others.length > 0 ? 1.0 : 1.5)
    central.setVisible(true)
    central.setPosition(planet.x, planet.y)
    central.setDisplaySize(centralSize, centralSize)
    central.setTint(tint)
    central.setAlpha(claimed ? 0.9 : 0.65)

    const small = this.stackIcons[planet.id] ?? []
    for (let i = 0; i < small.length; i++) {
      const icon = small[i] as Phaser.GameObjects.Image
      const typeId = others[i]
      if (!typeId) {
        icon.setVisible(false)
        continue
      }
      const angle = -Math.PI / 2 + (i / Math.max(1, others.length)) * Math.PI * 2
      const radius = planet.r * 0.62
      const size = planet.r * 0.5
      const key = UNIT_TEX[typeId]
      if (icon.texture.key !== key) icon.setTexture(key)
      icon.setVisible(true)
      icon.setPosition(planet.x + Math.cos(angle) * radius, planet.y + Math.sin(angle) * radius)
      icon.setDisplaySize(size, size)
      icon.setTint(shade(UNIT_COLORS[typeId] ?? 0xffffff, 0.8))
      icon.setAlpha(0.85)
    }
  }

  /** 兵力数字：圆外下方，纯文字 */
  private drawLabel(
    planet: Planet,
    color: number,
    claimed: boolean,
    fontSize: number,
  ): void {
    const label = this.labels[planet.id]
    if (!label) return

    const count = garrisonCount(planet)
    const shown = count > 999 ? `${(count / 1000).toFixed(1)}k` : String(count)
    label.setText(claimed ? `${shown}/${this.battle.garrisonCapOf(planet)}` : shown)
    label.setPosition(planet.x, planet.y + planet.r + fontSize * 1.25 + 4)
    label.setColor(claimed ? `#${color.toString(16).padStart(6, '0')}` : CSS.dim)
  }

  /** 资源星：一圈极细的资源色外环 */
  private drawResourceRing(g: Phaser.GameObjects.Graphics, planet: Planet): void {
    if (!planet.resource) return
    const def = RESOURCES[planet.resource]
    g.lineStyle(3, def.color, 0.5)
    g.strokeCircle(planet.x, planet.y, planet.r + 11)
  }

  /** 资源星名称与增益：挂在驻军数字下方 */
  private drawResourceLabel(planet: Planet, fontSize: number): void {
    const label = this.resourceLabels[planet.id]
    if (!label) return
    if (!planet.resource) {
      label.setVisible(false)
      return
    }
    const def = RESOURCES[planet.resource]
    const extra = planet.extraCap > 0 ? ` · 屯军+${planet.extraCap}` : ''
    label.setText(`${resourceName(def)} · ${resourceBonus(def)}${extra}`)
    label.setColor(def.css)
    label.setPosition(planet.x, planet.y + planet.r + fontSize * 2.5 + 10)
    label.setVisible(true)
  }
}

function clamp(value: number, min: number, max: number): number {
  return value < min ? min : value > max ? max : value
}

function ellipsePoint(
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  tilt: number,
  angle: number,
): { x: number; y: number } {
  const ex = Math.cos(angle) * rx
  const ey = Math.sin(angle) * ry
  const c = Math.cos(tilt)
  const s = Math.sin(tilt)
  return { x: cx + ex * c - ey * s, y: cy + ex * s + ey * c }
}
