import type { StatKey } from './stats'

export type ResourceId = 'gold' | 'crystal' | 'plasma' | 'warp' | 'nano'

export interface ResourceDef {
  id: ResourceId
  name: string
  nameEn: string
  stat: StatKey
  /** 增量；比值类 0.12 表示 +12% */
  value: number
  /** 星球下方短标签，如“生命 +12%” */
  bonus: string
  bonusEn: string
  desc: string
  descEn: string
  /** Phaser 用色 */
  color: number
  /** CSS 用色 */
  css: string
}

export const RESOURCES: Record<ResourceId, ResourceDef> = {
  gold: {
    id: 'gold',
    name: '金矿',
    nameEn: 'Gold',
    stat: 'prod',
    value: 0.5,
    bonus: '产能 +50%',
    bonusEn: '+50% Production',
    desc: '产能 +50%，战后结算额外加分',
    descEn: '+50% production, bonus post-battle score',
    color: 0xf4e2a6,
    css: '#F4E2A6',
  },
  crystal: {
    id: 'crystal',
    name: '晶体矿',
    nameEn: 'Crystal',
    stat: 'hp',
    value: 0.12,
    bonus: '生命 +12%',
    bonusEn: '+12% HP',
    desc: '全军生命 +12%',
    descEn: '+12% HP for your whole fleet',
    color: 0xbfe3f2,
    css: '#BFE3F2',
  },
  plasma: {
    id: 'plasma',
    name: '等离子矿',
    nameEn: 'Plasma',
    stat: 'atk',
    value: 0.1,
    bonus: '攻击 +10%',
    bonusEn: '+10% Attack',
    desc: '全军攻击 +10%',
    descEn: '+10% attack for your whole fleet',
    color: 0xffc9a3,
    css: '#FFC9A3',
  },
  warp: {
    id: 'warp',
    name: '曲率矿',
    nameEn: 'Warp',
    stat: 'speed',
    value: 0.1,
    bonus: '速度 +10%',
    bonusEn: '+10% Speed',
    desc: '全军速度 +10%',
    descEn: '+10% speed for your whole fleet',
    color: 0xc3bdf2,
    css: '#C3BDF2',
  },
  nano: {
    id: 'nano',
    name: '纳米矿',
    nameEn: 'Nano',
    stat: 'atkCd',
    value: 0.08,
    bonus: '攻速 +8%',
    bonusEn: '+8% Fire rate',
    desc: '全军攻速 +8%',
    descEn: '+8% fire rate for your whole fleet',
    color: 0xb7e8c0,
    css: '#B7E8C0',
  },
}

/** 除金矿外的资源类型（生成时随机） */
export const NON_GOLD_RESOURCES: readonly ResourceId[] = ['crystal', 'plasma', 'warp', 'nano']
