import { ITEMS_BY_ID } from '../data/items'
import { itemDesc, itemName, rarityLabel, statLabel, t, unitDesc, unitName, unitRole, unitShort } from '../i18n'
import { GALAXY_UNIT_ORDER, UNITS } from '../data/units'
import type { UnitDef } from '../data/units'
import { rerollPrice } from '../run/shop'
import type { ShopOffer } from '../run/shop'
import { MAX_SLOTS, mergeTierOf } from '../run/roster'
import type { RunState } from '../store'
import type { UnitTypeId } from '../sim/types'
import { UNIT_CSS } from '../view/palette'
import { itemGlyph, setGlyph, unitGlyph } from './glyph'

export const TIER_LABEL = ['', 'I', 'II', 'III', 'IV']
const RARITY_COLOR: Record<string, string> = {
  common: '#A9C7D8',
  rare: '#B7E8C0',
  epic: '#D8BFF2',
}

const ICON_LOCK =
  '<svg viewBox="0 0 12 12" aria-hidden="true"><rect x="2.6" y="5.4" width="6.8" height="5" rx="1.2"/><path d="M4.2 5.4V3.9a1.8 1.8 0 0 1 3.6 0v1.5" fill="none" stroke="currentColor" stroke-width="1.3"/></svg>'
const ICON_UNLOCK =
  '<svg viewBox="0 0 12 12" aria-hidden="true"><rect x="2.6" y="5.4" width="6.8" height="5" rx="1.2" fill="none" stroke="currentColor" stroke-width="1.2"/><path d="M4.2 5.4V3.9a1.8 1.8 0 0 1 3.3-1" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"/></svg>'

const ICON_CLOSE =
  '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4 4 L12 12 M12 4 L4 12" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/></svg>'
const ICON_MERGE =
  '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4 10 L8 6 L12 10" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/><path d="M4 13.5 L8 9.5 L12 13.5" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/></svg>'
const ICON_BUY =
  '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 3 V13 M3 8 H13" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/></svg>'
const ICON_SELL =
  '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3.2 4.4 H12.8 M6 4.4 V3.2 A0.9 0.9 0 0 1 6.9 2.3 H9.1 A0.9 0.9 0 0 1 10 3.2 V4.4" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/><path d="M4.5 4.4 L5 13 A0.9 0.9 0 0 0 5.9 13.9 H10.1 A0.9 0.9 0 0 0 11 13 L11.5 4.4" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>'
const ICON_TO_TOP =
  '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3.5 3 H12.5" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/><path d="M8 13 V6 M4.8 9 L8 5.8 L11.2 9" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>'

export interface ShopCallbacks {
  onBuy(offer: ShopOffer): void
  onSell(index: number): void
  onMerge(index: number): void
  onMoveToFront(index: number): void
  onReroll(): void
  onContinue(): void
  onPickStarter(typeId: UnitTypeId): void
  onToggleLock(index: number): void
  onToggleLang(): void
  /** 选择起始机型时返回首页 */
  onBack(): void
}

interface SlotNode {
  root: HTMLDivElement
  glyph: SVGSVGElement
  name: HTMLSpanElement
  tier: HTMLSpanElement
  pips: HTMLElement[]
  need: HTMLSpanElement
}

interface CardNode {
  root: HTMLDivElement
  tag: HTMLSpanElement
  name: HTMLSpanElement
  sub: HTMLSpanElement
  tier: HTMLSpanElement
  pips: HTMLElement[]
  price: HTMLSpanElement
  buy: HTMLButtonElement
  buyLabel: HTMLSpanElement
  lock: HTMLButtonElement
}

interface DetailRow {
  label: string
  value: string
}

interface DetailSpec {
  kind: string
  name: string
  tone?: string
  sub?: string
  desc?: string
  rows?: DetailRow[]
  price?: string
  priceTone?: 'gold' | 'warn'
  secondary?: {
    label: string
    icon: 'merge'
    run: () => void
  }
  tertiary?: {
    label: string
    icon: 'toTop'
    disabled?: boolean
    run: () => void
  }
  primary?: {
    label: string
    icon: 'buy' | 'sell'
    danger?: boolean
    disabled?: boolean
    run: () => void
  }
}

/** 商店：6 槽 + 4 卡，买入与锁定都在卡片上 */
export class ShopPanel {
  readonly root: HTMLDivElement
  private readonly titleEl: HTMLDivElement
  private readonly supplyTag: HTMLSpanElement
  private readonly creditsTag: HTMLSpanElement
  private readonly creditsEl: HTMLSpanElement
  private readonly langBtn: HTMLButtonElement
  private readonly backBtn: HTMLButtonElement
  private readonly starterWrap: HTMLDivElement
  private readonly slotsWrap: HTMLDivElement
  private readonly slotsSection: HTMLDivElement
  private readonly itemsSection: HTMLDivElement
  private readonly itemsWrap: HTMLDivElement
  private readonly itemsHead: HTMLDivElement
  private readonly cardsSection: HTMLDivElement
  private readonly cardsWrap: HTMLDivElement
  private readonly body: HTMLDivElement
  private readonly footer: HTMLDivElement
  private readonly rerollBtn: HTMLButtonElement
  private readonly continueBtn: HTMLButtonElement
  private readonly toastEl: HTMLDivElement
  private readonly popover: HTMLDivElement
  private readonly onKeyDown: (event: KeyboardEvent) => void
  private readonly onOutside: (event: MouseEvent) => void
  private readonly onScroll: (event: Event) => void

  private readonly slots: SlotNode[] = []
  private readonly cards: CardNode[] = []
  private readonly starters: {
    root: HTMLButtonElement
    name: HTMLSpanElement
    role: HTMLSpanElement
    desc: HTMLSpanElement
  }[] = []

  private readonly callbacks: ShopCallbacks
  private offers: ShopOffer[] = []
  private mode: 'starter' | 'shop' = 'starter'
  private continueLabel: string | null = null
  private run: RunState | null = null
  private detailOpen = false

  constructor(parent: HTMLElement, callbacks: ShopCallbacks) {
    this.callbacks = callbacks

    this.root = document.createElement('div')
    this.root.className = 'shop panel'

    // ---- 顶部
    const head = document.createElement('div')
    head.className = 'shop-head'

    const titleBlock = document.createElement('div')
    titleBlock.className = 'shop-title-block'
    this.supplyTag = label(t().supply)
    titleBlock.append(this.supplyTag)
    this.titleEl = document.createElement('div')
    this.titleEl.className = 'shop-title'
    titleBlock.append(this.titleEl)

    const credits = document.createElement('div')
    credits.className = 'shop-credits'
    this.creditsTag = label(t().credits)
    credits.append(this.creditsTag)
    this.creditsEl = document.createElement('span')
    this.creditsEl.className = 'shop-credits-value'
    credits.append(this.creditsEl)

    this.langBtn = document.createElement('button')
    this.langBtn.type = 'button'
    this.langBtn.className = 'lang-btn'
    this.langBtn.textContent = t().langLabel
    this.langBtn.addEventListener('click', () => this.callbacks.onToggleLang())

    // 选起始机型时没有底栏按钮，这里给一条回首页的退路
    this.backBtn = document.createElement('button')
    this.backBtn.type = 'button'
    this.backBtn.className = 'lang-btn'
    this.backBtn.textContent = t().backHome
    this.backBtn.addEventListener('click', () => this.callbacks.onBack())

    const headActions = document.createElement('div')
    headActions.className = 'shop-head-actions'
    headActions.append(this.backBtn, this.langBtn)

    head.append(titleBlock, credits, headActions)

    // ---- 起始机选择
    this.starterWrap = document.createElement('div')
    this.starterWrap.className = 'starter-grid'
    for (const typeId of GALAXY_UNIT_ORDER) {
      const def = UNITS[typeId]
      const node = document.createElement('button')
      node.type = 'button'
      node.className = 'starter-card'
      node.style.color = UNIT_CSS[typeId] ?? '#F6F2EA'

      const glyph = unitGlyph(typeId)
      glyph.classList.add('starter-glyph')

      const head = document.createElement('span')
      head.className = 'starter-head'
      const name = document.createElement('span')
      name.className = 'starter-name'
      const role = document.createElement('span')
      role.className = 'starter-role'
      head.append(name, role)

      const desc = document.createElement('span')
      desc.className = 'starter-desc'

      name.textContent = unitName(def)
      role.textContent = unitRole(def)
      desc.textContent = unitDesc(def)

      node.append(glyph, head, desc)
      node.addEventListener('click', () => this.callbacks.onPickStarter(typeId))
      this.starters.push({ root: node, name, role, desc })
      this.starterWrap.append(node)
    }

    // ---- 槽位
    this.slotsSection = document.createElement('div')
    this.slotsSection.className = 'shop-section'
    this.slotsWrap = document.createElement('div')
    this.slotsWrap.className = 'shop-slots'

    for (let i = 0; i < MAX_SLOTS; i++) {
      const node = document.createElement('div')
      node.className = 'slot slot--empty'
      node.tabIndex = 0
      node.setAttribute('role', 'button')

      const glyph = unitGlyph('scout')
      glyph.style.display = 'none'
      const name = document.createElement('span')
      name.className = 'slot-name'
      name.textContent = '—'
      const tier = document.createElement('span')
      tier.className = 'slot-tier'
      const pips: HTMLElement[] = []
      for (let p = 0; p < 4; p++) {
        const pip = document.createElement('i')
        tier.append(pip)
        pips.push(pip)
      }

      const need = document.createElement('span')
      need.className = 'slot-need'

      // 点槽位只打开详情，出售在详情里操作
      node.addEventListener('click', () => this.openShipDetail(i, node))
      node.addEventListener('keydown', (event) => {
        if (event.key !== 'Enter' && event.key !== ' ') return
        event.preventDefault()
        this.openShipDetail(i, node)
      })

      node.append(glyph, name, tier, need)
      this.slots.push({ root: node, glyph, name, tier, pips, need })
      this.slotsWrap.append(node)
    }

    this.slotsSection.append(sectionHead(t().loadout), this.slotsWrap)

    // ---- 已购道具
    this.itemsSection = document.createElement('div')
    this.itemsSection.className = 'shop-section'
    this.itemsWrap = document.createElement('div')
    this.itemsWrap.className = 'shop-items'
    bindDragScroll(this.itemsWrap)
    this.itemsHead = sectionHead(t().tech)
    this.itemsSection.append(this.itemsHead, this.itemsWrap)

    // ---- 货架
    this.cardsSection = document.createElement('div')
    this.cardsSection.className = 'shop-section'
    this.cardsWrap = document.createElement('div')
    this.cardsWrap.className = 'shop-cards'

    for (let i = 0; i < 4; i++) {
      const node = document.createElement('div')
      node.className = 'card'

      const lock = document.createElement('button')
      lock.type = 'button'
      lock.className = 'card-lock'
      lock.title = t().lockOff
      lock.innerHTML = ICON_UNLOCK
      lock.addEventListener('click', (event) => {
        event.stopPropagation()
        this.callbacks.onToggleLock(i)
      })

      const tag = document.createElement('span')
      tag.className = 'card-tag'
      const name = document.createElement('span')
      name.className = 'card-name'
      const sub = document.createElement('span')
      sub.className = 'card-sub'
      const tier = document.createElement('span')
      tier.className = 'card-tier'
      const pips: HTMLElement[] = []
      for (let p = 0; p < 4; p++) {
        const pip = document.createElement('i')
        tier.append(pip)
        pips.push(pip)
      }

      const buy = document.createElement('button')
      buy.type = 'button'
      buy.className = 'card-buy'
      const buyLabel = document.createElement('span')
      buyLabel.className = 'card-buy-label'
      buyLabel.textContent = t().buy
      const price = document.createElement('span')
      price.className = 'card-price'
      buy.append(buyLabel, price)
      buy.addEventListener('click', (event) => {
        event.stopPropagation()
        const offer = this.offers[i]
        if (offer) this.callbacks.onBuy(offer)
      })

      node.append(lock, tag, name, sub, tier, buy)
      node.tabIndex = 0
      node.setAttribute('role', 'button')
      node.addEventListener('click', () => {
        const offer = this.offers[i]
        if (offer) this.openOfferDetail(offer, node)
      })
      node.addEventListener('keydown', (event) => {
        if (event.key !== 'Enter' && event.key !== ' ') return
        event.preventDefault()
        const offer = this.offers[i]
        if (offer) this.openOfferDetail(offer, node)
      })
      this.cards.push({ root: node, tag, name, sub, tier, pips, price, buy, buyLabel, lock })
      this.cardsWrap.append(node)
    }

    this.cardsSection.append(sectionHead(t().offers), this.cardsWrap)

    // ---- 底部
    this.footer = document.createElement('div')
    this.footer.className = 'shop-actions'
    this.rerollBtn = document.createElement('button')
    this.rerollBtn.type = 'button'
    this.rerollBtn.className = 'shop-btn'
    this.rerollBtn.addEventListener('click', () => this.callbacks.onReroll())
    this.continueBtn = document.createElement('button')
    this.continueBtn.type = 'button'
    this.continueBtn.className = 'shop-btn shop-btn--primary'
    this.continueBtn.addEventListener('click', () => this.callbacks.onContinue())
    this.footer.append(this.rerollBtn, this.continueBtn)

    this.toastEl = document.createElement('div')
    this.toastEl.className = 'shop-toast'

    // ---- 详情浮层：舰艇 / 商品 / 道具共用，贴着被点的卡片弹出
    this.popover = document.createElement('div')
    this.popover.className = 'shop-pop'
    this.popover.style.display = 'none'
    this.popover.setAttribute('role', 'dialog')
    document.body.append(this.popover)

    this.onOutside = (event: MouseEvent) => {
      if (!this.detailOpen) return
      if (this.popover.contains(event.target as Node)) return
      this.closeDetail()
    }
    this.onScroll = (event: Event) => {
      if (!this.detailOpen) return
      const target = event.target as Node | null
      if (target && this.popover.contains(target)) return
      this.closeDetail()
    }
    this.onKeyDown = (event: KeyboardEvent) => {
      if (!this.detailOpen) return
      if (event.key === 'Escape') {
        event.preventDefault()
        this.closeDetail()
      }
    }
    document.addEventListener('keydown', this.onKeyDown)

    // 中间所有内容放进可滚动主体，底栏永远钉在下面
    this.body = document.createElement('div')
    this.body.className = 'shop-body'
    this.body.append(this.cardsSection, this.slotsSection, this.itemsSection)

    this.root.append(head, this.starterWrap, this.body, this.footer, this.toastEl)
    parent.append(this.root)
  }

  setContinueLabel(label: string | null): void {
    this.continueLabel = label
  }

  show(): void {
    this.root.style.display = 'flex'
  }

  hide(): void {
    this.root.style.display = 'none'
  }

  toast(message: string): void {
    this.toastEl.textContent = message
    this.toastEl.classList.add('shop-toast--show')
    window.setTimeout(() => this.toastEl.classList.remove('shop-toast--show'), 1600)
  }

  render(run: RunState, offers: ShopOffer[], mode: 'starter' | 'shop'): void {
    this.mode = mode
    this.offers = offers
    this.run = run
    this.closeDetail()

    this.supplyTag.textContent = t().supply
    this.creditsTag.textContent = t().credits
    this.langBtn.textContent = t().langLabel
    this.backBtn.textContent = t().backHome
    this.backBtn.style.display = mode === 'starter' ? 'inline-flex' : 'none'
    this.starters.forEach(({ root, name, role, desc }, index) => {
      const typeId = GALAXY_UNIT_ORDER[index]
      if (!typeId) return
      const def = UNITS[typeId]
      name.textContent = unitName(def)
      role.textContent = unitRole(def)
      desc.textContent = unitDesc(def)
      root.title = `${unitName(def)} · ${unitRole(def)}`
      root.setAttribute('aria-label', `${unitName(def)} · ${unitDesc(def)}`)
    })
    const loadoutTag = this.slotsSection.querySelector('.tag')
    if (loadoutTag) loadoutTag.textContent = t().loadout
    const offersTag = this.cardsSection.querySelector('.tag')
    if (offersTag) offersTag.textContent = t().offers

    this.titleEl.textContent =
      mode === 'starter' ? t().starterTitle : t().levelTitle(run.level)
    this.creditsEl.textContent = mode === 'starter' ? '—' : String(run.credits)

    this.starterWrap.style.display = mode === 'starter' ? 'grid' : 'none'
    this.slotsSection.style.display = mode === 'starter' ? 'none' : 'flex'
    this.itemsSection.style.display = mode === 'starter' ? 'none' : 'flex'
    this.cardsSection.style.display = mode === 'starter' ? 'none' : 'flex'
    this.footer.style.display = mode === 'starter' ? 'none' : 'flex'

    if (mode === 'starter') return

    this.continueBtn.textContent = this.continueLabel ?? t().enterLevel(run.level)
    this.rerollBtn.textContent = `${t().reroll} · ${rerollPrice(run.rerolls)}`
    this.rerollBtn.disabled = run.credits < rerollPrice(run.rerolls)

    this.renderSlots(run)
    this.renderItems(run)
    this.renderCards(run)
  }

  private renderSlots(run: RunState): void {
    this.slots.forEach((node, index) => {
      const slot = run.roster.slots[index]
      const empty = !slot

      node.root.classList.toggle('slot--empty', empty)
      node.root.tabIndex = empty ? -1 : 0
      node.glyph.style.display = empty ? 'none' : 'block'
      node.tier.style.display = empty ? 'none' : 'flex'

      if (!slot) {
        node.name.textContent = '—'
        node.root.style.color = '#5c574e'
        node.root.title = ''
        node.root.removeAttribute('aria-label')
        node.need.textContent = ''
        node.pips.forEach((pip) => pip.classList.remove('on'))
        return
      }

      const def = UNITS[slot.typeId]
      const color = UNIT_CSS[slot.typeId] ?? '#F6F2EA'
      node.root.style.color = color
      setGlyph(node.glyph, slot.typeId)
      node.name.textContent = unitShort(def)
      const tierLabel = TIER_LABEL[slot.tier] ?? 'IV'
      const label = `${unitName(def)} ${tierLabel}`
      node.root.title = label
      node.root.setAttribute('aria-label', label)
      node.pips.forEach((pip, p) => pip.classList.toggle('on', p < slot.tier))
      // 槽位里显示定位标签，不再显示恒为 1/2 的合成进度
      node.need.textContent = unitRole(def)
    })
  }

  private renderItems(run: RunState): void {
    this.itemsWrap.textContent = ''

    const totalCount = run.items.reduce((sum, stack) => sum + stack.count, 0)
    const headLabel = this.itemsHead.querySelector('.tag')
    if (headLabel) {
      headLabel.textContent =
        run.items.length > 0 ? t().techCount(run.items.length, totalCount) : t().tech
    }

    if (run.items.length === 0) {
      const empty = document.createElement('span')
      empty.className = 'detail-empty'
      empty.textContent = t().techEmpty
      this.itemsWrap.append(empty)
      return
    }

    for (const stack of run.items) {
      const def = ITEMS_BY_ID[stack.id]
      if (!def) continue

      const card = document.createElement('div')
      card.className = 'item-card'
      card.style.color = RARITY_COLOR[def.rarity] ?? '#9B968C'
      card.title = itemDesc(def)

      const top = document.createElement('div')
      top.className = 'item-top'

      const icon = document.createElement('span')
      icon.className = 'item-icon'
      icon.append(itemGlyph(def.id))
      top.append(icon)

      const badge = document.createElement('span')
      badge.className = 'item-count'
      badge.textContent = `×${stack.count}`
      top.append(badge)

      const name = document.createElement('div')
      name.className = 'item-name'
      name.textContent = itemName(def)

      card.append(top, name)
      card.tabIndex = 0
      card.setAttribute('role', 'button')
      card.addEventListener('click', () => this.openStackDetail(stack.id, stack.count, card))
      card.addEventListener('keydown', (event) => {
        if (event.key !== 'Enter' && event.key !== ' ') return
        event.preventDefault()
        this.openStackDetail(stack.id, stack.count, card)
      })
      this.itemsWrap.append(card)
    }
  }

  private renderCards(run: RunState): void {
    this.cards.forEach((node, index) => {
      const offer = this.offers[index]
      if (!offer) {
        node.root.style.display = 'none'
        return
      }

      node.root.style.display = 'flex'
      node.root.classList.toggle('card--sold', offer.sold)
      node.root.classList.toggle('card--locked', offer.locked && !offer.sold)
      node.lock.classList.toggle('card-lock--on', offer.locked && !offer.sold)
      node.lock.innerHTML = offer.locked ? ICON_LOCK : ICON_UNLOCK
      node.lock.title = offer.locked ? t().lockOn : t().lockOff
      node.lock.disabled = offer.sold
      node.buyLabel.textContent = t().buy

      if (offer.kind === 'unit') {
        const def = UNITS[offer.typeId]
        node.root.style.color = UNIT_CSS[offer.typeId] ?? '#F6F2EA'
        node.tag.textContent = t().tierUnitCard(TIER_LABEL[offer.tier] ?? 'I')
        node.name.textContent = unitName(def)
        node.sub.textContent = unitDesc(def)
        node.tier.style.display = 'flex'
        node.pips.forEach((pip, p) => pip.classList.toggle('on', p < offer.tier))
      } else {
        node.tier.style.display = 'none'
        const def = ITEMS_BY_ID[offer.itemId]
        if (!def) return
        node.root.style.color = RARITY_COLOR[def.rarity] ?? '#9B968C'
        node.tag.textContent = t().tierTech(rarityLabel(def.rarity))
        node.name.textContent = itemName(def)
        node.sub.textContent = itemDesc(def)
      }

      if (offer.sold) {
        node.price.textContent = t().sold
        node.buy.disabled = true
        node.buy.classList.remove('card-buy--ready')
        node.buy.classList.add('card-buy--sold')
      } else {
        node.buy.classList.remove('card-buy--sold')
        node.price.textContent = String(offer.price)
        const affordable = run.credits >= offer.price
        node.buy.disabled = !affordable
        node.buy.classList.toggle('card-buy--ready', affordable)
      }
    })
  }

  private openShipDetail(index: number, anchor: HTMLElement): void {
    const run = this.run
    const slot = run?.roster.slots[index]
    if (!run || !slot) return
    const def = UNITS[slot.typeId]
    const tierLabel = TIER_LABEL[slot.tier] ?? 'IV'
    const refund = Math.floor(slot.invested * 0.5)
    const lastOne = run.roster.slots.length <= 1
    const mergeTier = mergeTierOf(run.roster, index)

    this.openDetail({
      kind: t().kindRoster,
      name: `${unitName(def)} ${tierLabel}`,
      tone: UNIT_CSS[slot.typeId] ?? '#F6F2EA',
      sub: slot.tier >= 4 ? t().maxTier : unitRole(def),
      desc: unitDesc(def),
      rows: unitRows(def),
      price: lastOne ? t().toastKeepOne : t().refundLine(refund),
      priceTone: lastOne ? 'warn' : 'gold',
      secondary: mergeTier
        ? {
            label: t().mergeAction(TIER_LABEL[mergeTier] ?? 'IV'),
            icon: 'merge',
            run: () => this.callbacks.onMerge(index),
          }
        : undefined,
      tertiary: {
        label: t().moveToFront,
        icon: 'toTop',
        disabled: index === 0,
        run: () => this.callbacks.onMoveToFront(index),
      },
      primary: {
        label: t().sell,
        icon: 'sell',
        danger: true,
        disabled: lastOne,
        run: () => this.callbacks.onSell(index),
      },
    }, anchor)
  }

  private openOfferDetail(offer: ShopOffer, anchor: HTMLElement): void {
    const credits = this.run?.credits ?? 0
    const soldLabel = offer.sold ? t().sold : t().buy

    if (offer.kind === 'unit') {
      const def = UNITS[offer.typeId]
      const tierLabel = TIER_LABEL[offer.tier] ?? 'I'
      this.openDetail({
        kind: t().kindOffer,
        name: `${unitName(def)} ${tierLabel}`,
        tone: UNIT_CSS[offer.typeId] ?? '#F6F2EA',
        sub: t().tierUnitCard(tierLabel),
        desc: unitDesc(def),
        rows: unitRows(def),
        price: offer.sold ? t().sold : t().priceLine(offer.price),
        priceTone: offer.sold ? 'warn' : 'gold',
        primary: {
          label: soldLabel,
          icon: 'buy',
          disabled: offer.sold || credits < offer.price,
          run: () => this.callbacks.onBuy(offer),
        },
      }, anchor)
      return
    }
    const def = ITEMS_BY_ID[offer.itemId]
    if (!def) return
    this.openDetail({
      kind: t().kindTech,
      name: itemName(def),
      tone: RARITY_COLOR[def.rarity] ?? '#9B968C',
      sub: `${rarityLabel(def.rarity)} · ${t().tech}`,
      desc: itemDesc(def),
      price: offer.sold ? t().sold : t().priceLine(offer.price),
      priceTone: offer.sold ? 'warn' : 'gold',
      primary: {
        label: soldLabel,
        icon: 'buy',
        disabled: offer.sold || credits < offer.price,
        run: () => this.callbacks.onBuy(offer),
      },
    }, anchor)
  }

  private openStackDetail(itemId: string, count: number, anchor: HTMLElement): void {
    const def = ITEMS_BY_ID[itemId]
    if (!def) return
    this.openDetail({
      kind: t().kindTech,
      name: itemName(def),
      tone: RARITY_COLOR[def.rarity] ?? '#9B968C',
      sub: `${rarityLabel(def.rarity)} · ${t().ownedCount(count)}`,
      desc: itemDesc(def),
    }, anchor)
  }

  private openDetail(spec: DetailSpec, anchor: HTMLElement): void {
    const card = this.popover
    card.textContent = ''

    const kind = document.createElement('div')
    kind.className = 'detail-kind'
    kind.textContent = spec.kind
    const name = document.createElement('div')
    name.className = 'detail-name'
    name.textContent = spec.name
    if (spec.tone) name.style.color = spec.tone
    card.append(kind, name)

    if (spec.sub) {
      const sub = document.createElement('div')
      sub.className = 'detail-sub'
      sub.textContent = spec.sub
      card.append(sub)
    }

    if (spec.desc) {
      const desc = document.createElement('p')
      desc.className = 'detail-desc'
      desc.textContent = spec.desc
      card.append(desc)
    }

    if (spec.rows && spec.rows.length > 0) {
      const rows = document.createElement('div')
      rows.className = 'detail-rows'
      for (const row of spec.rows) {
        const line = document.createElement('div')
        line.className = 'detail-row'
        const key = document.createElement('span')
        key.textContent = row.label
        const value = document.createElement('span')
        value.textContent = row.value
        line.append(key, value)
        rows.append(line)
      }
      card.append(rows)
    }

    // 右上角关闭按钮：无背景、独立于操作按钮
    const closeBtn = document.createElement('button')
    closeBtn.type = 'button'
    closeBtn.className = 'detail-close'
    closeBtn.innerHTML = ICON_CLOSE
    closeBtn.title = t().close
    closeBtn.setAttribute('aria-label', t().close)
    closeBtn.addEventListener('click', () => this.closeDetail())
    card.append(closeBtn)

    const actions = document.createElement('div')
    actions.className = 'confirm-actions'
    const makeAction = (
      icon: string,
      label: string,
      className: string,
      onClick: () => void,
      disabled = false,
    ): HTMLButtonElement => {
      const btn = document.createElement('button')
      btn.type = 'button'
      btn.className = className
      btn.innerHTML = icon
      btn.title = label
      btn.setAttribute('aria-label', label)
      btn.disabled = disabled
      btn.addEventListener('click', onClick)
      return btn
    }

    if (spec.tertiary) {
      const tertiary = spec.tertiary
      actions.append(
        makeAction(
          ICON_TO_TOP,
          tertiary.label,
          'shop-btn',
          () => {
            this.closeDetail()
            tertiary.run()
          },
          tertiary.disabled ?? false,
        ),
      )
    }

    if (spec.secondary) {
      const secondary = spec.secondary
      actions.append(
        makeAction(ICON_MERGE, secondary.label, 'shop-btn', () => {
          this.closeDetail()
          secondary.run()
        }),
      )
    }

    if (spec.primary) {
      const primary = spec.primary
      const className = primary.danger ? 'shop-btn shop-btn--danger' : 'shop-btn shop-btn--primary'
      const icon = primary.icon === 'sell' ? ICON_SELL : ICON_BUY
      actions.append(
        makeAction(
          icon,
          primary.label,
          className,
          () => {
            this.closeDetail()
            primary.run()
          },
          primary.disabled ?? false,
        ),
      )
    }

    if (spec.price || actions.childElementCount > 0) {
      const foot = document.createElement('div')
      foot.className = 'detail-foot'
      const price = document.createElement('span')
      price.className = 'detail-price'
      if (spec.priceTone === 'warn') price.classList.add('detail-price--warn')
      price.textContent = spec.price ?? ''
      foot.append(price, actions)
      card.append(foot)
    }

    this.detailOpen = true
    card.style.display = 'block'
    card.style.visibility = 'hidden'
    this.placePopover(anchor)
    card.style.visibility = 'visible'
    document.addEventListener('mousedown', this.onOutside)
    document.addEventListener('scroll', this.onScroll, true)
    closeBtn.focus()
  }

  /** 贴着被点元素弹出：下方放不下就翻到上方，左右夹在视口内 */
  private placePopover(anchor: HTMLElement): void {
    const pop = this.popover
    const a = anchor.getBoundingClientRect()
    const p = pop.getBoundingClientRect()
    const margin = 8

    let top = a.bottom + 8
    if (top + p.height > window.innerHeight - margin) top = a.top - p.height - 8
    if (top < margin) top = margin

    let left = a.left + a.width / 2 - p.width / 2
    left = Math.max(margin, Math.min(window.innerWidth - p.width - margin, left))

    pop.style.left = `${left}px`
    pop.style.top = `${top}px`
  }

  private closeDetail(): void {
    if (!this.detailOpen) return
    this.detailOpen = false
    this.popover.style.display = 'none'
    document.removeEventListener('mousedown', this.onOutside)
    document.removeEventListener('scroll', this.onScroll, true)
  }

  get currentMode(): 'starter' | 'shop' {
    return this.mode
  }

  destroy(): void {
    document.removeEventListener('keydown', this.onKeyDown)
    document.removeEventListener('mousedown', this.onOutside)
    document.removeEventListener('scroll', this.onScroll, true)
    this.popover.remove()
    this.root.remove()
  }
}

function label(text: string): HTMLSpanElement {
  const node = document.createElement('span')
  node.className = 'tag'
  node.textContent = text
  return node
}

function sectionHead(text: string): HTMLDivElement {
  const head = document.createElement('div')
  head.className = 'shop-section-head'
  head.append(label(text))
  return head
}

/** 机型详情里的成长数据 */
function unitRows(def: UnitDef): DetailRow[] {
  const growth = def.growth
  const perTier = (value: number): string =>
    value > 0 ? t().perTier(Math.round(value * 100)) : '—'
  const rows: DetailRow[] = [
    { label: t().statHp, value: perTier(growth.hp) },
    { label: t().statAtk, value: perTier(growth.atk) },
    { label: t().statSpeed, value: perTier(growth.speed) },
    { label: t().statAtkCd, value: `${def.atkCd.toFixed(1)}s` },
  ]

  // 机型对各维度的响应系数：同一件道具装在不同机型上收益不同的来源
  const dims = ['hp', 'atk', 'atkCd', 'speed', 'range', 'prod', 'armor'] as const
  for (const dim of dims) {
    const value = def.profile[dim] ?? 1
    if (Math.abs(value - 1) < 0.005) continue
    rows.push({ label: statLabel(dim), value: `×${value.toFixed(2)}` })
  }

  return rows
}

/** 鼠标拖拽横向滚动（触屏用原生手势，这里只处理鼠标） */
function bindDragScroll(node: HTMLElement): void {
  let dragging = false
  let startX = 0
  let startScroll = 0

  node.addEventListener('pointerdown', (event) => {
    if (event.pointerType !== 'mouse') return
    dragging = true
    startX = event.clientX
    startScroll = node.scrollLeft
  })

  node.addEventListener('pointermove', (event) => {
    if (!dragging) return
    node.scrollLeft = startScroll - (event.clientX - startX)
  })

  const stop = (): void => {
    dragging = false
  }
  node.addEventListener('pointerup', stop)
  node.addEventListener('pointerleave', stop)
  node.addEventListener('pointercancel', stop)
}
