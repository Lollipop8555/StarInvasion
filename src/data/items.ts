import type { StatKey } from './stats'

export type Rarity = 'common' | 'rare' | 'epic'

export type KeywordId = 'chain' | 'mixed' | 'siphon'

export interface ItemEffect {
  stat: StatKey
  /** 基础增量；比值类属性用 0.15 表示 +15% */
  value: number
}

export interface ItemDef {
  id: string
  name: string
  nameEn: string
  rarity: Rarity
  weight: number
  effects: ItemEffect[]
  keyword?: KeywordId
  /** 一句话说明 */
  desc: string
  descEn: string
}

/** 已购买的道具（可无限叠加） */
export interface ItemStack {
  id: string
  count: number
}

export const ITEMS: readonly ItemDef[] = [
  {
    id: 'warp-engine',
    name: '超光速曲率引擎',
    nameEn: 'Warp Engine',
    rarity: 'common',
    weight: 10,
    effects: [
      { stat: 'speed', value: 0.15 },
      { stat: 'atkCd', value: 0.05 },
      { stat: 'hp', value: -0.1 },
    ],
    desc: '速度 +15%，攻速 +5%，生命 −10%',
    descEn: 'Speed +15%, Fire rate +5%, HP -10%',
  },
  {
    id: 'nano-line',
    name: '纳米复制流水线',
    nameEn: 'Nano Replicator',
    rarity: 'common',
    weight: 10,
    effects: [{ stat: 'prod', value: 0.12 }],
    desc: '产能 +12%',
    descEn: 'Production +12%',
  },
  {
    id: 'plasma',
    name: '高能等离子弹头',
    nameEn: 'Plasma Warhead',
    rarity: 'common',
    weight: 10,
    effects: [
      { stat: 'atk', value: 0.18 },
      { stat: 'crit', value: 0.05 },
    ],
    desc: '攻击 +18%，暴击 +5%',
    descEn: 'Attack +18%, Crit +5%',
  },
  {
    id: 'gatling',
    name: '加特林供弹器',
    nameEn: 'Gatling Feeder',
    rarity: 'common',
    weight: 10,
    effects: [
      { stat: 'atkCd', value: 0.2 },
      { stat: 'atk', value: -0.05 },
    ],
    desc: '攻速 +20%，攻击 −5%',
    descEn: 'Fire rate +20%, Attack -5%',
  },
  {
    id: 'heavy-frame',
    name: '重装骨架',
    nameEn: 'Heavy Frame',
    rarity: 'common',
    weight: 10,
    effects: [
      { stat: 'hp', value: 0.25 },
      { stat: 'armor', value: 1 },
      { stat: 'speed', value: -0.08 },
    ],
    desc: '生命 +25%，护甲 +1，速度 −8%',
    descEn: 'HP +25%, Armor +1, Speed -8%',
  },
  {
    id: 'scope',
    name: '精密瞄具',
    nameEn: 'Precision Scope',
    rarity: 'rare',
    weight: 6,
    effects: [
      { stat: 'range', value: 0.2 },
      { stat: 'crit', value: 0.08 },
      { stat: 'atkCd', value: -0.05 },
    ],
    desc: '射程 +20%，暴击 +8%，攻速 −5%',
    descEn: 'Range +20%, Crit +8%, Fire rate -5%',
  },
  {
    id: 'shield-cap',
    name: '偏导力场护盾',
    nameEn: 'Deflector Shield',
    rarity: 'rare',
    weight: 6,
    effects: [
      { stat: 'shield', value: 1 },
      { stat: 'hp', value: 0.1 },
    ],
    desc: '出场护盾 +1，生命 +10%',
    descEn: 'Launch shield +1, HP +10%',
  },
  {
    id: 'hive-catalyst',
    name: '蜂巢催化',
    nameEn: 'Hive Catalyst',
    rarity: 'rare',
    weight: 6,
    effects: [
      { stat: 'splitGen', value: 1 },
      { stat: 'prod', value: 0.08 },
      { stat: 'hp', value: -0.05 },
    ],
    desc: '蜂群分裂代数 +1，产能 +8%，生命 −5%',
    descEn: 'Swap split +1, Production +8%, HP -5%',
  },
  {
    id: 'chain-core',
    name: '链式反应核心',
    nameEn: 'Chain Reactor',
    rarity: 'rare',
    weight: 5,
    effects: [],
    keyword: 'chain',
    desc: '击毁敌机时 20% 概率原地分裂出一架无人机',
    descEn: '20% chance to spawn a drone on kill',
  },
  {
    id: 'mixed-protocol',
    name: '混编协同协议',
    nameEn: 'Mixed Protocol',
    rarity: 'epic',
    weight: 3,
    effects: [],
    keyword: 'mixed',
    desc: '舰队含 2 种以上机型时，全队攻击与防御 +25%',
    descEn: '+25% ATK/DEF with 2+ ship types',
  },
  {
    id: 'gravity-siphon',
    name: '引力虹吸装置',
    nameEn: 'Gravity Siphon',
    rarity: 'epic',
    weight: 3,
    effects: [{ stat: 'prod', value: 0.1 }],
    keyword: 'siphon',
    desc: '占领星球时所有己方星球 +3 驻军，产能 +10%',
    descEn: '+3 garrison to all planets on capture, Production +10%',
  },
]

export const ITEMS_BY_ID: Record<string, ItemDef> = Object.fromEntries(
  ITEMS.map((item) => [item.id, item]),
)

export const RARITY_LABEL: Record<Rarity, string> = {
  common: '普通',
  rare: '稀有',
  epic: '史诗',
}
