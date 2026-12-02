import { describe, expect, it } from 'vitest'
import { pickDragTarget, pickPlanetAt } from '../src/view/framing'

const HIT_SCALE = 1.4

/** A、B、C 依次排在一条水平线上 */
const A = { id: 0, x: 0, y: 0, r: 30 }
const B = { id: 1, x: 150, y: 0, r: 30 }
const C = { id: 2, x: 300, y: 0, r: 30 }
const PLANETS = [A, B, C]

describe('拖拽终点判定', () => {
  it('指针落在 C 上：终点是 C，不是中间的 B', () => {
    const target = pickDragTarget(A, PLANETS, 300, 0, HIT_SCALE)
    expect(target?.id).toBe(C.id)
  })

  it('拖拽路径穿过 B 但指针停在 C：只建 A→C', () => {
    // 路径 y=0 会经过 B，但终点由指针决定
    const target = pickDragTarget(A, PLANETS, 310, 0, HIT_SCALE)
    expect(target?.id).toBe(C.id)
  })

  it('指针落在 B 上：终点就是 B', () => {
    const target = pickDragTarget(A, PLANETS, 150, 0, HIT_SCALE)
    expect(target?.id).toBe(B.id)
  })

  it('指针在空白处：取线段最后穿过的星球，不会回溯到途经的 B', () => {
    const target = pickDragTarget(A, PLANETS, 420, 0, HIT_SCALE)
    expect(target?.id).toBe(C.id)
  })

  it('指针在起点自己身上：不返回任何终点', () => {
    const target = pickDragTarget(A, PLANETS, 0, 0, HIT_SCALE)
    expect(target).toBeNull()
  })
})

describe('点击命中：取最近的星球', () => {
  it('A 与 B 判定圈重叠时，按在 A 上要选中 A', () => {
    // B 在数组里排在 A 前面，旧逻辑会先命中 B
    const nearB = { id: 1, x: 60, y: 0, r: 30 }
    const nearA = { id: 0, x: 0, y: 0, r: 30 }
    const planets = [nearB, nearA]
    expect(pickPlanetAt(planets, 5, 0, 1.4)?.id).toBe(0)
    expect(pickPlanetAt(planets, 55, 0, 1.4)?.id).toBe(1)
  })

  it('完全没有命中时返回 null', () => {
    expect(pickPlanetAt(PLANETS, 0, 200, HIT_SCALE)).toBeNull()
  })
})
