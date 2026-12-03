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
  /** 基础质量 */
  mass: number
  /** 质量响应系数：重装道具对这种机型的影响倍数 */
  massFactor: number
  /** 射界半角（度）：战斗机 20，舰炮 90 */
  firingArc: number
  growth: UnitGrowth
  /** 对道具属性的响应系数（缺省 1） */
  profile: Partial<Record<StatKey, number>>
}

const NO_GROWTH: UnitGrowth = { hp: 0, atk: 0, speed: 0, cd: 0 }

type UnitDefBase = Omit<UnitDef, 'mass' | 'massFactor' | 'firingArc'>

const UNITS_RAW: Record<UnitTypeId, UnitDefBase> = {
  scout: {
    id: 'scout',
    name: '游骑侦察艇',
    nameEn: 'Scout Skiff',
    short: '游骑',
    shortEn: 'Scout',
    role: '绕后',
    roleEn: 'Flank',
    desc: '绕到敌后切入，机动最快，装甲极薄。',
    descEn: 'Flanks behind enemies. Fastest hull, paper-thin armor.',
    behavior: 'flank',
    hp: 1.0,
    atk: 1.0,
    speed: 210,
    atkCd: 0.5,
    range: 21,
    hitR: 8,
    acquire: 64,
    prodMul: 1,
    value: 2,
    defenseValue: 0.7,
    growth: { hp: 0.25, atk: 0.3, speed: 0.1, cd: 0 },
    profile: { hp: 0.5, atk: 1, atkCd: 1, speed: 1.6, range: 1, prod: 1, crit: 1.2, armor: 0.4 , pierce: 0.6, splash: 0.3, slow: 1.5, disable: 0.3, capture: 1.0 },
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
    descEn: 'Screens the fleet. Thick hull, heavy armor, sluggish thrust.',
    behavior: 'screen',
    hp: 1.0,
    atk: 1.0,
    speed: 105,
    atkCd: 0.5,
    range: 24,
    hitR: 10,
    acquire: 74,
    prodMul: 1,
    value: 1,
    defenseValue: 1,
    growth: { hp: 0.6, atk: 0.3, speed: 0.03, cd: 0 },
    profile: { hp: 2, atk: 0.6, atkCd: 0.7, speed: 0.5, range: 0.9, prod: 1, crit: 0.5, armor: 2 , pierce: 0.8, splash: 0.6, slow: 0.5, disable: 0.4, capture: 0.5 },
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
    hp: 1.0,
    atk: 1.0,
    speed: 145,
    atkCd: 0.5,
    range: 20,
    hitR: 9,
    acquire: 72,
    prodMul: 1,
    value: 2,
    defenseValue: 0.8,
    growth: { hp: 0.35, atk: 0.35, speed: 0, cd: 0.05 },
    profile: { hp: 0.9, atk: 1.5, atkCd: 1.2, speed: 1, range: 1.1, prod: 1, crit: 1.3, armor: 0.6 , pierce: 1.8, splash: 1.2, slow: 0.4, disable: 0.3, capture: 0.5 },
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
    hp: 1.0,
    atk: 1.0,
    speed: 122,
    atkCd: 0.5,
    range: 18,
    hitR: 16,
    acquire: 52,
    prodMul: 2,
    value: 3,
    defenseValue: 0.4,
    growth: { hp: 0.1, atk: 0.1, speed: 0, cd: 0 },
    profile: { hp: 0.08, atk: 0.05, atkCd: 0.8, speed: 1.4, range: 0.8, prod: 2.5, crit: 0.3, armor: 0.05, splitGen: 1 , pierce: 0.2, splash: 0.4, slow: 0.6, disable: 0.2, capture: 0.2 },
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
    hp: 1.0,
    atk: 1.0,
    speed: 85,
    atkCd: 0.5,
    range: 20,
    hitR: 9,
    acquire: 58,
    prodMul: 1,
    value: 5,
    defenseValue: 0.2,
    growth: { hp: 0.45, atk: 0.3, speed: 0.05, cd: 0 },
    profile: { hp: 1.2, atk: 0.7, atkCd: 0.7, speed: 0.4, range: 0.8, prod: 1.5, crit: 0.5, armor: 1.2 , pierce: 0.3, splash: 0.3, slow: 0.4, disable: 0.3, capture: 2.5 },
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
    hp: 1.0,
    atk: 1.0,
    speed: 130,
    atkCd: 0.5,
    range: 19,
    hitR: 10,
    acquire: 62,
    prodMul: 1,
    value: 2,
    defenseValue: 0.6,
    growth: { hp: 0.4, atk: 0.3, speed: 0, cd: 0.05 },
    profile: { hp: 1, atk: 0.8, atkCd: 0.9, speed: 0.9, range: 1, prod: 1, crit: 0.8, armor: 1 , pierce: 0.5, splash: 0.5, slow: 1.0, disable: 2.0, capture: 0.4 },
  },
  lancer: {
    id: 'lancer',
    name: '穿刺枪骑',
    nameEn: 'Lance Skiff',
    short: '穿刺',
    shortEn: 'Lance',
    role: '狙击',
    roleEn: 'Snipe',
    desc: '在蜂群裂变前点掉母体，射程最远但近身极脆、转场偏慢。',
    descEn: 'Snipes swarm mothers before they split. Longest reach, fragile and slow to reposition.',
    behavior: 'flank',
    hp: 1.0,
    atk: 1.0,
    speed: 122,
    atkCd: 0.64,
    range: 45,
    hitR: 9,
    acquire: 92,
    prodMul: 1,
    value: 3,
    defenseValue: 0.5,
    growth: { hp: 0.25, atk: 0.35, speed: 0.05, cd: 0.02 },
    profile: { hp: 0.5, atk: 1.3, atkCd: 0.8, speed: 1, range: 1.4, prod: 1, crit: 1.4, armor: 0.3 , pierce: 1.4, splash: 0.3, slow: 0.6, disable: 0.3, capture: 0.3 },
  },
  bastion: {
    id: 'bastion',
    name: '堡垒炮舰',
    nameEn: 'Bastion Gunship',
    short: '堡垒',
    shortEn: 'Bastion',
    role: '炮击',
    roleEn: 'Siege',
    desc: '重装炮台舰，隔空炮击蜂群母体，火力凶猛但转场极慢。',
    descEn: 'Heavy gun platform that shells swarm mothers from afar. Brutal firepower, poor mobility.',
    behavior: 'screen',
    hp: 1.0,
    atk: 1.0,
    speed: 62,
    atkCd: 0.62,
    range: 46,
    hitR: 11,
    acquire: 80,
    prodMul: 1,
    value: 3,
    defenseValue: 1.2,
    growth: { hp: 0.6, atk: 0.5, speed: 0.02, cd: 0.03 },
    profile: { hp: 1.6, atk: 1.8, atkCd: 0.7, speed: 0.3, range: 1.2, prod: 1, crit: 0.7, armor: 1.5 , pierce: 1.2, splash: 1.5, slow: 0.8, disable: 0.6, capture: 0.4 },
  },
  wraith: {
    id: 'wraith',
    name: '幽影掠袭机',
    nameEn: 'Wraith Raider',
    short: '幽影',
    shortEn: 'Wraith',
    role: '潜袭',
    roleEn: 'Ambush',
    desc: '从侧翼高速切入，暴击极高但护甲薄弱。',
    descEn: 'Fast flank raider with high crit and thin armor.',
    behavior: 'flank',
    hp: 1.0,
    atk: 1.0,
    speed: 155,
    atkCd: 0.45,
    range: 24,
    hitR: 10,
    acquire: 78,
    prodMul: 1,
    value: 3,
    defenseValue: 0.4,
    growth: { hp: 0.25, atk: 0.4, speed: 0.1, cd: 0.04 },
    profile: { hp: 0.4, atk: 1.2, atkCd: 1.2, speed: 1.8, range: 1, prod: 1, crit: 2, armor: 0.2 , pierce: 1.2, splash: 0.4, slow: 1.2, disable: 0.5, capture: 0.3 },
  },
  salvager: {
    id: 'salvager',
    name: '回收工程舰',
    nameEn: 'Salvager',
    short: '回收',
    shortEn: 'Salvage',
    role: '维修',
    roleEn: 'Repair',
    desc: '跟随舰队维持阵线，产能高但输出温和。',
    descEn: 'Fleet tender with strong production and modest firepower.',
    behavior: 'support',
    hp: 1.0,
    atk: 1.0,
    speed: 110,
    atkCd: 0.6,
    range: 24,
    hitR: 9,
    acquire: 60,
    prodMul: 1.5,
    value: 4,
    defenseValue: 0.8,
    growth: { hp: 0.5, atk: 0.3, speed: 0.05, cd: 0 },
    profile: { hp: 1.8, atk: 0.4, atkCd: 0.8, speed: 0.7, range: 1, prod: 1.8, crit: 0.4, armor: 1.4 , pierce: 0.4, splash: 0.4, slow: 0.6, disable: 0.6, capture: 0.8 },
  },
  warden: {
    id: 'warden',
    name: '翼卫舰',
    nameEn: 'Warden Escort',
    short: '翼卫',
    shortEn: 'Warden',
    role: '护航',
    roleEn: 'Escort',
    desc: '张开双翼护住友军，拦截敌方增援。',
    descEn: 'Spreads twin wings to shield allies and intercept reinforcements.',
    behavior: 'screen',
    hp: 1.0,
    atk: 1.0,
    speed: 115,
    atkCd: 0.6,
    range: 26,
    hitR: 9,
    acquire: 78,
    prodMul: 1,
    value: 3,
    defenseValue: 1.1,
    growth: { hp: 0.65, atk: 0.3, speed: 0.05, cd: 0 },
    profile: { hp: 1.5, atk: 0.8, atkCd: 1, speed: 0.8, range: 1.1, prod: 1, crit: 0.8, armor: 1.3 , pierce: 0.6, splash: 1.0, slow: 1.2, disable: 0.8, capture: 0.6 },
  },
  arc: {
    id: 'arc',
    name: '弧光速射舰',
    nameEn: 'Arc Gunner',
    short: '弧光',
    shortEn: 'Arc',
    role: '速射',
    roleEn: 'Rapid',
    desc: '三联速射炮持续压制，单发很轻但射速极快。',
    descEn: 'Triple rapid cannon; weak per shot, relentless rate of fire.',
    behavior: 'assault',
    hp: 1.0,
    atk: 1.0,
    speed: 105,
    atkCd: 0.32,
    range: 21,
    hitR: 10,
    acquire: 70,
    prodMul: 1,
    value: 2,
    defenseValue: 0.7,
    growth: { hp: 0.3, atk: 0.25, speed: 0.05, cd: 0.06 },
    profile: { hp: 0.7, atk: 0.9, atkCd: 1.8, speed: 1, range: 1.2, prod: 1, crit: 1.1, armor: 0.6 , pierce: 0.8, splash: 0.8, slow: 1.4, disable: 0.4, capture: 0.3 },
  },
}

/** 单位质量 / 射界的数值表；与单位基础定义分开，方便统一调参 */
const UNIT_TUNING: Record<UnitTypeId, Pick<UnitDef, 'mass' | 'massFactor' | 'firingArc'>> = {
  scout: { mass: 1.5, massFactor: 0.6, firingArc: 20 },
  guard: { mass: 6.5, massFactor: 1.6, firingArc: 90 },
  striker: { mass: 2.5, massFactor: 0.9, firingArc: 20 },
  drone: { mass: 1.0, massFactor: 0.5, firingArc: 20 },
  colony: { mass: 4.5, massFactor: 1.2, firingArc: 90 },
  jammer: { mass: 3.0, massFactor: 1.0, firingArc: 90 },
  lancer: { mass: 2.0, massFactor: 0.7, firingArc: 20 },
  bastion: { mass: 8.5, massFactor: 1.8, firingArc: 90 },
  wraith: { mass: 2.0, massFactor: 0.7, firingArc: 20 },
  salvager: { mass: 5.0, massFactor: 1.3, firingArc: 90 },
  warden: { mass: 5.5, massFactor: 1.4, firingArc: 90 },
  arc: { mass: 3.0, massFactor: 1.0, firingArc: 90 },
}

/** v2 起始速度 / 射程 / 感知表；集中在这里，方便无头模拟统一调参 */
const UNIT_BALANCE: Record<UnitTypeId, Pick<UnitDef, 'speed' | 'range' | 'acquire'>> = {
  scout: { speed: 91, range: 19, acquire: 83 },
  guard: { speed: 58, range: 22, acquire: 96 },
  striker: { speed: 73, range: 18, acquire: 94 },
  drone: { speed: 67, range: 16, acquire: 68 },
  colony: { speed: 56, range: 18, acquire: 75 },
  jammer: { speed: 69, range: 17, acquire: 81 },
  lancer: { speed: 67, range: 55, acquire: 140 },
  bastion: { speed: 50, range: 50, acquire: 120 },
  wraith: { speed: 76, range: 22, acquire: 101 },
  salvager: { speed: 63, range: 22, acquire: 78 },
  warden: { speed: 65, range: 23, acquire: 101 },
  arc: { speed: 62, range: 19, acquire: 91 },
}

export const UNITS: Record<UnitTypeId, UnitDef> = Object.fromEntries(
  (Object.entries(UNITS_RAW) as Array<[UnitTypeId, UnitDefBase]>).map(([id, def]) => [
    id,
    { ...def, ...UNIT_TUNING[id], ...UNIT_BALANCE[id] },
  ]),
) as Record<UnitTypeId, UnitDef>

/** 质量 → 转向/加速：重型迟钝，轻型灵活；极速不受影响 */
export function massStats(mass: number): { turnRate: number; accel: number } {
  const factor = 1 + Math.max(0.1, mass) / 2
  return {
    turnRate: Math.max(30, 300 / factor),
    accel: Math.max(50, 600 / factor),
  }
}

export const UNIT_ORDER: readonly UnitTypeId[] = [
  'scout',
  'guard',
  'striker',
  'drone',
  'colony',
  'jammer',
  'lancer',
  'bastion',
  'wraith',
  'salvager',
  'warden',
  'arc',
]

/** 星图敌方生产池固定为原始六舰，避免新增机型改变既有种子的战局分布。 */
export const GALAXY_UNIT_ORDER: readonly UnitTypeId[] = [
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
  /** 质量：影响转向/加速，不影响极速 */
  mass: number
  /** 转向速率（度/秒） */
  turnRate: number
  /** 加速度（px/s²） */
  accel: number
  /** 射界半角（度） */
  firingArc: number
  atkCd: number
  range: number
  hitR: number
  acquire: number
  armor: number
  crit: number
  shield: number
  prod: number
  splitGen: number
  /** 穿甲：无视护甲比例 0~1 */
  pierce: number
  /** 溅射：溅射伤害比例 0~1 */
  splash: number
  /** 减速：命中后目标移速下降比例 0~1 */
  slow: number
  /** 瘫痪：命中后冻结敌方产能秒数 */
  disable: number
  /** 占领：接管星球额外驻军 */
  capture: number
}

/** 只按基础值 + 阶数成长解析（不含道具）。道具版本见 sim/resolve.ts */
export function resolveUnitStats(typeId: UnitTypeId, tier: number): ResolvedStats {
  const def = UNITS[typeId]
  const steps = Math.max(0, tier - 1)
  const growth = def.growth ?? NO_GROWTH
  const derived = massStats(def.mass)
  return {
    hp: def.hp * (1 + growth.hp * steps),
    atk: def.atk * (1 + growth.atk * steps),
    speed: def.speed * (1 + growth.speed * steps),
    mass: def.mass,
    turnRate: derived.turnRate,
    accel: derived.accel,
    firingArc: def.firingArc,
    atkCd: def.atkCd * (1 - growth.cd * steps),
    range: def.range,
    hitR: def.hitR,
    acquire: def.acquire,
    armor: 0,
    crit: 0,
    shield: 0,
    prod: def.prodMul,
    splitGen: 0,
    pierce: 0,
    splash: 0,
    slow: 0,
    disable: 0,
    capture: 0,
  }
}
