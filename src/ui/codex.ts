import { ITEMS } from '../data/items'
import type { ItemDef } from '../data/items'
import { RATIO_STATS } from '../data/stats'
import { UNITS, UNIT_ORDER } from '../data/units'
import type { UnitDef } from '../data/units'
import { itemDesc, itemName, rarityLabel, statLabel, t, unitDesc, unitName, unitRole } from '../i18n'
import { UNIT_CSS } from '../view/palette'
import { statGlyph, unitGlyph } from './glyph'

const RARITY_COLOR: Record<string, string> = {
  common: '#A9C7D8',
  rare: '#B7E8C0',
  epic: '#D8BFF2',
}

export interface CodexCallbacks {
  onClose(): void
}

/** 首页图鉴：全部道具与星舰的只读资料 */
export class CodexPanel {
  readonly root: HTMLDivElement
  private readonly grid: HTMLDivElement
  private readonly countEl: HTMLSpanElement
  private readonly tabItems: HTMLButtonElement
  private readonly tabShips: HTMLButtonElement
  private readonly onKeyDown: (event: KeyboardEvent) => void

  constructor(parent: HTMLElement, private readonly callbacks: CodexCallbacks) {
    this.root = document.createElement('div')
    this.root.className = 'codex'
    this.root.addEventListener('pointerdown', (event) => {
      if (event.target === this.root) this.close()
    })

    const card = document.createElement('div')
    card.className = 'codex-card'

    const head = document.createElement('div')
    head.className = 'codex-head'
    const title = document.createElement('div')
    title.className = 'codex-title'
    title.textContent = t().codex
    this.countEl = document.createElement('span')
    this.countEl.className = 'codex-count'
    const close = document.createElement('button')
    close.type = 'button'
    close.className = 'codex-close'
    close.textContent = t().close
    close.addEventListener('click', () => this.close())
    head.append(title, this.countEl, close)

    const tabs = document.createElement('div')
    tabs.className = 'codex-tabs'
    this.tabItems = document.createElement('button')
    this.tabItems.type = 'button'
    this.tabItems.className = 'codex-tab'
    this.tabItems.textContent = t().codexTabItems
    this.tabItems.addEventListener('click', () => this.showTab('items'))
    this.tabShips = document.createElement('button')
    this.tabShips.type = 'button'
    this.tabShips.className = 'codex-tab'
    this.tabShips.textContent = t().codexTabShips
    this.tabShips.addEventListener('click', () => this.showTab('ships'))
    tabs.append(this.tabItems, this.tabShips)

    this.grid = document.createElement('div')
    this.grid.className = 'codex-grid'

    card.append(head, tabs, this.grid)
    this.root.append(card)
    parent.append(this.root)

    this.onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') this.close()
    }
    document.addEventListener('keydown', this.onKeyDown)

    this.showTab('items')
  }

  private showTab(tab: 'items' | 'ships'): void {
    this.tabItems.classList.toggle('codex-tab--active', tab === 'items')
    this.tabShips.classList.toggle('codex-tab--active', tab === 'ships')
    this.countEl.textContent = t().codexCount(ITEMS.length, UNIT_ORDER.length)
    this.grid.replaceChildren()
    if (tab === 'items') {
      for (const item of ITEMS) this.grid.append(this.itemCard(item))
    } else {
      for (const typeId of UNIT_ORDER) this.grid.append(this.shipCard(UNITS[typeId]))
    }
  }

  private itemCard(item: ItemDef): HTMLElement {
    const card = document.createElement('article')
    card.className = 'codex-item'
    card.style.setProperty('--codex-tone', RARITY_COLOR[item.rarity] ?? '#9B968C')

    const top = document.createElement('div')
    top.className = 'codex-top'
    const icon = document.createElement('span')
    icon.className = 'codex-icon'
    icon.append(statGlyph(item.effects[0]?.stat ?? 'keyword'))
    const nameWrap = document.createElement('div')
    nameWrap.className = 'codex-name-wrap'
    const name = document.createElement('div')
    name.className = 'codex-name'
    name.textContent = itemName(item)
    const rarity = document.createElement('span')
    rarity.className = 'codex-tag'
    rarity.textContent = rarityLabel(item.rarity)
    nameWrap.append(name, rarity)
    top.append(icon, nameWrap)

    const desc = document.createElement('p')
    desc.className = 'codex-desc'
    desc.textContent = itemDesc(item)

    const effects = document.createElement('div')
    effects.className = 'codex-effects'
    for (const effect of item.effects) effects.append(this.effectChip(effect.stat, effect.value))

    card.append(top, desc, effects)
    return card
  }

  private effectChip(stat: Parameters<typeof statLabel>[0], value: number): HTMLElement {
    const chip = document.createElement('span')
    chip.className = 'codex-effect'
    const icon = document.createElement('span')
    icon.className = 'codex-effect-icon'
    icon.append(statGlyph(stat))
    const text = document.createElement('span')
    const amount = RATIO_STATS.has(stat)
      ? `${Math.round(Math.abs(value) * 100)}%`
      : `${Math.abs(value)}`
    text.textContent = `${statLabel(stat)} ${value >= 0 ? '+' : '−'}${amount}`
    chip.append(icon, text)
    return chip
  }

  private shipCard(def: UnitDef): HTMLElement {
    const card = document.createElement('article')
    card.className = 'codex-ship'
    card.style.setProperty('--codex-tone', UNIT_CSS[def.id] ?? '#F6F2EA')

    const top = document.createElement('div')
    top.className = 'codex-top'
    const icon = document.createElement('span')
    icon.className = 'codex-icon codex-icon--ship'
    icon.append(unitGlyph(def.id))
    const nameWrap = document.createElement('div')
    nameWrap.className = 'codex-name-wrap'
    const name = document.createElement('div')
    name.className = 'codex-name'
    name.textContent = unitName(def)
    const role = document.createElement('span')
    role.className = 'codex-tag'
    role.textContent = unitRole(def)
    nameWrap.append(name, role)
    top.append(icon, nameWrap)

    const desc = document.createElement('p')
    desc.className = 'codex-desc'
    desc.textContent = unitDesc(def)

    const stats = document.createElement('div')
    stats.className = 'codex-stats'
    stats.append(
      this.statRow(t().codexSpeed, String(Math.round(def.speed))),
      this.statRow(t().statAtkCd, `${def.atkCd.toFixed(1)}s`),
      this.statRow(t().statHp, t().perTier(Math.round(def.growth.hp * 100))),
      this.statRow(t().statAtk, t().perTier(Math.round(def.growth.atk * 100))),
    )

    const extra = document.createElement('div')
    extra.className = 'codex-effects'
    extra.append(this.plainChip(`${t().codexProd} ×${def.prodMul.toFixed(1)}`))

    card.append(top, desc, stats, extra)
    return card
  }

  private statRow(label: string, value: string): HTMLElement {
    const row = document.createElement('div')
    row.className = 'codex-stat'
    const key = document.createElement('span')
    key.textContent = label
    const val = document.createElement('span')
    val.textContent = value
    row.append(key, val)
    return row
  }

  private plainChip(text: string): HTMLElement {
    const chip = document.createElement('span')
    chip.className = 'codex-effect'
    chip.textContent = text
    return chip
  }

  private close(): void {
    this.callbacks.onClose()
  }

  destroy(): void {
    document.removeEventListener('keydown', this.onKeyDown)
    this.root.remove()
  }
}
