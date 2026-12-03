/** 关卡结算积分（经典模式：单局逐关推进） */
export function creditsFor(planetsCaptured: number, seconds: number, goldStars: number): number {
  const base = 50
  const capture = 8 * planetsCaptured
  const speed = Math.max(0, 120 - seconds) * 0.5
  const gold = 30 * goldStars
  return Math.round(base + capture + speed + gold)
}

/**
 * 战役保底收益：红蓝双方每场都至少拿到这笔钱，避免一方被彻底锁死。
 * battleIndex 是本场在战役里的 0 基下标（第 1 场 = 0）。
 */
export function battleFloor(battleIndex: number): number {
  return 35 + 5 * Math.max(0, battleIndex)
}

/**
 * 玩家单场收益：保底 + 胜利表现分；失败只拿保底。
 * 表现分沿用原来的占领/速度/金矿口径，不再额外叠加基础 50。
 */
export function battleCredits(
  won: boolean,
  planetsCaptured: number,
  seconds: number,
  goldStars: number,
  battleIndex: number,
): number {
  const floor = battleFloor(battleIndex)
  if (!won) return floor
  const capture = 8 * planetsCaptured
  const speed = Math.max(0, 120 - seconds) * 0.5
  const gold = 30 * goldStars
  return Math.round(floor + capture + speed + gold)
}

/**
 * 红方帝国每场战斗后的军工预算：共享保底 + 按实际控制的星球收税。
 * 被夺走星球后税收会下降，但保底不会归零；不会凭空获得兵力或道具。
 */
export function enemyIncome(planetsOwned: number, completedBattles: number): number {
  return Math.round(battleFloor(completedBattles - 1) + 1.2 * planetsOwned)
}
