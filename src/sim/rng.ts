/**
 * 确定性随机源。
 * 同一种子必然产生同一序列 —— 星图生成、无头对局回放都依赖这一点。
 */

export function mulberry32(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export class Rng {
  private readonly source: () => number

  constructor(seed: number) {
    this.source = mulberry32(seed)
  }

  /** [0, 1) */
  float(): number {
    return this.source()
  }

  /** [min, max) */
  range(min: number, max: number): number {
    return min + (max - min) * this.source()
  }

  /** [min, max) 的整数 */
  int(min: number, maxExclusive: number): number {
    return min + Math.floor(this.source() * (maxExclusive - min))
  }

  chance(probability: number): boolean {
    return this.source() < probability
  }

  pick<T>(items: readonly T[]): T {
    return items[this.int(0, items.length)] as T
  }

  /** Fisher-Yates，原地打乱并返回同一数组 */
  shuffle<T>(items: T[]): T[] {
    for (let i = items.length - 1; i > 0; i--) {
      const j = this.int(0, i + 1)
      const tmp = items[i] as T
      items[i] = items[j] as T
      items[j] = tmp
    }
    return items
  }
}
