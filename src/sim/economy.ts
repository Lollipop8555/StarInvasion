/** 关卡结算积分 */
export function creditsFor(planetsCaptured: number, seconds: number, goldStars: number): number {
  const base = 50
  const capture = 8 * planetsCaptured
  const speed = Math.max(0, 120 - seconds) * 0.5
  const gold = 30 * goldStars
  return Math.round(base + capture + speed + gold)
}
