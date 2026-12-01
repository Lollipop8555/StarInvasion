/** 领域类型：sim 层唯一的数据定义，不依赖 Phaser。 */

import type { PlanetKind } from '../data/planetKinds'
import type { ResourceId } from '../data/resources'

export type Owner = 0 | 1 | 2

export const OWNER = {
  player: 0,
  enemy: 1,
  neutral: 2,
} as const

export type UnitTypeId = 'scout' | 'guard' | 'striker' | 'drone' | 'colony' | 'jammer'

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
  prodAcc: number
  baseProd: number
  frozenUntil: number
  swarmReturnBuffer: number
  /** 最后一个对它造成伤害的阵营，用于驻军清零时判定归属 */
  lastAttacker: Owner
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
  attackRange: number
  acquireRadius: number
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
}


export type GameEvent =
  | { kind: 'capture'; planetId: number; owner: Owner }
  | { kind: 'hit'; x: number; y: number; owner: Owner }
  | { kind: 'kill'; x: number; y: number; owner: Owner }
  | { kind: 'laneCreated'; laneId: number }
  | { kind: 'laneRemoved'; laneId: number }
  | { kind: 'won' }
  | { kind: 'lost' }
