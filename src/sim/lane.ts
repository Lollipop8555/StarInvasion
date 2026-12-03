import {
  LANE_CAPACITY_MAX,
  LANE_CAPACITY_MIN,
  LANE_INTERVAL,
  LANE_SHIP_SPACING,
} from '../constants'
import type { Owner } from './types'

/**
 * 管线 = 连接两颗星球的**双向走廊**。
 * 两端都能往里输送，舰船被限制在走廊宽度内，走廊本身就是战场。
 */
export interface Lane {
  id: number
  /** 端点 A */
  a: number
  /** 端点 B */
  b: number
  /** A → B 的输送方；null 表示该方向空闲 */
  ownerAB: Owner | null
  /** B → A 的输送方 */
  ownerBA: Owner | null
  batchAB: number
  batchBA: number
  cooldownAB: number
  cooldownBA: number
  /** 该方向是自动反击开出来的（目标一安全就撤销） */
  autoAB: boolean
  autoBA: boolean
  /** 走廊长度 */
  len: number
  /** 走廊宽度：舰船被强制限制在这个宽度内 */
  width: number
  /** 双向合计在途上限 */
  capacity: number
  inFlight: number
  alive: boolean
}

export function laneCapacity(pathLen: number): number {
  return Math.max(
    LANE_CAPACITY_MIN,
    Math.min(LANE_CAPACITY_MAX, Math.floor(pathLen / LANE_SHIP_SPACING)),
  )
}

/** 走廊宽度：齐射档位越宽，走廊越宽 */
export function laneWidth(batchAB: number, batchBA: number): number {
  const batch = Math.max(batchAB, batchBA, 1)
  return 44 + batch * 8
}

/** 在途拦截带宽：航道局部边长的 20%，夹在 45~120px */
export function interceptionBand(laneLength: number): number {
  return Math.max(45, Math.min(120, laneLength * 0.2))
}

export function createLane(
  id: number,
  a: number,
  b: number,
  len: number,
  owner: Owner | null,
  batch: number,
  towardB: boolean,
): Lane {
  return {
    id,
    a,
    b,
    ownerAB: towardB ? owner : null,
    ownerBA: towardB ? null : owner,
    batchAB: towardB ? batch : 1,
    batchBA: towardB ? 1 : batch,
    cooldownAB: 0,
    cooldownBA: 0,
    autoAB: false,
    autoBA: false,
    len,
    width: laneWidth(towardB ? batch : 1, towardB ? 1 : batch),
    capacity: laneCapacity(len),
    inFlight: 0,
    alive: true,
  }
}

export const LANE_TICK = LANE_INTERVAL
