export const GAME_WIDTH = 1280
export const GAME_HEIGHT = 720

/** 高分屏渲染倍率：画布按设备像素绘制，避免被浏览器放大后发虚 */
export function renderScale(): number {
  if (typeof window === 'undefined') return 1
  return Math.min(2, window.devicePixelRatio || 1)
}

/** 世界比视口大，靠相机缩放/平移查看局部 */
export const WORLD_WIDTH = 1600
export const WORLD_HEIGHT = 900

/** 战场外圈：进入即允许交战 */
export const ZONE_RADIUS = 140
/** 星球最小间距，必须 >= 2 * ZONE_RADIUS */
export const MIN_PLANET_DIST = 290

export const MAX_SHIPS = 600
export const TICK = 1 / 60

/** 每星基础驻军上限；资源星在此基础上额外增加 */
export const GARRISON_CAP_BASE = 60
/** 资源星额外屯军上限的生成范围 */
export const RESOURCE_EXTRA_CAP_MIN = 10
export const RESOURCE_EXTRA_CAP_MAX = 20

/** 管线基础发射间隔（秒） */
export const LANE_INTERVAL = 0.35
/** 管线在途容量的每船占位长度（像素） */
export const LANE_SHIP_SPACING = 6
export const LANE_CAPACITY_MIN = 12
export const LANE_CAPACITY_MAX = 160

/** 蓄力档位：秒 → batch */
export const CHARGE_TIERS: ReadonlyArray<{ at: number; batch: number }> = [
  { at: 0.3, batch: 2 },
  { at: 0.6, batch: 3 },
  { at: 1.0, batch: 5 },
]

/** 占领需要的围困时间（秒）：敌方在场且守军清空后持续这么久才易主 */
export const SIEGE_TIME = 12

/** 自动防御出兵速率（艘/秒） */
export const AUTO_DEFENSE_RATE = 7
