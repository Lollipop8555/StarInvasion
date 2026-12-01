import { boundsOf, roundedOutline } from './rounded'
import type { Point } from './rounded'

/**
 * 视觉令牌：Mini Metro + 马卡龙/莫奈柔和色。
 * 纯黑底、细线、浅色字、无描边装饰，所有图形都用圆角。
 */
export const COLORS = {
  bg: 0x000000,
  surface: 0x17171c,
  player: 0x9bd8f2,
  enemy: 0xf7a8b8,
  neutral: 0xd6d2c8,
  gold: 0xf4e2a6,
  grid: 0x26262e,
  text: 0xf6f2ea,
  dim: 0x9b968c,
} as const

export const OWNER_COLORS = [COLORS.player, COLORS.enemy, COLORS.neutral] as const

/** Phaser 文本用的 CSS 颜色串，与 COLORS 保持同步 */
export const CSS = {
  bg: '#000000',
  player: '#9BD8F2',
  enemy: '#F7A8B8',
  neutral: '#D6D2C8',
  gold: '#F4E2A6',
  text: '#F6F2EA',
  dim: '#9B968C',
  grid: '#26262E',
} as const

export function ownerColor(owner: number): number {
  return OWNER_COLORS[owner] ?? COLORS.neutral
}

/** 机型颜色：马卡龙色系，柔和但互相可区分 */
export const UNIT_COLORS: Record<string, number> = {
  scout: 0xa8e6e1,
  guard: 0xc3bdf2,
  striker: 0xffc9a3,
  drone: 0xf7e7a3,
  colony: 0xb7e8c0,
  jammer: 0xf3c0e4,
}

export const UNIT_CSS: Record<string, string> = {
  scout: '#A8E6E1',
  guard: '#C3BDF2',
  striker: '#FFC9A3',
  drone: '#F7E7A3',
  colony: '#B7E8C0',
  jammer: '#F3C0E4',
}

// ---------------------------------------------------------------- 圆角图形

/** 图标统一视觉尺寸：所有机型最长边都缩放到这个值 */
const GLYPH_BOX = 17.5

function hexagon(cx: number, cy: number, r: number): Point[] {
  const points: Point[] = []
  for (let i = 0; i < 6; i++) {
    const angle = (Math.PI / 3) * i
    points.push([cx + Math.cos(angle) * r, cy + Math.sin(angle) * r])
  }
  return points
}

function polylineD(points: ReadonlyArray<Point>): string {
  let d = ''
  points.forEach(([x, y], i) => {
    d += `${i === 0 ? 'M' : 'L'}${x.toFixed(2)} ${y.toFixed(2)}`
  })
  return `${d} Z`
}

interface Glyph {
  d: string
  map: (p: Point) => Point
}

/**
 * 先磨圆、再量包围盒，最后等比缩放到统一外框：
 * 这样圆角吃掉的尺寸也会被补偿，各机型图标看起来一样大。
 */
function makeGlyph(points: ReadonlyArray<Point>, radius: number, target = GLYPH_BOX): Glyph {
  const outline = roundedOutline(points, radius)
  const box = boundsOf(outline)
  const scale = target / Math.max(box.width || 1, box.height || 1)
  const map = (p: Point): Point => [12 + (p[0] - box.cx) * scale, 12 + (p[1] - box.cy) * scale]
  return { d: polylineD(outline.map(map)), map }
}

const scoutGlyph = makeGlyph(
  [
    [21, 12],
    [4, 5],
    [10, 12],
    [4, 19],
  ],
  3.2,
)
const guardGlyph = makeGlyph(hexagon(12, 12, 9), 3)
const strikerGlyph = makeGlyph(
  [
    [21, 12],
    [4, 4],
    [10, 12],
    [4, 20],
  ],
  3.2,
)
const colonyGlyph = makeGlyph(
  [
    [6, 6],
    [18, 6],
    [18, 18],
    [6, 18],
  ],
  3.5,
)
const jammerGlyph = makeGlyph(
  [
    [21, 12],
    [12, 3],
    [3, 12],
    [12, 21],
  ],
  3,
)
const droneGlyph = makeGlyph(hexagon(12, 12, 9), 2.5)

/** 机型几何图形（24×24，朝 +X），所有机型最长边统一为 17.5 左右 */
export const UNIT_GLYPH: Record<string, string> = {
  scout: scoutGlyph.d,
  guard: guardGlyph.d,
  striker: strikerGlyph.d,
  colony: colonyGlyph.d,
  jammer: jammerGlyph.d,
  // 蜂群：六边形（实心）
  drone: droneGlyph.d,
}

/** 属性图标：道具按主属性取一个几何图标 */
export const STAT_GLYPH: Record<string, { d: string; outline?: boolean }> = {
  hp: { d: 'M7 7 H17 V17 H7 Z' },
  atk: { d: 'M20 12 L4 6 L9 12 L4 18 Z' },
  speed: { d: 'M20 12 L4 5 L10 12 L4 19 Z' },
  atkCd: { d: 'M11 5 L4 12 L11 19 M20 5 L13 12 L20 19' },
  range: { d: 'M4 12 H19 M14 7 L19 12 L14 17' },
  prod: { d: 'M12 6.5 A5.5 5.5 0 1 1 11.99 6.5 Z' },
  crit: { d: 'M12 3 L21 12 L12 21 L3 12 Z' },
  armor: { d: 'M20 12 L16 19 L8 19 L4 12 L8 5 L16 5 Z' },
  shield: { d: 'M12 4 A8 8 0 1 1 11.99 4', outline: true },
  splitGen: { d: 'M7 8 A2.2 2.2 0 1 1 6.99 8 M17 8 A2.2 2.2 0 1 1 16.99 8 M12 17 A2.2 2.2 0 1 1 11.99 17' },
  keyword: { d: 'M12 3 L14.6 9.4 L21 12 L14.6 14.6 L12 21 L9.4 14.6 L3 12 L9.4 9.4 Z' },
}
