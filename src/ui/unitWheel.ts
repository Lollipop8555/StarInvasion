import { UNITS } from '../data/units'
import { unitName } from '../i18n'
import type { UnitTypeId } from '../sim/types'
import { UNIT_CSS } from '../view/palette'
import { setGlyph, unitGlyph } from './glyph'

const RADIUS = 84
/** 编队上限 6 个槽位，轮盘不再按全部机型建节点 */
const MAX_SLOTS = 6

interface WheelSlot {
  node: HTMLButtonElement
  glyph: SVGSVGElement
  pips: HTMLElement[]
  typeId: UnitTypeId | null
  tier: number
}

/** 星球旁的环形兵种轮盘：固定 6 槽，按已拥有数量均分角度 */
export class UnitWheel {
  private readonly root: HTMLDivElement
  private readonly plate: HTMLDivElement
  private readonly slots: WheelSlot[] = []
  private pick: ((card: { typeId: UnitTypeId; tier: number }) => void) | null = null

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

    for (let index = 0; index < MAX_SLOTS; index++) {
      const node = document.createElement('button')
      node.type = 'button'
      node.className = 'wheel-btn'
      node.style.display = 'none'

      const glyph = unitGlyph('scout')
      node.append(glyph)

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
        const slot = this.slots[index]
        if (!slot?.typeId) return
        this.pick?.({ typeId: slot.typeId, tier: slot.tier })
        this.close()
      })

      this.slots.push({ node, glyph, pips, typeId: null, tier: 1 })
      this.root.append(node)
    }

    parent.append(this.root)
  }

  get isOpen(): boolean {
    return this.root.style.display !== 'none'
  }

  open(
    clientX: number,
    clientY: number,
    current: { typeId: UnitTypeId; tier: number },
    owned: ReadonlyArray<{ typeId: UnitTypeId; tier: number }>,
    onPick: (card: { typeId: UnitTypeId; tier: number }) => void,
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

    const list = owned.slice(0, MAX_SLOTS)
    const count = list.length
    // 只有一种机型时不需要环形菜单：收起底座，把唯一的按钮放在星球上方
    this.plate.style.display = count > 1 ? 'block' : 'none'
    const radius = count > 1 ? RADIUS : 62
    for (let index = 0; index < MAX_SLOTS; index++) {
      const slot = this.slots[index]
      if (!slot) continue
      const item = list[index]
      if (!item) {
        slot.typeId = null
        slot.node.style.display = 'none'
        continue
      }

      slot.typeId = item.typeId
      slot.tier = item.tier
      slot.node.style.display = 'flex'
      slot.node.style.color = UNIT_CSS[item.typeId] ?? '#fff'
      slot.node.title = unitName(UNITS[item.typeId])
      setGlyph(slot.glyph, item.typeId)

      // 只按当前拥有的数量均分角度：3 个就 120°，6 个就 60°
      const angle = -Math.PI / 2 + (index / Math.max(1, count)) * Math.PI * 2
      slot.node.style.left = `${cx + Math.cos(angle) * radius}px`
      slot.node.style.top = `${cy + Math.sin(angle) * radius}px`
      slot.node.classList.toggle(
        'wheel-btn--active',
        item.typeId === current.typeId && item.tier === current.tier,
      )
      slot.pips.forEach((pip, pipIndex) => {
        pip.classList.toggle('on', pipIndex < item.tier)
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
