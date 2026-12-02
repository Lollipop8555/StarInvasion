import { UNIT_ORDER, UNITS } from '../data/units'
import { unitName } from '../i18n'
import type { UnitTypeId } from '../sim/types'
import { UNIT_CSS } from '../view/palette'
import { unitGlyph } from './glyph'

const RADIUS = 100

interface WheelEntry {
  node: HTMLButtonElement
  pips: HTMLElement[]
}

/** 星球旁的环形兵种轮盘：几何图形 + 阶数刻度 */
export class UnitWheel {
  private readonly root: HTMLDivElement
  private readonly plate: HTMLDivElement
  private readonly entries = new Map<UnitTypeId, WheelEntry>()
  private pick: ((type: UnitTypeId) => void) | null = null

  constructor(parent: HTMLElement) {
    this.root = document.createElement('div')
    this.root.className = 'wheel'
    this.root.style.display = 'none'

    const backdrop = document.createElement('div')
    backdrop.className = 'wheel-backdrop'
    backdrop.addEventListener('pointerdown', (event) => {
      event.stopPropagation()
      this.close()
    })
    this.root.append(backdrop)

    // 不透明圆环：中心镂空，只有环带盖住地图
    this.plate = document.createElement('div')
    this.plate.className = 'wheel-plate'
    this.root.append(this.plate)

    UNIT_ORDER.forEach((typeId, index) => {
      const angle = -Math.PI / 2 + (index / UNIT_ORDER.length) * Math.PI * 2
      const node = document.createElement('button')
      node.type = 'button'
      node.className = 'wheel-btn'
      node.style.color = UNIT_CSS[typeId] ?? '#fff'
      node.dataset.x = String(Math.cos(angle) * RADIUS)
      node.dataset.y = String(Math.sin(angle) * RADIUS)
      node.title = unitName(UNITS[typeId])

      node.append(unitGlyph(typeId))

      const tier = document.createElement('span')
      tier.className = 'wheel-tier'
      const pips: HTMLElement[] = []
      for (let i = 0; i < 4; i++) {
        const pip = document.createElement('i')
        tier.append(pip)
        pips.push(pip)
      }
      node.append(tier)

      node.addEventListener('pointerdown', (event) => event.stopPropagation())
      node.addEventListener('click', () => {
        this.pick?.(typeId)
        this.close()
      })

      this.entries.set(typeId, { node, pips })
      this.root.append(node)
    })

    parent.append(this.root)
  }

  get isOpen(): boolean {
    return this.root.style.display !== 'none'
  }

  open(
    clientX: number,
    clientY: number,
    current: UnitTypeId,
    owned: ReadonlyArray<{ typeId: UnitTypeId; tier: number }>,
    onPick: (type: UnitTypeId) => void,
  ): void {
    this.pick = onPick
    this.root.style.display = 'block'
    this.root.style.setProperty('--wx', `${clientX}px`)
    this.root.style.setProperty('--wy', `${clientY}px`)

    // 环带外径贴着按钮外沿，中心留空
    const outer = RADIUS + 22
    const plateSize = outer * 2
    const cx = Math.max(outer + 8, Math.min(window.innerWidth - outer - 8, clientX))
    const cy = Math.max(outer + 8, Math.min(window.innerHeight - outer - 8, clientY))
    this.plate.style.left = `${cx}px`
    this.plate.style.top = `${cy}px`
    this.plate.style.width = `${plateSize}px`
    this.plate.style.height = `${plateSize}px`

    const ownedMap = new Map(owned.map((slot) => [slot.typeId, slot.tier]))

    for (const [typeId, entry] of this.entries) {
      const tier = ownedMap.get(typeId)
      const first = entry.node.dataset.x
      const second = entry.node.dataset.y
      entry.node.style.display = tier ? 'flex' : 'none'
      entry.node.title = unitName(UNITS[typeId])
      entry.node.style.left = `${cx + Number(first)}px`
      entry.node.style.top = `${cy + Number(second)}px`
      entry.node.classList.toggle('wheel-btn--active', typeId === current)
      entry.pips.forEach((pip, index) => {
        pip.classList.toggle('on', tier !== undefined && index < tier)
      })
    }
  }

  close(): void {
    this.root.style.display = 'none'
    this.pick = null
  }

  destroy(): void {
    this.root.remove()
    this.pick = null
  }
}
