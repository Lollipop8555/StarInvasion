import { describe, expect, it } from 'vitest'
import { Rng } from '../src/sim/rng'
import { createRoster } from '../src/run/roster'
import { rollStock } from '../src/run/shop'

function shop(seed: number, level: number) {
  return rollStock(new Rng(seed), level, createRoster('guard'))
}

describe('商店货架构成', () => {
  it('固定 2 张机型卡 + 2 件道具，不再出现整页武器', () => {
    for (let level = 1; level <= 8; level++) {
      for (let seed = 0; seed < 40; seed++) {
        const offers = shop(seed * 131 + level, level)
        expect(offers).toHaveLength(4)
        expect(offers.filter((offer) => offer.kind === 'unit')).toHaveLength(2)
        expect(offers.filter((offer) => offer.kind === 'item')).toHaveLength(2)
        expect(offers[0]?.kind).toBe('unit')
        expect(offers[1]?.kind).toBe('item')
        expect(offers[2]?.kind).toBe('unit')
        expect(offers[3]?.kind).toBe('item')
      }
    }
  })

  it('两件道具不重复', () => {
    for (let seed = 0; seed < 50; seed++) {
      const offers = shop(seed * 977 + 3, 4)
      const items = offers.filter((offer) => offer.kind === 'item')
      expect(items[0]?.kind === 'item' && items[1]?.kind === 'item').toBe(true)
      if (items[0]?.kind === 'item' && items[1]?.kind === 'item') {
        expect(items[0].itemId).not.toBe(items[1].itemId)
      }
    }
  })

  it('前期便宜、后期贵：等级 1 只出普通，等级 8 稀有/史诗占多数', () => {
    const early = Array.from({ length: 80 }, (_, seed) => shop(seed * 313 + 1, 1))
      .flatMap((offers) => offers.filter((offer) => offer.kind === 'item'))
    expect(early.every((offer) => offer.kind === 'item' && offer.rarity === 'common')).toBe(true)

    const late = Array.from({ length: 80 }, (_, seed) => shop(seed * 313 + 7, 8))
      .flatMap((offers) => offers.filter((offer) => offer.kind === 'item'))
    const expensive = late.filter((offer) => offer.kind === 'item' && offer.rarity !== 'common').length
    expect(expensive / late.length).toBeGreaterThan(0.5)
  })

  it('道具排序：前期便宜在前，后期贵在前', () => {
    for (let seed = 0; seed < 30; seed++) {
      const early = shop(seed * 173 + 2, 2).filter((offer) => offer.kind === 'item')
      if (early.length === 2) {
        expect(early[0]!.price).toBeLessThanOrEqual(early[1]!.price)
      }
      const late = shop(seed * 173 + 8, 7).filter((offer) => offer.kind === 'item')
      if (late.length === 2) {
        expect(late[0]!.price).toBeGreaterThanOrEqual(late[1]!.price)
      }
    }
  })
})
