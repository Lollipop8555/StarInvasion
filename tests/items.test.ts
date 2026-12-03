import { describe, expect, it } from 'vitest'
import { ITEMS, ITEMS_BY_ID } from '../src/data/items'
import { UNIT_ORDER } from '../src/data/units'
import { accumulate, resolveStats } from '../src/sim/resolve'
import { Rng } from '../src/sim/rng'
import { rollStock } from '../src/run/shop'
import { createRoster } from '../src/run/roster'

describe('道具池', () => {
  it('规模足够支撑流派：每机型 5 件专属 + 等量通用', () => {
    expect(ITEMS.length).toBeGreaterThanOrEqual(120)
    const special = ITEMS.filter((item) => item.id.startsWith('spec-'))
    expect(special.length).toBe(UNIT_ORDER.length * 5)
    expect(ITEMS.length - special.length).toBeGreaterThanOrEqual(special.length)
  })

  it('每个机型恰好 5 件专属道具', () => {
    for (const id of UNIT_ORDER) {
      const items = ITEMS.filter((item) => item.id.startsWith(`spec-${id}-`))
      expect(items.length, `${id} 专属道具数量`).toBe(5)
    }
  })

  it('id 唯一，且每件都有实际效果', () => {
    const ids = new Set<string>()
    for (const item of ITEMS) {
      expect(ids.has(item.id), `重复 id: ${item.id}`).toBe(false)
      ids.add(item.id)
      // 纯 keyword / 纯上限道具允许没有数值效果
      if (!item.keyword && !item.garrisonCap) {
        expect(item.effects.length, `${item.id} 没有效果`).toBeGreaterThan(0)
      }
    }
  })

  it('新属性（穿甲/溅射/减速/瘫痪/占领）能真正解析出数值', () => {
    const pierce = resolveStats('striker', 3, accumulate([{ id: 'spec-striker-2', count: 2 }]))
    const bare = resolveStats('striker', 3, accumulate([]))
    expect(pierce.pierce).toBeGreaterThan(bare.pierce)

    const splash = resolveStats('bastion', 3, accumulate([{ id: 'spec-bastion-2', count: 2 }]))
    expect(splash.splash).toBeGreaterThan(0)

    const slow = resolveStats('scout', 3, accumulate([{ id: 'spec-scout-2', count: 2 }]))
    expect(slow.slow).toBeGreaterThan(0)

    const disable = resolveStats('jammer', 3, accumulate([{ id: 'spec-jammer-2', count: 2 }]))
    expect(disable.disable).toBeGreaterThan(0)

    const capture = resolveStats('colony', 3, accumulate([{ id: 'spec-colony-2', count: 2 }]))
    expect(capture.capture).toBeGreaterThan(0)
  })
})

describe('商店按编队过滤专属道具', () => {
  it('编队里没有的机型，它的专属道具不会出现在货架', () => {
    const roster = createRoster('lancer')
    const rng = new Rng(7)
    let sawForeign = false
    for (let i = 0; i < 200; i++) {
      for (const offer of rollStock(rng, 5, roster)) {
        if (offer.kind !== 'item') continue
        const match = /^spec-([a-z]+)-\d+$/.exec(offer.itemId)
        if (match && match[1] !== 'lancer') sawForeign = true
      }
    }
    expect(sawForeign).toBe(false)
  })

  it('通用道具始终可出现', () => {
    const roster = createRoster('lancer')
    const rng = new Rng(11)
    const seen = new Set<string>()
    for (let i = 0; i < 200; i++) {
      for (const offer of rollStock(rng, 5, roster)) {
        if (offer.kind === 'item' && ITEMS_BY_ID[offer.itemId]?.id.startsWith('spec-') === false) {
          seen.add(offer.itemId)
        }
      }
    }
    expect(seen.size).toBeGreaterThan(0)
  })
})
