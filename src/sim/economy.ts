/** 关卡结算积分 */
export function creditsFor(planetsCaptured: number, seconds: number, goldStars: number): number {
  const base = 50
  const capture = 8 * planetsCaptured
  const speed = Math.max(0, 120 - seconds) * 0.5
  const gold = 30 * goldStars
  return Math.round(base + capture + speed + gold)
}

/**
 * 红方帝国每场战斗后的军工预算：按它实际控制的星球收税，并随战役推进略涨。
 * 被夺走星球后预算会下降；不会凭空获得兵力或道具。
 * 因为红方无论胜负都有收入，额度刻意控制在玩家单场平均收益的一半左右。
 */
export function enemyIncome(planetsOwned: number, completedBattles: number): number {
  return Math.round(30 + 1.2 * planetsOwned + 4 * completedBattles)
}
