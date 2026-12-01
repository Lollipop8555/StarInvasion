import Phaser from 'phaser'
import { WORLD_HEIGHT, WORLD_WIDTH } from '../constants'
import { t, toggleLang } from '../i18n'
import { addCard, mergeSlots, sellSlot } from '../run/roster'
import type { ShopOffer } from '../run/shop'
import { rerollPrice, rollStock } from '../run/shop'
import { Rng } from '../sim/rng'
import type { UnitTypeId } from '../sim/types'
import { loadRun, newRun, saveRun } from '../store'
import type { RunState } from '../store'
import { ShopPanel, TIER_LABEL } from '../ui/shop'
import { COLORS } from '../view/palette'
import { drawStars, makeStars } from '../view/starfield'
import type { Star } from '../view/starfield'

const EMPTY_RUN: RunState = {
  seed: 0,
  level: 1,
  credits: 0,
  roster: { slots: [] },
  items: [],
  rerolls: 0,
  shopLocks: [null, null, null, null],
  levelStartCredits: 0,
}

export class ShopScene extends Phaser.Scene {
  private panel: ShopPanel | null = null
  private run: RunState | null = null
  private offers: ShopOffer[] = []
  private mode: 'starter' | 'shop' = 'starter'
  private stars: Star[] = []
  private starGfx: Phaser.GameObjects.Graphics | null = null

  constructor() {
    super('Shop')
  }

  create(): void {
    this.cameras.main.setBackgroundColor(COLORS.bg)
    this.stars = makeStars(150, WORLD_WIDTH, WORLD_HEIGHT)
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
      onReroll: () => this.reroll(),
      onContinue: () => this.enterBattle(),
      onPickStarter: (typeId) => this.pickStarter(typeId),
      onToggleLock: (index) => this.toggleLock(index),
      onToggleLang: () => this.toggleLanguage(),
    })
    this.panel.show()

    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.panel?.destroy()
      this.panel = null
    })

    this.refreshOffers()
    this.render()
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
    this.panel?.render(this.run ?? EMPTY_RUN, this.offers, this.mode)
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
    this.run = run
    this.mode = 'shop'
    this.enterBattle()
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
