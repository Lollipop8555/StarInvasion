import { describe, expect, it } from 'vitest'
import {
  addCard,
  canSell,
  cardPrice,
  createRoster,
  MAX_SLOTS,
  mergeSlots,
  mergeTierOf,
  moveToFront,
  ownedTypes,
  sellSlot,
} from '../src/run/roster'

function fillRoster(): ReturnType<typeof createRoster> {
  const roster = createRoster()
  const types = ['scout', 'guard', 'striker', 'drone', 'colony', 'jammer'] as const
  for (const type of types) addCard(roster, type, 1, 40)
  return roster
}

describe('机型卡与合并', () => {
  it('空槽时买入直接放入，同名同阶可以并存', () => {
    const roster = createRoster()
    const first = addCard(roster, 'striker', 1, 40)
    const second = addCard(roster, 'striker', 1, 40)

    expect(first.ok).toBe(true)
    expect(second.ok).toBe(true)
    expect(second.merged).toBe(false)
    expect(roster.slots).toHaveLength(2)
    expect(roster.slots.map((slot) => slot.tier)).toEqual([1, 1])
  })

  it('不同阶的同名机型可以共存', () => {
    const roster = createRoster()
    addCard(roster, 'striker', 1, 40)
    addCard(roster, 'striker', 2, 90)

    expect(roster.slots).toHaveLength(2)
    expect(roster.slots.map((slot) => slot.tier)).toEqual([1, 2])
  })

  it('买低阶卡也合法，不会因为已有高阶而被拒收', () => {
    const roster = createRoster()
    addCard(roster, 'striker', 3, 200)
    const low = addCard(roster, 'striker', 1, 40)

    expect(low.ok).toBe(true)
    expect(roster.slots.map((slot) => slot.tier)).toEqual([3, 1])
  })

  it('槽位满时，同名同阶的卡会合成升阶并腾出位置', () => {
    const roster = fillRoster()
    expect(roster.slots).toHaveLength(MAX_SLOTS)

    const result = addCard(roster, 'striker', 1, 40)

    expect(result.ok).toBe(true)
    expect(result.merged).toBe(true)
    expect(result.tier).toBe(2)
    expect(roster.slots).toHaveLength(MAX_SLOTS)
    expect(roster.slots.filter((slot) => slot.typeId === 'striker').map((slot) => slot.tier)).toEqual([2])
  })

  it('槽位满且找不到同名同阶时拒收', () => {
    const roster = fillRoster()
    const result = addCard(roster, 'striker', 2, 90)

    expect(result.ok).toBe(false)
    expect(result.reason).toBe('full')
  })

  it('槽位满时最高阶卡无法再合成', () => {
    const roster = fillRoster()
    const result = addCard(roster, 'striker', 4, 430)

    expect(result.ok).toBe(false)
    expect(result.reason).toBe('maxed')
  })

  it('手动合并两个同名同阶实例，升一阶', () => {
    const roster = createRoster()
    addCard(roster, 'striker', 1, 40)
    addCard(roster, 'striker', 1, 40)

    expect(mergeTierOf(roster, 0)).toBe(2)
    const tier = mergeSlots(roster, 0)

    expect(tier).toBe(2)
    expect(roster.slots).toHaveLength(1)
    expect(roster.slots[0]?.tier).toBe(2)
  })

  it('排到最前后，该卡成为编队第一张', () => {
    const roster = createRoster()
    addCard(roster, 'striker', 1, 40)
    addCard(roster, 'lancer', 2, 90)

    expect(moveToFront(roster, 1)).toBe(true)
    expect(roster.slots[0]?.typeId).toBe('lancer')
    expect(roster.slots[0]?.tier).toBe(2)
    expect(moveToFront(roster, 0)).toBe(false)
  })

  it('不同阶的同名实例不能手动合并', () => {
    const roster = createRoster()
    addCard(roster, 'striker', 1, 40)
    addCard(roster, 'striker', 2, 90)
    expect(mergeTierOf(roster, 0)).toBeNull()
    expect(mergeSlots(roster, 0)).toBeNull()
  })

  it('按机型汇总时取最高阶', () => {
    const roster = createRoster()
    addCard(roster, 'striker', 1, 40)
    addCard(roster, 'striker', 3, 200)

    expect(ownedTypes(roster)).toEqual([{ typeId: 'striker', tier: 3 }])
  })
})

describe('出售', () => {
  it('返还该实例累计投入的 50%', () => {
    const roster = createRoster()
    addCard(roster, 'striker', 1, 100)
    addCard(roster, 'guard', 1, 60)

    const refund = sellSlot(roster, 0)
    expect(refund).toBe(50)
    expect(roster.slots).toHaveLength(1)
  })

  it('最后一张不能卖', () => {
    const roster = createRoster('striker')
    expect(canSell(roster)).toBe(false)
    expect(sellSlot(roster, 0)).toBe(0)
    expect(roster.slots).toHaveLength(1)
  })

  it('价格随阶数与关卡上涨', () => {
    expect(cardPrice(1, 1)).toBe(40)
    expect(cardPrice(4, 1)).toBe(430)
    expect(cardPrice(1, 5)).toBeGreaterThan(cardPrice(1, 1))
  })
})
