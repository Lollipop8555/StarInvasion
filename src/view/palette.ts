/**
 * 视觉令牌：Mini Metro + 马卡龙/莫奈柔和色。
 * 纯黑底、细线、浅色字、无描边装饰，所有图形都用圆角。
 */
export const COLORS = {
  bg: 0x000000,
  surface: 0x101014,
  player: 0x9bd8f2,
  enemy: 0xf7a8b8,
  neutral: 0xd6d2c8,
  gold: 0xf4e2a6,
  grid: 0x26262e,
  text: 0xf6f2ea,
  dim: 0x9b968c,
  /** 未修建的航道：比星球更暗一档，不抢画面 */
  route: 0xd6d2c8,
  /** 深色墨线：星球描边、图标压暗 */
  ink: 0x0b0b0f,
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
  ink: '#0B0B0F',
} as const

/** 把 0xRRGGBB 压暗成同色系深一档，用于描边和图标 */
export function shade(color: number, factor: number): number {
  const r = Math.round(((color >> 16) & 0xff) * factor)
  const g = Math.round(((color >> 8) & 0xff) * factor)
  const b = Math.round((color & 0xff) * factor)
  return (r << 16) | (g << 8) | b
}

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
  lancer: 0x9fc7f5,
  bastion: 0xd6a8a0,
  wraith: 0xc7b4e8,
  salvager: 0xa8dca8,
  warden: 0xe8d28f,
  arc: 0xf0a8c8,
}

export const UNIT_CSS: Record<string, string> = {
  scout: '#A8E6E1',
  guard: '#C3BDF2',
  striker: '#FFC9A3',
  drone: '#F7E7A3',
  colony: '#B7E8C0',
  jammer: '#F3C0E4',
  lancer: '#9FC7F5',
  bastion: '#D6A8A0',
  wraith: '#C7B4E8',
  salvager: '#A8DCA8',
  warden: '#E8D28F',
  arc: '#F0A8C8',
}
