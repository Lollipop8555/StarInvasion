import { describe, expect, it } from 'vitest'
import { buildPhaseGraph } from '../src/sim/phase'

function isConnected(adjacency: readonly number[][]): boolean {
  if (adjacency.length === 0) return true
  const seen = new Set<number>([0])
  const queue = [0]
  while (queue.length > 0) {
    const current = queue.pop() as number
    for (const next of adjacency[current] ?? []) {
      if (seen.has(next)) continue
      seen.add(next)
      queue.push(next)
    }
  }
  return seen.size === adjacency.length
}

describe('相位线图', () => {
  it('任意随机点集都能生成连通图，且边不重复', () => {
    for (let seed = 0; seed < 24; seed++) {
      const count = 6 + (seed % 5)
      const points = Array.from({ length: count }, (_, index) => ({
        id: index,
        x: Math.sin(seed * 13 + index * 7.3) * 700 + 800,
        y: Math.cos(seed * 17 + index * 3.1) * 400 + 450,
      }))
      const graph = buildPhaseGraph(points)
      expect(graph.links.length).toBeGreaterThanOrEqual(count - 1)
      expect(isConnected(graph.adjacency)).toBe(true)

      const keys = new Set(
        graph.links.map((link) => `${Math.min(link.a, link.b)}-${Math.max(link.a, link.b)}`),
      )
      expect(keys.size).toBe(graph.links.length)

      for (let i = 0; i < graph.adjacency.length; i++) {
        for (const j of graph.adjacency[i] ?? []) {
          expect(graph.adjacency[j]).toContain(i)
        }
      }
    }
  })

  it('空集与单星不崩', () => {
    expect(buildPhaseGraph([])).toEqual({ links: [], adjacency: [] })
    const one = buildPhaseGraph([{ id: 0, x: 0, y: 0 }])
    expect(one.links).toHaveLength(0)
    expect(one.adjacency).toHaveLength(1)
  })

  it('额外近邻会制造环路与隘口', () => {
    const points = Array.from({ length: 9 }, (_, index) => ({
      id: index,
      x: (index % 3) * 300,
      y: Math.floor(index / 3) * 300,
    }))
    const treeOnly = buildPhaseGraph(points, { extraNeighbors: 0 })
    const looped = buildPhaseGraph(points, { extraNeighbors: 2 })
    expect(treeOnly.links.length).toBe(points.length - 1)
    expect(looped.links.length).toBeGreaterThan(treeOnly.links.length)
  })
})
