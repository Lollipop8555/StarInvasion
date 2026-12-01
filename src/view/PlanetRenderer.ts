import Phaser from 'phaser'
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
  private readonly planets: Planet[]
  private fontSize = 0
  private resourceFontSize = 0

  constructor(scene: Phaser.Scene, battle: Battle) {
    this.planets = battle.planets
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

      // 星球内部：当前选中的兵种图形（同阵营色调压暗）
      const icon = scene.add
        .image(planet.x, planet.y, UNIT_TEX[planet.activeType])
        .setOrigin(0.5)
        .setDepth(3)
      this.icons.push(icon)
    }
  }

  /**
   * @param cssPerWorld 1 个世界单位对应多少屏幕 CSS 像素（= zoom × 画布显示缩放）
   */
  sync(battle: Battle, cssPerWorld: number): void {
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
      // 底色永远按归属渲染；金矿星只用金色外环标记，不能盖掉阵营色
      const color = ownerColor(planet.owner)
      const claimed = planet.owner !== OWNER.neutral

      if (claimed) {
        g.fillStyle(color, 1)
        g.fillCircle(planet.x, planet.y, planet.r)
      } else {
        g.fillStyle(color, 0.06)
        g.fillCircle(planet.x, planet.y, planet.r)
        g.lineStyle(2, color, 0.45)
        g.strokeCircle(planet.x, planet.y, planet.r)
      }

      this.drawComposition(g, planet)
      this.syncIcon(planet, color)
      if (planet.resource) this.drawResourceRing(g, planet)
      this.drawLabel(planet, color, claimed, fontSize)
      this.drawResourceLabel(planet, resourceFont)
    }
  }

  /** 星球内部显示当前兵种：同阵营色调压暗，作为印记 */
  private syncIcon(planet: Planet, color: number): void {
    const icon = this.icons[planet.id]
    if (!icon) return

    // 中立星不生产，不显示兵种
    const visible = planet.owner !== OWNER.neutral
    icon.setVisible(visible)
    if (!visible) return

    const texture = UNIT_TEX[planet.activeType]
    if (icon.texture.key !== texture) icon.setTexture(texture)
    icon.setPosition(planet.x, planet.y)
    icon.setDisplaySize(planet.r * 1.5, planet.r * 1.5)
    icon.setTint(shade(color, 0.52))
    icon.setAlpha(0.72)
  }

  /** 驻军构成：细分段圆环 */
  private drawComposition(g: Phaser.GameObjects.Graphics, planet: Planet): void {
    const total = garrisonCount(planet)
    if (total <= 0) return

    const claimed = planet.owner !== OWNER.neutral
    const radius = planet.r + 9
    const width = 4
    const gap = 0.07
    let start = -Math.PI / 2

    for (const stack of planet.stacks) {
      const span = (stack.count / total) * Math.PI * 2
      const color = UNIT_COLORS[stack.typeId] ?? 0xffffff

      if (span > gap) {
        const a0 = start + gap / 2
        const a1 = start + span - gap / 2

        g.lineStyle(width, color, claimed ? 0.95 : 0.4)
        g.beginPath()
        g.arc(planet.x, planet.y, radius, a0, a1)
        g.strokePath()

        g.fillStyle(color, claimed ? 0.95 : 0.4)
        g.fillCircle(planet.x + Math.cos(a0) * radius, planet.y + Math.sin(a0) * radius, width / 2)
        g.fillCircle(planet.x + Math.cos(a1) * radius, planet.y + Math.sin(a1) * radius, width / 2)
      }

      start += span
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
    label.setText(count > 999 ? `${(count / 1000).toFixed(1)}k` : String(count))
    label.setPosition(planet.x, planet.y + planet.r + fontSize * 1.25 + 4)
    label.setColor(claimed ? `#${color.toString(16).padStart(6, '0')}` : CSS.dim)
  }

  /** 资源星：一圈极细的资源色外环 */
  private drawResourceRing(g: Phaser.GameObjects.Graphics, planet: Planet): void {
    if (!planet.resource) return
    const def = RESOURCES[planet.resource]
    g.lineStyle(1.5, def.color, 0.75)
    g.strokeCircle(planet.x, planet.y, planet.r + 16)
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
    label.setText(`${resourceName(def)} · ${resourceBonus(def)}`)
    label.setColor(def.css)
    label.setPosition(planet.x, planet.y + planet.r + fontSize * 2.5 + 10)
    label.setVisible(true)
  }
}

function clamp(value: number, min: number, max: number): number {
  return value < min ? min : value > max ? max : value
}
