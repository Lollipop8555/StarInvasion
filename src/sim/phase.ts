import type { PhaseGraph, PhaseLink, Planet } from './types'

export interface PhaseGraphOptions {
  /** 每个星球额外连接的近邻数（不含 MST 边） */
  extraNeighbors?: number
  /** 额外近邻边的最长距离；MST 边不受限制 */
  maxExtraLen?: number
}

type Point = Pick<Planet, 'id' | 'x' | 'y'>

/**
 * 生成相位线图。
 *
 * 1. Prim 最小生成树保证全图连通，不会出现孤岛/死局；
 * 2. 再给每颗星补 k 条近邻边，形成环路与隘口；
 * 3. 边按星球 id 去重，adjacency 按数组下标存储。
 *
 * 复杂度 O(n²)，当前战场最多几十颗星，够用。
 */
export function buildPhaseGraph(points: readonly Point[], options: PhaseGraphOptions = {}): PhaseGraph {
  const count = points.length
  const adjacency: number[][] = Array.from({ length: count }, () => [])
  const links: PhaseLink[] = []
  if (count <= 1) return { links, adjacency }

  const seen = new Set<string>()
  const addLink = (i: number, j: number): void => {
    if (i === j) return
    const a = points[i] as Point
    const b = points[j] as Point
    const key = a.id < b.id ? `${a.id}-${b.id}` : `${b.id}-${a.id}`
    if (seen.has(key)) return
    seen.add(key)
    const len = Math.hypot(a.x - b.x, a.y - b.y)
    links.push({ a: a.id, b: b.id, len })
    const listA = adjacency[i] as number[]
    const listB = adjacency[j] as number[]
    listA.push(j)
    listB.push(i)
  }

  // Prim MST
  const inTree = new Array<boolean>(count).fill(false)
  const best = new Array<number>(count).fill(Number.POSITIVE_INFINITY)
  const parent = new Array<number>(count).fill(-1)
  best[0] = 0

  for (let iteration = 0; iteration < count; iteration++) {
    let current = -1
    let currentDist = Number.POSITIVE_INFINITY
    for (let i = 0; i < count; i++) {
      if (!inTree[i] && (best[i] as number) < currentDist) {
        current = i
        currentDist = best[i] as number
      }
    }
    if (current < 0) break
    inTree[current] = true
    const parentIndex = parent[current] as number
    if (parentIndex >= 0) addLink(parentIndex, current)

    const source = points[current] as Point
    for (let next = 0; next < count; next++) {
      if (inTree[next]) continue
      const target = points[next] as Point
      const dist = Math.hypot(source.x - target.x, source.y - target.y)
      if (dist < (best[next] as number)) {
        best[next] = dist
        parent[next] = current
      }
    }
  }

  // 额外近邻：制造环路与可绕行路线
  const extraNeighbors = Math.max(0, options.extraNeighbors ?? 2)
  const maxExtraLen = options.maxExtraLen ?? Number.POSITIVE_INFINITY
  for (let i = 0; i < count; i++) {
    const source = points[i] as Point
    const nearest: Array<{ index: number; dist: number }> = []
    for (let j = 0; j < count; j++) {
      if (i === j) continue
      const target = points[j] as Point
      const dist = Math.hypot(source.x - target.x, source.y - target.y)
      if (dist <= maxExtraLen) nearest.push({ index: j, dist })
    }
    nearest.sort((a, b) => a.dist - b.dist || a.index - b.index)
    for (const entry of nearest.slice(0, extraNeighbors)) addLink(i, entry.index)
  }

  return { links, adjacency }
}
