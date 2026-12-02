import type { BehaviorId, UnitTypeId } from '../sim/types'
import type { StatKey } from './stats'

export interface UnitGrowth {
  hp: number
  atk: number
  speed: number
  /** 攻击间隔缩减比例 */
  cd: number
}

export interface UnitDef {
  id: UnitTypeId
  name: string
  nameEn: string
  short: string
  shortEn: string
  /** 两三个字的定位标签（槽位里显示） */
  role: string
  roleEn: string
  /** 一句话定位说明 */
  desc: string
  descEn: string
  behavior: BehaviorId
  /** 基础血量（点，1 = 100 定点） */
  hp: number
  /** 基础攻击（点） */
  atk: number
  speed: number
  /** 基础攻击间隔（秒）：统一 500ms 一次，成长与道具再往上叠 */
  atkCd: number
  range: number
  /** 命中半径：越大越容易被击中 */
  hitR: number
  acquire: number
  /** 产能倍率（星球生产该机型时生效） */
  prodMul: number
  /** 索敌价值权重 */
  value: number
  /** 自动防御时的出兵权重 */
  defenseValue: number
  growth: UnitGrowth
  /** 对道具属性的响应系数（缺省 1） */
  profile: Partial<Record<StatKey, number>>
}

const NO_GROWTH: UnitGrowth = { hp: 0, atk: 0, speed: 0, cd: 0 }

export const UNITS: Record<UnitTypeId, UnitDef> = {
  scout: {
    id: 'scout',
    name: '游骑侦察艇',
    nameEn: 'Scout Skiff',
    short: '游骑',
    shortEn: 'Scout',
    role: '绕后',
    roleEn: 'Flank',
    desc: '绕到敌后切入，机动最快，但血量最低。',
    descEn: 'Flanks behind enemies. Fastest hull, lowest HP.',
    behavior: 'flank',
    hp: 1,
    atk: 1,
    speed: 240,
    atkCd: 0.5,
    range: 22,
    hitR: 5,
    acquire: 78,
    prodMul: 1,
    value: 2,
    defenseValue: 0.7,
    growth: { hp: 0.25, atk: 0.3, speed: 0.1, cd: 0 },
    profile: { hp: 0.5, atk: 1, atkCd: 1, speed: 1.6, range: 1, prod: 1, crit: 1.2, armor: 0.4 },
  },
  guard: {
    id: 'guard',
    name: '铁壁护卫舰',
    nameEn: 'Bulwark Frigate',
    short: '铁壁',
    shortEn: 'Bulwark',
    role: '前排',
    roleEn: 'Front',
    desc: '正面压上吸引火力，血厚护甲高，推进最慢。',
    descEn: 'Screens the fleet. Toughest and slowest.',
    behavior: 'screen',
    hp: 1,
    atk: 1,
    speed: 95,
    atkCd: 0.5,
    range: 22,
    hitR: 10,
    acquire: 68,
    prodMul: 1,
    value: 1,
    defenseValue: 1,
    growth: { hp: 1, atk: 0.15, speed: 0.03, cd: 0 },
    profile: { hp: 2, atk: 0.6, atkCd: 0.7, speed: 0.5, range: 0.9, prod: 1, crit: 0.5, armor: 2 },
  },
  striker: {
    id: 'striker',
    name: '烈焰歼击机',
    nameEn: 'Flame Striker',
    short: '歼击',
    shortEn: 'Striker',
    role: '突击',
    roleEn: 'Assault',
    desc: '正面突击，对重甲目标伤害提高 50%。',
    descEn: 'Assaults head-on, +50% damage vs heavy armor.',
    behavior: 'assault',
    hp: 1,
    atk: 1,
    speed: 155,
    atkCd: 0.5,
    range: 26,
    hitR: 7,
    acquire: 86,
    prodMul: 1,
    value: 2,
    defenseValue: 0.8,
    growth: { hp: 0.3, atk: 0.45, speed: 0, cd: 0.05 },
    profile: { hp: 0.9, atk: 1.5, atkCd: 1.2, speed: 1, range: 1.1, prod: 1, crit: 1.3, armor: 0.6 },
  },
  drone: {
    id: 'drone',
    name: '蜂群无人机',
    nameEn: 'Swarm Drone',
    short: '蜂群',
    shortEn: 'Swarm',
    role: '分裂',
    roleEn: 'Split',
    desc: '数量压制，可在战场分裂，产能翻倍。',
    descEn: 'Overwhelms by numbers; splits in battle, double production.',
    behavior: 'swarm',
    hp: 1,
    atk: 1,
    speed: 145,
    atkCd: 0.5,
    range: 22,
    hitR: 8,
    acquire: 68,
    prodMul: 2,
    value: 3,
    defenseValue: 0.4,
    growth: { hp: 0.05, atk: 0.05, speed: 0.05, cd: 0 },
    profile: { hp: 0.08, atk: 0.05, atkCd: 0.8, speed: 1.4, range: 0.8, prod: 2.5, crit: 0.3, armor: 0.05, splitGen: 1 },
  },
  colony: {
    id: 'colony',
    name: '星际殖民船',
    nameEn: 'Colony Ship',
    short: '殖民',
    shortEn: 'Colony',
    role: '占点',
    roleEn: 'Capture',
    desc: '随队进攻，占领星球后立刻补充驻军。',
    descEn: 'Joins assaults and adds garrison on capture.',
    behavior: 'support',
    hp: 1,
    atk: 1,
    speed: 85,
    atkCd: 0.5,
    range: 20,
    hitR: 9,
    acquire: 58,
    prodMul: 1,
    value: 5,
    defenseValue: 0.2,
    growth: { hp: 0.4, atk: 0.2, speed: 0.05, cd: 0 },
    profile: { hp: 1.2, atk: 0.7, atkCd: 0.7, speed: 0.4, range: 0.8, prod: 1.5, crit: 0.5, armor: 1.2 },
  },
  jammer: {
    id: 'jammer',
    name: '脉冲干扰舰',
    nameEn: 'Pulse Jammer',
    short: '干扰',
    shortEn: 'Jammer',
    role: '冻结',
    roleEn: 'Freeze',
    desc: '贴敌星盘旋，命中后短暂冻结敌方产能。',
    descEn: 'Orbits the target; hits briefly freeze enemy production.',
    behavior: 'disrupt',
    hp: 1,
    atk: 1,
    speed: 130,
    atkCd: 0.5,
    range: 24,
    hitR: 7,
    acquire: 72,
    prodMul: 1,
    value: 2,
    defenseValue: 0.6,
    growth: { hp: 0.35, atk: 0.2, speed: 0, cd: 0.05 },
    profile: { hp: 1, atk: 0.8, atkCd: 0.9, speed: 0.9, range: 1, prod: 1, crit: 0.8, armor: 1 },
  },
}

export const UNIT_ORDER: readonly UnitTypeId[] = [
  'scout',
  'guard',
  'striker',
  'drone',
  'colony',
  'jammer',
]

export interface ResolvedStats {
  hp: number
  atk: number
  speed: number
  atkCd: number
  range: number
  hitR: number
  acquire: number
  armor: number
  crit: number
  shield: number
  prod: number
  splitGen: number
}

/** 只按基础值 + 阶数成长解析（不含道具）。道具版本见 sim/resolve.ts */
export function resolveUnitStats(typeId: UnitTypeId, tier: number): ResolvedStats {
  const def = UNITS[typeId]
  const steps = Math.max(0, tier - 1)
  const growth = def.growth ?? NO_GROWTH
  return {
    hp: def.hp * (1 + growth.hp * steps),
    atk: def.atk * (1 + growth.atk * steps),
    speed: def.speed * (1 + growth.speed * steps),
    atkCd: def.atkCd * (1 - growth.cd * steps),
    range: def.range,
    hitR: def.hitR,
    acquire: def.acquire,
    armor: 0,
    crit: 0,
    shield: 0,
    prod: def.prodMul,
    splitGen: 0,
  }
}
