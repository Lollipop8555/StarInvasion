import type { StatKey } from './stats'
import { RATIO_STATS } from './stats'
import type { UnitTypeId } from '../sim/types'
import { UNITS } from './units'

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
  /** 道具质量增量：正数更重、负数更轻；未填视为 0 */
  mass?: number
  /** 每颗己方星驻军上限增量 */
  garrisonCap?: number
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

const CURATED: readonly ItemDef[] = [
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
    id: 'garrison-depot',
    name: '殖民仓储',
    nameEn: 'Garrison Depot',
    rarity: 'rare',
    weight: 6,
    effects: [],
    garrisonCap: 10,
    desc: '每颗己方星驻军上限 +10',
    descEn: 'Garrison cap +10 on every owned planet',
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
type Seed = { id: string; zh: string; en: string; rarity: Rarity; effects: ItemEffect[] }

const STAT_LABEL: Record<StatKey, { zh: string; en: string }> = {
  hp: { zh: '生命', en: 'HP' },
  atk: { zh: '攻击', en: 'ATK' },
  speed: { zh: '速度', en: 'Speed' },
  atkCd: { zh: '攻速', en: 'Fire rate' },
  range: { zh: '射程', en: 'Range' },
  prod: { zh: '产能', en: 'Production' },
  crit: { zh: '暴击', en: 'Crit' },
  armor: { zh: '护甲', en: 'Armor' },
  shield: { zh: '护盾', en: 'Shield' },
  splitGen: { zh: '分裂代数', en: 'Splits' },
  pierce: { zh: '穿甲', en: 'Pierce' },
  splash: { zh: '溅射', en: 'Splash' },
  slow: { zh: '减速', en: 'Slow' },
  disable: { zh: '瘫痪', en: 'Disable' },
  capture: { zh: '占领', en: 'Capture' },
}

/** 把效果列表拼成可读文案，避免手写 120 条描述 */
function describeEffects(effects: readonly ItemEffect[], lang: 'zh' | 'en'): string {
  const parts = effects.map((e) => {
    const label = STAT_LABEL[e.stat][lang]
    if (e.stat === 'disable') return `${label} +${e.value}s`
    if (RATIO_STATS.has(e.stat)) {
      const pct = Math.round(e.value * 100)
      return `${label} ${pct > 0 ? '+' : ''}${pct}%`
    }
    return `${label} ${e.value > 0 ? '+' : ''}${e.value}`
  })
  return parts.join(lang === 'zh' ? '，' : ', ')
}

const WEIGHT_BY_RARITY: Record<Rarity, number> = { common: 10, rare: 6, epic: 3 }

/**
 * 每个机型 5 件专属道具：围绕它的 profile 高响应属性设计。
 * 同一件道具装到别的机型上，因为响应系数低，收益会差很多——这是流派的来源。
 */
const SPECIAL_SEEDS: ReadonlyArray<[UnitTypeId, string, string, Rarity, ItemEffect[]]> = [
  ['scout', '疾行推进器', 'Afterburner', 'common', [{ stat: 'speed', value: 0.18 }]],
  ['scout', '缠斗钩索', 'Grapple Line', 'rare', [{ stat: 'slow', value: 0.3 }, { stat: 'speed', value: 0.08 }]],
  ['scout', '猎杀瞄具', 'Hunter Sight', 'rare', [{ stat: 'crit', value: 0.12 }, { stat: 'atk', value: 0.08 }]],
  ['scout', '轻量化装甲', 'Light Plate', 'common', [{ stat: 'hp', value: 0.15 }, { stat: 'speed', value: 0.06 }]],
  ['scout', '极限加速', 'Overdrive', 'epic', [{ stat: 'speed', value: 0.35 }, { stat: 'hp', value: -0.12 }]],

  ['guard', '复合装甲板', 'Composite Plate', 'common', [{ stat: 'hp', value: 0.2 }, { stat: 'armor', value: 1 }]],
  ['guard', '反应装甲', 'Reactive Armor', 'rare', [{ stat: 'armor', value: 3 }, { stat: 'speed', value: -0.1 }]],
  ['guard', '破裂护盾', 'Burst Shield', 'rare', [{ stat: 'shield', value: 2 }, { stat: 'hp', value: 0.1 }]],
  ['guard', '稳定推进', 'Stabilizer', 'common', [{ stat: 'speed', value: 0.12 }, { stat: 'hp', value: 0.1 }]],
  ['guard', '要塞化改造', 'Fortress Refit', 'epic', [{ stat: 'hp', value: 0.4 }, { stat: 'armor', value: 2 }, { stat: 'speed', value: -0.15 }]],

  ['striker', '破甲弹头', 'AP Warhead', 'common', [{ stat: 'pierce', value: 0.2 }]],
  ['striker', '高爆穿甲弹', 'HEAT Round', 'rare', [{ stat: 'pierce', value: 0.3 }, { stat: 'atk', value: 0.1 }]],
  ['striker', '爆裂弹', 'Frag Rounds', 'rare', [{ stat: 'splash', value: 0.3 }, { stat: 'atk', value: 0.08 }]],
  ['striker', '突击引擎', 'Assault Thrust', 'common', [{ stat: 'speed', value: 0.12 }, { stat: 'atk', value: 0.08 }]],
  ['striker', '三重破甲', 'Triple Pierce', 'epic', [{ stat: 'pierce', value: 0.45 }, { stat: 'atk', value: 0.15 }, { stat: 'hp', value: -0.1 }]],

  ['drone', '孵化加速器', 'Hatch Accelerator', 'common', [{ stat: 'prod', value: 0.15 }]],
  ['drone', '繁殖核心', 'Breed Core', 'rare', [{ stat: 'splitGen', value: 1 }, { stat: 'hp', value: -0.05 }]],
  ['drone', '群落扩张', 'Colony Bloom', 'rare', [{ stat: 'prod', value: 0.25 }, { stat: 'speed', value: 0.1 }]],
  ['drone', '薄壳增效', 'Thin Shell', 'common', [{ stat: 'hp', value: 0.1 }, { stat: 'prod', value: 0.1 }]],
  ['drone', '无限增殖', 'Endless Brood', 'epic', [{ stat: 'prod', value: 0.4 }, { stat: 'splitGen', value: 1 }, { stat: 'hp', value: -0.15 }]],

  ['colony', '殖民舱组', 'Colony Pods', 'common', [{ stat: 'capture', value: 3 }]],
  ['colony', '空投平台', 'Drop Platform', 'rare', [{ stat: 'capture', value: 6 }, { stat: 'hp', value: 0.1 }]],
  ['colony', '拓殖引擎', 'Frontier Drive', 'common', [{ stat: 'speed', value: 0.15 }, { stat: 'hp', value: 0.1 }]],
  ['colony', '移民船壳', 'Settler Hull', 'rare', [{ stat: 'hp', value: 0.3 }, { stat: 'armor', value: 1 }]],
  ['colony', '母星远征', 'Exodus Fleet', 'epic', [{ stat: 'capture', value: 10 }, { stat: 'hp', value: 0.25 }, { stat: 'speed', value: -0.1 }]],

  ['jammer', '干扰天线', 'Jammer Array', 'common', [{ stat: 'disable', value: 2 }]],
  ['jammer', '全频压制', 'Broadband Jam', 'rare', [{ stat: 'disable', value: 4 }, { stat: 'range', value: 0.08 }]],
  ['jammer', '粘滞力场', 'Sticky Field', 'rare', [{ stat: 'slow', value: 0.3 }, { stat: 'range', value: 0.06 }]],
  ['jammer', '电子装甲', 'E-War Plating', 'common', [{ stat: 'hp', value: 0.15 }, { stat: 'shield', value: 1 }]],
  ['jammer', '静默领域', 'Silence Field', 'epic', [{ stat: 'disable', value: 6 }, { stat: 'slow', value: 0.25 }, { stat: 'hp', value: -0.1 }]],

  ['lancer', '长管炮', 'Long Barrel', 'common', [{ stat: 'range', value: 0.15 }]],
  ['lancer', '穿甲长矛', 'Piercing Lance', 'rare', [{ stat: 'pierce', value: 0.3 }, { stat: 'range', value: 0.08 }]],
  ['lancer', '狙击镜组', 'Sniper Optics', 'rare', [{ stat: 'range', value: 0.25 }, { stat: 'crit', value: 0.1 }]],
  ['lancer', '冷却导管', 'Coolant Line', 'common', [{ stat: 'atkCd', value: 0.12 }, { stat: 'range', value: 0.06 }]],
  ['lancer', '超远点杀', 'Extreme Range', 'epic', [{ stat: 'range', value: 0.4 }, { stat: 'pierce', value: 0.25 }, { stat: 'hp', value: -0.15 }]],

  ['bastion', '炮击装药', 'Siege Charge', 'common', [{ stat: 'splash', value: 0.2 }]],
  ['bastion', '重炮扩膛', 'Heavy Bore', 'rare', [{ stat: 'splash', value: 0.35 }, { stat: 'atk', value: 0.15 }]],
  ['bastion', '弹幕矩阵', 'Barrage Matrix', 'rare', [{ stat: 'atkCd', value: 0.2 }, { stat: 'splash', value: 0.2 }]],
  ['bastion', '堡垒装甲', 'Bastion Plate', 'common', [{ stat: 'hp', value: 0.25 }, { stat: 'armor', value: 1 }]],
  ['bastion', '要塞炮击', 'Fortress Barrage', 'epic', [{ stat: 'splash', value: 0.45 }, { stat: 'atk', value: 0.25 }, { stat: 'speed', value: -0.2 }]],

  ['wraith', '相位匕首', 'Phase Blade', 'common', [{ stat: 'crit', value: 0.15 }]],
  ['wraith', '伏击引擎', 'Ambush Drive', 'rare', [{ stat: 'speed', value: 0.2 }, { stat: 'crit', value: 0.1 }]],
  ['wraith', '致残弹', 'Crippling Shot', 'rare', [{ stat: 'slow', value: 0.35 }, { stat: 'crit', value: 0.08 }]],
  ['wraith', '暗影涂层', 'Shadow Coat', 'common', [{ stat: 'hp', value: 0.1 }, { stat: 'speed', value: 0.12 }]],
  ['wraith', '瞬杀协议', 'Execution Protocol', 'epic', [{ stat: 'crit', value: 0.3 }, { stat: 'speed', value: 0.25 }, { stat: 'hp', value: -0.15 }]],

  ['salvager', '回收流水线', 'Salvage Line', 'common', [{ stat: 'prod', value: 0.15 }]],
  ['salvager', '战地维修', 'Field Repair', 'rare', [{ stat: 'hp', value: 0.3 }, { stat: 'prod', value: 0.12 }]],
  ['salvager', '拆解模块', 'Dismantle Module', 'rare', [{ stat: 'prod', value: 0.25 }, { stat: 'hp', value: 0.15 }]],
  ['salvager', '工程护甲', 'Engineer Plate', 'common', [{ stat: 'armor', value: 1 }, { stat: 'hp', value: 0.12 }]],
  ['salvager', '母舰工厂', 'Mothership Factory', 'epic', [{ stat: 'prod', value: 0.4 }, { stat: 'hp', value: 0.3 }, { stat: 'speed', value: -0.15 }]],

  ['warden', '拦截力场', 'Intercept Field', 'common', [{ stat: 'splash', value: 0.15 }, { stat: 'hp', value: 0.1 }]],
  ['warden', '双翼护盾', 'Twin Wing Shield', 'rare', [{ stat: 'shield', value: 2 }, { stat: 'hp', value: 0.2 }]],
  ['warden', '迟缓弹幕', 'Slowing Barrage', 'rare', [{ stat: 'slow', value: 0.3 }, { stat: 'splash', value: 0.15 }]],
  ['warden', '护航装甲', 'Escort Armor', 'common', [{ stat: 'hp', value: 0.2 }, { stat: 'armor', value: 1 }]],
  ['warden', '不动壁垒', 'Immovable Bulwark', 'epic', [{ stat: 'hp', value: 0.45 }, { stat: 'shield', value: 2 }, { stat: 'speed', value: -0.2 }]],

  ['arc', '三联装填', 'Triple Loader', 'common', [{ stat: 'atkCd', value: 0.15 }]],
  ['arc', '过载线圈', 'Overload Coil', 'rare', [{ stat: 'atkCd', value: 0.25 }, { stat: 'range', value: 0.06 }]],
  ['arc', '电蚀弹', 'Arc Rounds', 'rare', [{ stat: 'slow', value: 0.25 }, { stat: 'atkCd', value: 0.1 }]],
  ['arc', '散热片组', 'Heat Sinks', 'common', [{ stat: 'hp', value: 0.12 }, { stat: 'atkCd', value: 0.1 }]],
  ['arc', '极限速射', 'Overclock', 'epic', [{ stat: 'atkCd', value: 0.4 }, { stat: 'slow', value: 0.2 }, { stat: 'hp', value: -0.12 }]],
]

/** 通用道具：不挑机型，提供均衡成长 */
const GENERAL_SEEDS: ReadonlyArray<[string, string, string, Rarity, ItemEffect[]]> = [
  ['bulk-alloy', '均质合金', 'Bulk Alloy', 'common', [{ stat: 'hp', value: 0.15 }]],
  ['dense-alloy', '致密合金', 'Dense Alloy', 'rare', [{ stat: 'hp', value: 0.3 }]],
  ['braced-frame', '支撑骨架', 'Braced Frame', 'rare', [{ stat: 'hp', value: 0.12 }, { stat: 'armor', value: 1 }]],
  ['aegis-plate', '神盾板', 'Aegis Plate', 'epic', [{ stat: 'hp', value: 0.1 }, { stat: 'shield', value: 1 }]],
  ['sharp-rounds', '尖头弹', 'Sharp Rounds', 'common', [{ stat: 'atk', value: 0.15 }]],
  ['heavy-rounds', '重型弹药', 'Heavy Rounds', 'rare', [{ stat: 'atk', value: 0.3 }]],
  ['hollow-point', '空尖弹', 'Hollow Point', 'rare', [{ stat: 'atk', value: 0.12 }, { stat: 'crit', value: 0.05 }]],
  ['siege-shell', '攻城弹', 'Siege Shell', 'epic', [{ stat: 'atk', value: 0.2 }, { stat: 'atkCd', value: -0.05 }]],
  ['fast-loader', '快速装填', 'Fast Loader', 'common', [{ stat: 'atkCd', value: 0.15 }]],
  ['autoloader', '自动装弹机', 'Autoloader', 'rare', [{ stat: 'atkCd', value: 0.25 }, { stat: 'atk', value: -0.08 }]],
  ['burst-drive', '连发驱动', 'Burst Drive', 'epic', [{ stat: 'atkCd', value: 0.3 }, { stat: 'range', value: -0.1 }]],
  ['light-thrust', '轻型推进', 'Light Thrust', 'common', [{ stat: 'speed', value: 0.15 }]],
  ['rocket-assist', '火箭助推', 'Rocket Assist', 'rare', [{ stat: 'speed', value: 0.25 }, { stat: 'hp', value: -0.08 }]],
  ['vector-nozzle', '矢量喷口', 'Vector Nozzle', 'epic', [{ stat: 'speed', value: 0.2 }, { stat: 'atkCd', value: 0.08 }]],
  ['extended-barrel', '加长炮管', 'Extended Barrel', 'common', [{ stat: 'range', value: 0.15 }]],
  ['rail-extension', '轨道延伸', 'Rail Extension', 'rare', [{ stat: 'range', value: 0.25 }, { stat: 'atkCd', value: -0.08 }]],
  ['spotter-drone', '侦察僚机', 'Spotter Drone', 'epic', [{ stat: 'range', value: 0.2 }, { stat: 'crit', value: 0.06 }]],
  ['nano-foundry', '纳米铸造厂', 'Nano Foundry', 'common', [{ stat: 'prod', value: 0.12 }]],
  ['orbital-forge', '轨道锻造站', 'Orbital Forge', 'rare', [{ stat: 'prod', value: 0.22 }, { stat: 'hp', value: -0.05 }]],
  ['crit-lens', '聚焦透镜', 'Focus Lens', 'common', [{ stat: 'crit', value: 0.08 }]],
  ['weak-point', '弱点分析仪', 'Weak Point Analyzer', 'rare', [{ stat: 'crit', value: 0.15 }, { stat: 'atk', value: -0.05 }]],
  ['ceramic-plate', '陶瓷装甲', 'Ceramic Plate', 'common', [{ stat: 'armor', value: 1 }]],
  ['ablative-plate', '烧蚀装甲', 'Ablative Plate', 'rare', [{ stat: 'armor', value: 3 }, { stat: 'speed', value: -0.1 }]],
  ['bubble-cap', '泡罩护盾', 'Bubble Cap', 'common', [{ stat: 'shield', value: 1 }]],
  ['layered-shield', '叠层护盾', 'Layered Shield', 'rare', [{ stat: 'shield', value: 2 }, { stat: 'hp', value: -0.05 }]],
  ['ap-core', '穿甲核心', 'AP Core', 'common', [{ stat: 'pierce', value: 0.2 }]],
  ['tungsten-core', '钨芯弹', 'Tungsten Core', 'rare', [{ stat: 'pierce', value: 0.35 }, { stat: 'atk', value: -0.05 }]],
  ['frag-casing', '破片弹壳', 'Frag Casing', 'common', [{ stat: 'splash', value: 0.2 }]],
  ['cluster-shell', '集束弹', 'Cluster Shell', 'rare', [{ stat: 'splash', value: 0.35 }, { stat: 'atkCd', value: -0.08 }]],
  ['sticky-mine', '粘性雷', 'Sticky Mine', 'common', [{ stat: 'slow', value: 0.15 }]],
  ['grav-well', '重力井', 'Gravity Well', 'rare', [{ stat: 'slow', value: 0.3 }, { stat: 'range', value: -0.05 }]],
  ['emp-burst', '电磁脉冲', 'EMP Burst', 'common', [{ stat: 'disable', value: 2 }]],
  ['emp-lance', '脉冲长矛', 'EMP Lance', 'rare', [{ stat: 'disable', value: 4 }, { stat: 'prod', value: -0.1 }]],
  ['drop-bay', '空投舱', 'Drop Bay', 'common', [{ stat: 'capture', value: 3 }]],
  ['siege-bay', '围攻舱', 'Siege Bay', 'rare', [{ stat: 'capture', value: 6 }, { stat: 'speed', value: -0.08 }]],
  ['brood-sac', '孵化囊', 'Brood Sac', 'rare', [{ stat: 'splitGen', value: 1 }]],
  ['twin-core', '双核引擎', 'Twin Core', 'epic', [{ stat: 'splitGen', value: 2 }, { stat: 'hp', value: -0.1 }]],
  ['balanced-kit', '均衡套件', 'Balanced Kit', 'rare', [
    { stat: 'hp', value: 0.08 },
    { stat: 'atk', value: 0.08 },
    { stat: 'speed', value: 0.08 },
  ]],
  ['assault-kit', '突击套件', 'Assault Kit', 'epic', [
    { stat: 'atk', value: 0.15 },
    { stat: 'pierce', value: 0.15 },
    { stat: 'hp', value: -0.08 },
  ]],
  ['control-kit', '控制套件', 'Control Kit', 'epic', [
    { stat: 'slow', value: 0.2 },
    { stat: 'disable', value: 3 },
    { stat: 'atk', value: -0.08 },
  ]],
  ['siege-kit', '攻坚套件', 'Siege Kit', 'epic', [
    { stat: 'splash', value: 0.25 },
    { stat: 'capture', value: 4 },
    { stat: 'speed', value: -0.1 },
  ]],
  ['swarm-kit', '群袭套件', 'Swarm Kit', 'epic', [
    { stat: 'prod', value: 0.2 },
    { stat: 'speed', value: 0.1 },
    { stat: 'hp', value: -0.1 },
  ]],
  ['sniper-kit', '狙击套件', 'Sniper Kit', 'epic', [
    { stat: 'range', value: 0.2 },
    { stat: 'crit', value: 0.12 },
    { stat: 'hp', value: -0.08 },
  ]],
  ['tank-kit', '重装套件', 'Tank Kit', 'epic', [
    { stat: 'hp', value: 0.25 },
    { stat: 'armor', value: 2 },
    { stat: 'speed', value: -0.12 },
  ]],

  ['pierce-crit', '穿透透镜', 'Piercing Lens', 'rare', [{ stat: 'pierce', value: 0.2 }, { stat: 'crit', value: 0.08 }]],
  ['splash-pierce', '破片穿甲弹', 'Frag Piercer', 'epic', [{ stat: 'splash', value: 0.25 }, { stat: 'pierce', value: 0.2 }]],
  ['slow-disable', '麻痹场', 'Paralysis Field', 'epic', [{ stat: 'slow', value: 0.25 }, { stat: 'disable', value: 3 }]],
  ['capture-hp', '殖民装甲舱', 'Armored Colony Pod', 'rare', [{ stat: 'capture', value: 4 }, { stat: 'hp', value: 0.15 }]],
  ['prod-cd', '流水线超频', 'Line Overclock', 'rare', [{ stat: 'prod', value: 0.15 }, { stat: 'atkCd', value: 0.1 }]],
  ['speed-crit', '突袭涂层', 'Raid Coating', 'rare', [{ stat: 'speed', value: 0.15 }, { stat: 'crit', value: 0.08 }]],
  ['range-pierce', '轨道穿甲炮', 'Rail Piercer', 'epic', [{ stat: 'range', value: 0.2 }, { stat: 'pierce', value: 0.25 }]],
  ['armor-shield', '复合防护层', 'Composite Guard', 'rare', [{ stat: 'armor', value: 2 }, { stat: 'shield', value: 1 }]],
  ['hp-prod', '生命维持厂', 'Life Support Works', 'rare', [{ stat: 'hp', value: 0.2 }, { stat: 'prod', value: 0.12 }]],
  ['cd-splash', '弹幕供弹器', 'Barrage Feeder', 'epic', [{ stat: 'atkCd', value: 0.25 }, { stat: 'splash', value: 0.2 }]],
  ['speed-slow', '追猎推进器', 'Hunter Drive', 'rare', [{ stat: 'speed', value: 0.15 }, { stat: 'slow', value: 0.15 }]],
  ['tri-sniper', '远程三件套', 'Long-Range Suite', 'epic', [{ stat: 'range', value: 0.15 }, { stat: 'crit', value: 0.1 }, { stat: 'atkCd', value: 0.1 }]],
  ['tri-assault', '破阵三件套', 'Breach Suite', 'epic', [{ stat: 'pierce', value: 0.25 }, { stat: 'splash', value: 0.2 }, { stat: 'atkCd', value: 0.08 }]],
  ['tri-tank', '铁壁三件套', 'Bulwark Suite', 'epic', [{ stat: 'hp', value: 0.2 }, { stat: 'armor', value: 2 }, { stat: 'shield', value: 1 }]],
  ['tri-swarm', '机海三件套', 'Swarm Suite', 'epic', [{ stat: 'prod', value: 0.25 }, { stat: 'capture', value: 3 }, { stat: 'speed', value: 0.08 }]],
  ['omni-core', '全能核心', 'Omni Core', 'epic', [
    { stat: 'hp', value: 0.08 },
    { stat: 'atk', value: 0.08 },
    { stat: 'speed', value: 0.08 },
    { stat: 'range', value: 0.08 },
    { stat: 'prod', value: 0.08 },
  ]],
  ['frag-barrage', '破片弹幕', 'Frag Barrage', 'common', [
    { stat: 'splash', value: 0.35 },
    { stat: 'atkCd', value: 0.05 },
  ]],
  ['fire-field', '燃烧星域', 'Incendiary Field', 'rare', [
    { stat: 'splash', value: 0.35 },
    { stat: 'slow', value: 0.2 },
  ]],
  ['cluster-barrage', '集束弹幕', 'Cluster Barrage', 'rare', [
    { stat: 'splash', value: 0.5 },
    { stat: 'atkCd', value: 0.08 },
  ]],
  ['sunder-round', '穿甲重弹', 'Sunder Round', 'common', [
    { stat: 'pierce', value: 0.25 },
    { stat: 'atk', value: 0.08 },
  ]],
]

function buildItems(seeds: readonly Seed[]): ItemDef[] {
  return seeds.map((seed) => ({
    id: seed.id,
    name: seed.zh,
    nameEn: seed.en,
    rarity: seed.rarity,
    weight: WEIGHT_BY_RARITY[seed.rarity],
    effects: seed.effects,
    desc: describeEffects(seed.effects, 'zh'),
    descEn: describeEffects(seed.effects, 'en'),
  }))
}

const SPECIAL_ITEMS: ItemDef[] = SPECIAL_SEEDS.map(([unit, zh, en, rarity, effects], i) => {
  const id = `spec-${unit}-${(i % 5) + 1}`
  const short = UNITS[unit].short
  return {
    id,
    name: `${short}·${zh}`,
    nameEn: `${UNITS[unit].shortEn} · ${en}`,
    rarity,
    weight: WEIGHT_BY_RARITY[rarity],
    effects,
    desc: describeEffects(effects, 'zh'),
    descEn: describeEffects(effects, 'en'),
  }
})

const GENERAL_ITEMS = buildItems(
  GENERAL_SEEDS.map(([id, zh, en, rarity, effects]) => ({ id, zh, en, rarity, effects })),
)

/**
 * 道具质量增量：只标注会明显改变惯性的道具；未列出的为 0。
 * 重甲/大口径变重，推进/轻量化变轻；具体数值会随平衡调整。
 */
const MASS_BY_ID: Record<string, number> = {
  'warp-engine': -1,
  'plasma': 0.5,
  'heavy-frame': 2,
  'scope': 0.5,
  'shield-cap': 0.5,
  'bulk-alloy': 1,
  'dense-alloy': 2,
  'braced-frame': 1.5,
  'aegis-plate': 1.5,
  'heavy-rounds': 1,
  'siege-shell': 1.5,
  'light-thrust': -1,
  'rocket-assist': -0.5,
  'vector-nozzle': -0.5,
  'ceramic-plate': 1,
  'ablative-plate': 2.5,
  'bubble-cap': 0.5,
  'layered-shield': 1.5,
  'tank-kit': 2.5,
  'assault-kit': 0.5,
  'sniper-kit': 0.5,
  'tri-tank': 2,
  'tri-assault': 0.5,
  'tri-sniper': 0.5,
  'omni-core': 0.5,
  'spec-guard-1': 1,
  'spec-guard-2': 3,
  'spec-guard-3': 2,
  'spec-guard-5': 3.5,
  'spec-bastion-4': 1,
  'spec-bastion-5': 2,
  'spec-lancer-2': 1,
  'spec-lancer-5': 1.5,
  'spec-colony-4': 1,
  'spec-colony-5': 1.5,
  'spec-salvager-4': 1,
  'spec-salvager-5': 2,
  'spec-warden-4': 1,
  'spec-warden-5': 2,
  'spec-striker-5': 0.5,
  'spec-scout-4': -0.5,
  'spec-scout-5': -1,
  'spec-wraith-2': -0.5,
  'spec-wraith-5': -1,
  'spec-drone-4': -0.5,
}

/** 全部道具：11 件手工道具 + 60 件机型专属 + 52 件通用 */
export const ITEMS: readonly ItemDef[] = [...CURATED, ...SPECIAL_ITEMS, ...GENERAL_ITEMS].map(
  (item) => ({
    ...item,
    mass: MASS_BY_ID[item.id] ?? item.mass ?? 0,
  }),
)

export const ITEMS_BY_ID: Record<string, ItemDef> = Object.fromEntries(
  ITEMS.map((item) => [item.id, item]),
)

export const RARITY_LABEL: Record<Rarity, string> = {
  common: '普通',
  rare: '稀有',
  epic: '史诗',
}
