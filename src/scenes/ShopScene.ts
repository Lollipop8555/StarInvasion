import Phaser from 'phaser'
import { WORLD_HEIGHT, WORLD_WIDTH, renderScale } from '../constants'
import { t, toggleLang } from '../i18n'
import { addCard, mergeSlots, moveToFront, sellSlot } from '../run/roster'
import type { ShopOffer } from '../run/shop'
import { rerollPrice, rollStock } from '../run/shop'
import { Rng } from '../sim/rng'
import type { UnitTypeId } from '../sim/types'
import { loadRun, newRun, saveRun } from '../store'
import type { RunState } from '../store'
import { GalaxyMap } from '../ui/galaxyMap'
import { ShopPanel, TIER_LABEL } from '../ui/shop'
import { COLORS } from '../view/palette'
import { drawDust, drawStars, makeDust, makeStars } from '../view/starfield'
import type { Star } from '../view/starfield'

const EMPTY_RUN: RunState = {
  seed: 0,
  name: '',
  battleIndex: 0,
  level: 1,
  credits: 0,
  roster: { slots: [] },
  items: [],
  rerolls: 0,
  shopLocks: [null, null, null, null],
  levelStartCredits: 0,
  galaxy: { seed: 0, name: '', width: 0, height: 0, planets: [], sectors: [] },
  battlefield: null,
  result: 'running',
}

export class ShopScene extends Phaser.Scene {
  private panel: ShopPanel | null = null
  private run: RunState | null = null
  private offers: ShopOffer[] = []
  private mode: 'starter' | 'shop' = 'starter'
  private stars: Star[] = []
  private starGfx: Phaser.GameObjects.Graphics | null = null
  private galaxyMap: GalaxyMap | null = null
  private tabsEl: HTMLDivElement | null = null
  private tabShop: HTMLButtonElement | null = null
  private tabGalaxy: HTMLButtonElement | null = null
  private tabHome: HTMLButtonElement | null = null
  private tab: 'shop' | 'galaxy' = 'shop'

  constructor() {
    super('Shop')
  }

  create(): void {
    this.cameras.main.setBackgroundColor(COLORS.bg)
    this.cameras.main.setZoom(renderScale())
    this.cameras.main.centerOn(WORLD_WIDTH / 2, WORLD_HEIGHT / 2)
    this.stars = makeStars(150, WORLD_WIDTH, WORLD_HEIGHT)
    drawDust(
      this.add.graphics().setDepth(-2),
      makeDust(2600, 1600, 1, WORLD_WIDTH / 2 - 1300, WORLD_HEIGHT / 2 - 800),
    )
    this.starGfx = this.add.graphics().setDepth(-1)
    drawStars(this.starGfx, this.stars, 0)

    this.run = loadRun()
    this.mode = this.run ? 'shop' : 'starter'

    const uiRoot = document.getElementById('ui')
    if (!uiRoot) return

    this.panel = new ShopPanel(uiRoot, {
      onBuy: (offer) => this.buy(offer),
      onSell: (index) => this.sell(index),
      onMerge: (index) => this.merge(index),
      onMoveToFront: (index) => this.moveToFront(index),
      onReroll: () => this.reroll(),
      onContinue: () => this.showTab('galaxy'),
      onPickStarter: (typeId) => this.pickStarter(typeId),
      onToggleLock: (index) => this.toggleLock(index),
      onToggleLang: () => this.toggleLanguage(),
      onBack: () => this.scene.start('Start'),
    })
    this.panel.show()

    if (this.run && this.mode === 'shop') this.buildCamp(uiRoot)

    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.panel?.destroy()
      this.galaxyMap?.destroy()
      this.tabsEl?.remove()
      this.panel = null
      this.galaxyMap = null
      this.tabsEl = null
      this.tabShop = null
      this.tabGalaxy = null
      this.tabHome = null
    })

    this.refreshOffers()
    this.render()

    if (this.galaxyMap && this.run && this.run.battleIndex === 0) this.showTab('galaxy')
  }

  private refreshOffers(): void {
    const run = this.run
    if (!run) {
      this.offers = []
      return
    }
    const seed = (run.seed ^ (run.level * 977) ^ (run.rerolls * 131)) >>> 0
    const fresh = rollStock(new Rng(seed), run.level, run.roster)

    // 锁定的商品会一直留在这个位置，跨关也保留
    this.offers = fresh.map((offer, index) => {
      const locked = run.shopLocks[index]
      if (!locked || !locked.locked || locked.sold) return offer
      return locked
    })
  }

  private render(): void {
    const camp = Boolean(this.run && this.mode === 'shop' && this.galaxyMap)
    this.panel?.setContinueLabel(camp ? t().viewGalaxy : null)
    this.panel?.render(this.run ?? EMPTY_RUN, this.offers, this.mode)
    this.tabShop && (this.tabShop.textContent = t().tabLoadout)
    this.tabGalaxy && (this.tabGalaxy.textContent = t().tabGalaxy)
    this.tabHome && (this.tabHome.textContent = t().home)
    if (camp && this.tab === 'galaxy' && this.run) this.galaxyMap?.render(this.run)
  }

  /** 战后营地：整备 / 星图 两个 Tab */
  private buildCamp(parent: HTMLElement): void {
    this.panel?.root.classList.add('camp')

    this.tabsEl = document.createElement('div')
    this.tabsEl.className = 'camp-tabs'
    this.tabShop = document.createElement('button')
    this.tabShop.type = 'button'
    this.tabShop.className = 'camp-tab'
    this.tabShop.textContent = t().tabLoadout
    this.tabShop.addEventListener('click', () => this.showTab('shop'))
    this.tabGalaxy = document.createElement('button')
    this.tabGalaxy.type = 'button'
    this.tabGalaxy.className = 'camp-tab'
    this.tabGalaxy.textContent = t().tabGalaxy
    this.tabGalaxy.addEventListener('click', () => this.showTab('galaxy'))
    this.tabHome = document.createElement('button')
    this.tabHome.type = 'button'
    this.tabHome.className = 'camp-tab camp-tab--home'
    this.tabHome.textContent = t().home
    this.tabHome.addEventListener('click', () => this.scene.start('Start'))
    this.tabsEl.append(this.tabShop, this.tabGalaxy, this.tabHome)
    parent.append(this.tabsEl)

    this.galaxyMap = new GalaxyMap(parent, { onStart: () => this.enterBattle() })
    this.showTab('shop')
  }

  private showTab(tab: 'shop' | 'galaxy'): void {
    if (!this.galaxyMap) return
    this.tab = tab
    this.tabShop?.classList.toggle('camp-tab--active', tab === 'shop')
    this.tabGalaxy?.classList.toggle('camp-tab--active', tab === 'galaxy')
    if (tab === 'shop') {
      this.panel?.show()
      this.galaxyMap.hide()
    } else {
      this.panel?.hide()
      if (this.run) this.galaxyMap.render(this.run)
      this.galaxyMap.show()
    }
  }

  private buy(offer: ShopOffer): void {
    const run = this.run
    if (!run) return
    // 先锁定成交价：升阶同步会改写同一张卡的价格，不能让它影响本次扣款
    const price = offer.price
    if (run.credits < price) {
      this.panel?.toast(t().toastCredits)
      return
    }

    if (offer.kind === 'unit') {
      const result = addCard(run.roster, offer.typeId, offer.tier, price)
      if (!result.ok) {
        const reasons: Record<string, string> = {
          full: t().toastFull,
          maxed: t().toastMaxed,
        }
        this.panel?.toast(reasons[result.reason ?? ''] ?? t().toastFailed)
        return
      }
      // 满槽时靠同名同阶合成腾的位置：提示一下合成结果
      if (result.merged) {
        this.panel?.toast(t().mergeDone(TIER_LABEL[result.tier] ?? 'IV'))
      }
    } else {
      const stack = run.items.find((item) => item.id === offer.itemId)
      if (stack) stack.count += 1
      else run.items.push({ id: offer.itemId, count: 1 })
    }

    const index = this.offers.indexOf(offer)
    offer.sold = true
    offer.locked = false
    if (index >= 0) run.shopLocks[index] = null

    run.credits -= price
    saveRun(run)
    this.render()
  }

  private sell(index: number): void {
    const run = this.run
    if (!run) return
    if (run.roster.slots.length <= 1) {
      this.panel?.toast(t().toastKeepOne)
      return
    }
    const refund = sellSlot(run.roster, index)
    run.credits += refund
    saveRun(run)
    this.render()
  }

  private merge(index: number): void {
    const run = this.run
    if (!run) return
    const tier = mergeSlots(run.roster, index)
    if (tier === null) {
      this.panel?.toast(t().toastTier)
      return
    }
    this.panel?.toast(t().mergeDone(TIER_LABEL[tier] ?? 'IV'))
    saveRun(run)
    this.render()
  }

  private moveToFront(index: number): void {
    const run = this.run
    if (!run) return
    if (!moveToFront(run.roster, index)) return
    saveRun(run)
    this.render()
  }

  private reroll(): void {
    const run = this.run
    if (!run) return
    const price = rerollPrice(run.rerolls)
    if (run.credits < price) {
      this.panel?.toast(t().toastCredits)
      return
    }
    run.credits -= price
    run.rerolls += 1
    saveRun(run)

    // 锁定的商品会被保留
    const previous = this.offers
    this.refreshOffers()
    this.offers = this.offers.map((offer, i) =>
      previous[i]?.locked ? previous[i]! : offer,
    )
    this.render()
  }

  private toggleLock(index: number): void {
    const run = this.run
    const offer = this.offers[index]
    if (!run || !offer || offer.sold) return

    offer.locked = !offer.locked
    run.shopLocks[index] = offer.locked ? offer : null
    saveRun(run)
    this.render()
  }

  private pickStarter(typeId: UnitTypeId): void {
    const seed = (Date.now() & 0xffffffff) >>> 0
    const run = newRun(seed, typeId)
    saveRun(run)
    this.scene.restart()
  }

  private enterBattle(): void {
    if (!this.run) return
    this.scene.start('Battle')
  }

  override update(time: number): void {
    if (this.starGfx) drawStars(this.starGfx, this.stars, time / 1000)
  }

  private toggleLanguage(): void {
    toggleLang()
    this.render()
  }
}
