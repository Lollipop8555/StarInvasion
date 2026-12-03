/** 领域类型：sim 层唯一的数据定义，不依赖 Phaser。 */

import type { PlanetKind } from '../data/planetKinds'
import type { ResourceId } from '../data/resources'

export type Owner = 0 | 1 | 2

export const OWNER = {
  player: 0,
  enemy: 1,
  neutral: 2,
} as const

export type UnitTypeId =
  | 'scout' | 'guard' | 'striker' | 'drone' | 'colony' | 'jammer'
  | 'lancer' | 'bastion' | 'wraith' | 'salvager' | 'warden' | 'arc'

export type BehaviorId = 'assault' | 'screen' | 'flank' | 'swarm' | 'support' | 'disrupt'

export type ShipState = 'travel' | 'queued' | 'fight' | 'return'

/** 驻军栈：同机型同阶的一批单位，topHp 是栈顶那只的剩余血量（定点）。 */
export interface UnitStack {
  typeId: UnitTypeId
  tier: number
  count: number
  topHp: number
}

export interface Planet {
  id: number
  x: number
  y: number
  /** 视觉半径 */
  r: number
  owner: Owner
  /** 是否为该阵营的母星（开局固定驻军、出生点） */
  home: boolean
  /** 星球本身类型（岩石/气态/冰霜/荒芜/熔岩），只影响外观装饰 */
  kind: PlanetKind
  /** 资源星类型；null 为普通星。增益只对当前拥有者生效 */
  resource: ResourceId | null
  gold: boolean
  stacks: UnitStack[]
  activeType: UnitTypeId
  /** 当前星球的默认生产阶数；缺省时回退到编队里该机型的最高阶 */
  activeTier?: number
  /** 玩家是否手动指定过这颗星的生产；false/undefined 时跟随编队第一张卡 */
  manual?: boolean
  prodAcc: number
  baseProd: number
  /** 当前驻军上限（基础 60 + 资源星额外） */
  garrisonCap: number
  /** 资源星额外屯军上限；普通星为 0 */
  extraCap: number
  frozenUntil: number
  swarmReturnBuffer: number
  /** 最后一个对它造成伤害的阵营，用于驻军清零时判定归属 */
  lastAttacker: Owner
  /** 正在围困本星的阵营；null 表示场上没有敌对舰船 */
  siegeBy: Owner | null
  /** 围困计时：敌方在场且守军/守舰都不在场时累加，敌方撤离即清零 */
  siegeTimer: number
  /** 殖民船是否参与过对本星的进攻（占领时额外 +5） */
  colonyMark: Owner | null
}

export interface Zone {
  planetId: number
  x: number
  y: number
  r: number
  /** 各阵营在场飞船数，下标 = Owner */
  occupancy: number[]
  /** 排队等待入场的 ship id */
  incoming: number[]
  /** 待分裂的蜂群母体（串行处理） */
  splitQueue: number[]
  /** 场内 ship id */
  ships: number[]
  clearSince: number
  lastEnemyAt: number
  /** 自动防御出兵累积器 */
  defenseAcc: number
  /** 是否有敌对阵营的管线指向本星（有则守军必须留在场上） */
  threatened: boolean
  /** 蜂群分裂节拍器 */
  splitTimer: number
  /** 各阵营飞船重心，按 Owner 下标 */
  centroids: Array<{ x: number; y: number; count: number }>
}

/** 相位线：星图生成时确定的合法航道 */
export interface PhaseLink {
  a: number
  b: number
  len: number
}

/** 相位线图：移动与攻击只能沿这些边发生 */
export interface PhaseGraph {
  links: PhaseLink[]
  /** 邻接表；adjacency[i] = 与星球 i 相连的星球 id */
  adjacency: number[][]
}

export interface Ship {
  id: number
  alive: boolean
  owner: Owner
  typeId: UnitTypeId
  tier: number
  /** 蜂群分裂代数，0 表示普通单位 */
  gen: number
  x: number
  y: number
  vx: number
  vy: number
  hp: number
  maxHp: number
  atk: number
  atkCd: number
  atkTimer: number
  armor: number
  shield: number
  crit: number
  hitR: number
  speed: number
  /** 当前朝向（弧度） */
  heading: number
  /** 转向速率（弧度/秒） */
  turnRate: number
  /** 加速度（px/s²） */
  accel: number
  /** 射界半角（弧度） */
  firingArc: number
  attackRange: number
  acquireRadius: number
  /** 穿甲：无视目标护甲的比例 0~1 */
  pierce: number
  /** 溅射：命中时对周围敌舰造成的伤害比例 0~1 */
  splash: number
  /** 减速：命中后让目标移速下降的比例 0~1 */
  slow: number
  /** 瘫痪：命中后冻结敌方产能的秒数 */
  disable: number
  /** 占领：接管星球时额外驻军 */
  capture: number
  /** 减速效果到期时间（秒）；time 小于它就按 slowFactor 降速 */
  slowUntil: number
  /** 减速系数（0~1），与 slow 配合使用 */
  slowFactor: number
  zoneId: number
  laneId: number
  state: ShipState
  targetPlanet: number
  originPlanet: number
  /** 是否已离开出生星球的战场（避免刚出港就被自己的战场收编） */
  departed: boolean
  behaviorId: BehaviorId
  /** 当前航点（行为原型每 0.2s 重算） */
  waypointX: number
  waypointY: number
  /** 当前锁定的敌舰 id（-1 = 无）；由全局索敌每步刷新 */
  targetShip: number
  /** 剩余分裂代数 */
  splitLeft: number
  /**
   * 分裂准备进度（0 ~ SPLIT_CHARGE）
   *
   * 母体（还能继续分裂的蜂群单位）必须先攒够这段时间才能裂变。
   * 准备期间它移动迟缓、命中体积变大——就是一坨会走路的活靶子。
   * 射程够远的机型可以在这段窗口里把它点掉：母体一死，整串分裂链（2^代数）
   * 都断掉，这就是"狙击压制机海"的入口。
   */
  splitCharge: number
  /** 是否已进入分裂准备状态（没遇到敌人时进度保持 0） */
  splitArmed: boolean
}


export type GameEvent =
  | { kind: 'capture'; planetId: number; owner: Owner }
  | { kind: 'hit'; x: number; y: number; owner: Owner }
  | { kind: 'kill'; x: number; y: number; owner: Owner }
  | { kind: 'laneCreated'; laneId: number }
  | { kind: 'laneRemoved'; laneId: number }
  | { kind: 'won' }
  | { kind: 'lost' }

/**
 * 单方战斗遥测：只记录“战场上看得见的东西”，
 * 不读取玩家的商店/道具列表，供红方做跨场评估。
 */
export interface OwnerBattleTelemetry {
  /** 各机型实际出场的舰数（子体按 drone 计） */
  spawns: Partial<Record<UnitTypeId, number>>
  /** 各机型实际打出的伤害 */
  damage: Partial<Record<UnitTypeId, number>>
  /** 被护盾挡掉的命中次数 */
  shieldAbsorbed: number
  /** 出场时护甲 ≥ 2 的舰数 */
  armoredSpawns: number
  /** 出场时射程 ≥ 40 的舰数 */
  longRangeSpawns: number
  /** 冻结敌方产能的次数 */
  disables: number
  /** 同屏存活峰值 */
  peakActive: number
}

export interface BattleTelemetry {
  player: OwnerBattleTelemetry
  enemy: OwnerBattleTelemetry
}
