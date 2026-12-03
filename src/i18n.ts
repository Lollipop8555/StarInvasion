import type { ItemDef } from './data/items'
import type { ResourceDef } from './data/resources'
import type { StatKey } from './data/stats'
import type { UnitDef } from './data/units'

export type Lang = 'zh' | 'en'

const STORAGE_KEY = 'stswarm.lang'

export interface Dict {
  supply: string
  credits: string
  loadout: string
  offers: string
  tech: string
  buy: string
  sold: string
  reroll: string
  enterLevel: (n: number) => string
  levelTitle: (n: number) => string
  starterTitle: string
  techEmpty: string
  techCount: (types: number, total: number) => string
  sellHint: string
  sell: string
  close: string
  maxTier: string
  refundLine: (refund: number) => string
  kindRoster: string
  kindOffer: string
  kindTech: string
  statHp: string
  statAtk: string
  statSpeed: string
  statAtkCd: string
  perTier: (percent: number) => string
  priceLine: (price: number) => string
  ownedCount: (count: number) => string
  tierUnitCard: (tier: string) => string
  tierTech: (rarity: string) => string
  toastFull: string
  toastMaxed: string
  toastTier: string
  toastCredits: string
  toastFailed: string
  toastKeepOne: string
  mergeAction: (tier: string) => string
  mergeDone: (tier: string) => string
  moveToFront: string
  cutLane: string
  recallLane: string
  lockOn: string
  lockOff: string
  common: string
  rare: string
  epic: string
  hudLevel: string
  hudBattle: string
  hudForce: string
  hudField: string
  hudVs: string
  phaseTooFar: string
  hudNeutral: string
  statusWon: string
  statusLost: string
  statusFieldWon: string
  statusFieldLost: string
  minimap: string
  speed: string
  pause: string
  mute: string
  sound: string
  langLabel: string
  galaxyLabel: string
  galaxyWide: string
  fieldThis: string
  tabLoadout: string
  tabGalaxy: string
  home: string
  startBattle: string
  viewGalaxy: string
  nextBattlefield: string
  fieldBalanced: string
  fieldUnbalanced: string
  fieldLarge: string
  fieldNone: string
  planets: string
  battleNo: (n: number) => string
  noBattles: string
  resultWon: string
  resultLost: string
  resultAbandoned: string
  records: string
  recordsCount: (n: number) => string
  recordsEmpty: string
  recordHint: (fought: number, total: number) => string
  codex: string
  guide: string
  codexTabItems: string
  codexTabShips: string
  codexCount: (items: number, ships: number) => string
  codexSpeed: string
  codexProd: string
  codexHp: string
  codexAtk: string
  codexInterval: string
  codexTier: string
  codexTierNote: string
  resultMissionWon: string
  resultMissionLost: string
  resultSummary: (name: string, battles: number) => string
  backHome: string
  legacyTitle: string
  legacyBody: string
  legacyOk: string
  legacyStart: string
  startKicker: string
  /** 首页标题下的题材标签 */
  startChips: readonly string[]
  startTitle: string
  startSubtitle: string
  difficulty: string
  difficultyEasy: string
  difficultyNormal: string
  difficultyHard: string
  difficultyHint: string
  startNew: string
  startContinue: string
  startNewRun: string
  startRestartTitle: string
  startRestartBody: string
  startConfirm: string
  startCancel: string
  startFoot: string
  abandon: string
  abandonTitle: string
  abandonBody: string
  abandonKeep: string
  abandonOk: string
}

const DICT: Record<Lang, Dict> = {
  zh: {
    // 商店
    supply: '补给',
    credits: '积分',
    loadout: '编队',
    offers: '货架',
    tech: '科技',
    buy: '购买',
    sold: '已售',
    reroll: '刷新',
    enterLevel: (n: number) => `进入第 ${n} 关`,
    levelTitle: (n: number) => `第 ${n} 关 · 战后补给`,
    starterTitle: '选择一个起始机型',
    techEmpty: '尚未购买道具',
    techCount: (types: number, total: number) => `科技 · ${types} 种 / ${total} 件`,
    sellHint: '出售返还',
    sell: '出售',
    close: '关闭',
    maxTier: '已达最高阶',
    refundLine: (refund: number) => `出售返还 ${refund} 积分`,
    kindRoster: '编队',
    kindOffer: '货架',
    kindTech: '科技',
    statHp: '生命成长',
    statAtk: '攻击成长',
    statSpeed: '速度成长',
    statAtkCd: '攻击间隔',
    perTier: (percent: number) => `+${percent}% / 阶`,
    priceLine: (price: number) => `${price} 积分`,
    ownedCount: (count: number) => `拥有 ×${count}`,
    tierUnitCard: (tier: string) => `机型卡 · ${tier}`,
    tierTech: (rarity: string) => `${rarity} · 科技`,
    toastFull: '槽位已满，先卖掉一个机型',
    toastMaxed: '该机型已达最高阶',
    toastTier: '只能合成同阶的卡',
    toastCredits: '积分不足',
    toastFailed: '无法购买',
    toastKeepOne: '至少保留一个机型',
    mergeAction: (tier: string) => `合并 → ${tier} 阶`,
    mergeDone: (tier: string) => `合成成功 · 已升到 ${tier} 阶`,
    moveToFront: '排到最前',
    cutLane: '断开管线',
    recallLane: '撤回管线',
    lockOn: '已锁定：刷新与换关都保留',
    lockOff: '锁定：刷新与换关都保留',
    // 稀有度
    common: '普通',
    rare: '稀有',
    epic: '史诗',
    // HUD
    hudLevel: '关卡',
    hudBattle: '场次',
    hudForce: '兵力',
    hudField: '我方',
    hudVs: '敌方',
    phaseTooFar: '距离过远，飞船无法到达',
    hudNeutral: '中立',
    statusWon: '星域肃清',
    statusLost: '母星失守',
    statusFieldWon: '战场统一',
    statusFieldLost: '战场失守',
    speed: '倍速',
    pause: '暂停',
    mute: '静音',
    sound: '音效',
    // 小地图
    minimap: '战术图',
    // 其它
    langLabel: 'EN',
    galaxyLabel: '星系',
    galaxyWide: '全图',
    fieldThis: '本场',
    tabLoadout: '整备',
    tabGalaxy: '星图',
    home: '首页',
    startBattle: '开始战斗',
    viewGalaxy: '查看星图',
    nextBattlefield: '下一战场',
    fieldBalanced: '平衡',
    fieldUnbalanced: '失衡',
    fieldLarge: '大规模',
    fieldNone: '暂无可用战场',
    planets: '颗星',
    battleNo: (n: number) => `第 ${n} 场`,
    noBattles: '未开战',
    resultWon: '通关',
    resultLost: '失守',
    resultAbandoned: '放弃',
    records: '战绩',
    recordsCount: (n: number) => `${n} 条记录`,
    recordsEmpty: '还没有战绩，完成一局星系任务后会记录在这里',
    recordHint: (fought: number, total: number) => `已参战 ${fought} / ${total} 颗行星`,
    codex: '图鉴',
    guide: '玩法',
    codexTabItems: '道具',
    codexTabShips: '星舰',
    codexCount: (items: number, ships: number) => `${items} 件道具 · ${ships} 种星舰`,
    codexSpeed: '速度',
    codexProd: '产能',
    codexHp: '生命',
    codexAtk: '攻击',
    codexInterval: '攻击间隔',
    codexTier: '阶',
    codexTierNote: '升阶只提升生命、攻击、速度与攻速；射程、射界与体型不变。',
    resultMissionWon: '星系任务完成',
    resultMissionLost: '星系任务失败',
    resultSummary: (name: string, battles: number) => `${name} · ${battles} 场`,
    backHome: '返回首页',
    legacyTitle: '旧存档无法继续',
    legacyBody: '旧版进度已失效，开始新的星系任务后会自动清除。',
    legacyOk: '知道了',
    legacyStart: '开始星系模式',
    startKicker: 'XING JI QIN LUE',
    startChips: ['肉鸽', '星图征服', '单人'],
    startTitle: '星际侵略',
    startSubtitle: '指挥舰队，占领宇宙',
    difficulty: '难度',
    difficultyEasy: '轻松',
    difficultyNormal: '标准',
    difficultyHard: '硬核',
    difficultyHint: '影响 AI 的思考速度、进攻强度和军工成长',
    startNew: '开始游戏',
    startContinue: '继续游戏',
    startNewRun: '新游戏',
    startRestartTitle: '重新开始？',
    startRestartBody: '当前星系会归档到战绩，并开始新的星系任务',
    startConfirm: '重新开始',
    startCancel: '取消',
    startFoot: '拖动星球连线出兵 · 滚轮缩放视角',
    abandon: '放弃战斗',
    abandonTitle: '放弃这场战斗？',
    abandonBody: '本场战果不会结算，进度停在上一场结束时的营地。',
    abandonKeep: '继续战斗',
    abandonOk: '放弃并回首页',
  },
  en: {
    supply: 'Supply',
    credits: 'Credits',
    loadout: 'Loadout',
    offers: 'Offers',
    tech: 'Tech',
    buy: 'Buy',
    sold: 'Sold',
    reroll: 'Reroll',
    enterLevel: (n: number) => `Enter Sector ${n}`,
    levelTitle: (n: number) => `Sector ${n} · Resupply`,
    starterTitle: 'Choose your starting ship',
    techEmpty: 'No tech purchased yet',
    techCount: (types: number, total: number) => `Tech · ${types} types / ${total} total`,
    sellHint: 'Refund',
    sell: 'Sell',
    close: 'Close',
    maxTier: 'Max tier',
    refundLine: (refund: number) => `Refunds ${refund} credits`,
    kindRoster: 'Loadout',
    kindOffer: 'Offers',
    kindTech: 'Tech',
    statHp: 'HP growth',
    statAtk: 'ATK growth',
    statSpeed: 'SPD growth',
    statAtkCd: 'Fire interval',
    perTier: (percent: number) => `+${percent}% / tier`,
    priceLine: (price: number) => `${price} credits`,
    ownedCount: (count: number) => `Owned ×${count}`,
    tierUnitCard: (tier: string) => `Ship Card · ${tier}`,
    tierTech: (rarity: string) => `${rarity} · Tech`,
    toastFull: 'Slots full — sell a ship first',
    toastMaxed: 'This ship is at max tier',
    toastTier: 'Only same-tier cards can merge',
    toastCredits: 'Not enough credits',
    toastFailed: 'Cannot buy',
    toastKeepOne: 'Keep at least one ship',
    mergeAction: (tier: string) => `Merge → Tier ${tier}`,
    mergeDone: (tier: string) => `Merged · now tier ${tier}`,
    moveToFront: 'Move to front',
    cutLane: 'Cut lane',
    recallLane: 'Recall lane',
    lockOn: 'Locked: kept across rerolls and sectors',
    lockOff: 'Lock: kept across rerolls and sectors',
    common: 'Common',
    rare: 'Rare',
    epic: 'Epic',
    hudLevel: 'SEC',
    hudBattle: 'BATTLE',
    hudForce: 'FORCE',
    hudField: 'MINE',
    hudVs: 'FOE',
    phaseTooFar: 'Too far — ships cannot reach it',
    hudNeutral: 'NEUTRAL',
    statusWon: 'SECTOR CLEAR',
    statusLost: 'HOME LOST',
    statusFieldWon: 'FIELD CLEAR',
    statusFieldLost: 'FIELD LOST',
    speed: 'Speed',
    pause: 'Pause',
    mute: 'Mute',
    sound: 'Sound',
    minimap: 'Tactical',
    langLabel: '中文',
    galaxyLabel: 'Galaxy',
    galaxyWide: 'Galaxy',
    fieldThis: 'Field',
    tabLoadout: 'Loadout',
    tabGalaxy: 'Star Map',
    home: 'Home',
    startBattle: 'Start Battle',
    viewGalaxy: 'Star Map',
    nextBattlefield: 'Next battlefield',
    fieldBalanced: 'Balanced',
    fieldUnbalanced: 'Unbalanced',
    fieldLarge: 'Large',
    fieldNone: 'No battlefield',
    planets: 'planets',
    battleNo: (n: number) => `Battle ${n}`,
    noBattles: 'No battles',
    resultWon: 'Victory',
    resultLost: 'Defeat',
    resultAbandoned: 'Abandoned',
    records: 'Records',
    recordsCount: (n: number) => `${n} runs`,
    recordsEmpty: 'No records yet — finish a galaxy run to keep it here',
    recordHint: (fought: number, total: number) => `${fought} / ${total} planets fought`,
    codex: 'Codex',
    guide: 'How to Play',
    codexTabItems: 'Items',
    codexTabShips: 'Ships',
    codexCount: (items: number, ships: number) => `${items} items · ${ships} ships`,
    codexSpeed: 'Speed',
    codexProd: 'Production',
    codexHp: 'HP',
    codexAtk: 'ATK',
    codexInterval: 'Interval',
    codexTier: 'Tier',
    codexTierNote: 'Tiers only raise HP, ATK, speed and fire rate; range, firing arc and mass stay the same.',
    resultMissionWon: 'Galaxy Secured',
    resultMissionLost: 'Galaxy Lost',
    resultSummary: (name: string, battles: number) => `${name} · ${battles} battles`,
    backHome: 'Home',
    legacyTitle: 'Old save not compatible',
    legacyBody: 'Your previous progress can no longer be loaded. It is cleared when you start a new galaxy run.',
    legacyOk: 'Got it',
    legacyStart: 'Start galaxy run',
    startKicker: 'STAR INVASION',
    startChips: ['ROGUELITE', 'STAR MAP', 'SOLO'],
    startTitle: 'Star Invasion',
    startSubtitle: 'Command your fleet. Conquer the universe.',
    difficulty: 'Difficulty',
    difficultyEasy: 'Relaxed',
    difficultyNormal: 'Standard',
    difficultyHard: 'Brutal',
    difficultyHint: 'Changes how fast and how hard the AI thinks, attacks and builds up',
    startNew: 'Start Run',
    startContinue: 'Continue Run',
    startNewRun: 'New Run',
    startRestartTitle: 'Start over?',
    startRestartBody: 'This galaxy will be archived to Records, then a new run starts',
    startConfirm: 'Start Over',
    startCancel: 'Cancel',
    startFoot: 'Drag between planets to deploy · Scroll to zoom',
    abandon: 'Give up',
    abandonTitle: 'Abandon this battle?',
    abandonBody: 'This battle will not be scored. Your run stays at the last camp.',
    abandonKeep: 'Keep Fighting',
    abandonOk: 'Give up & Home',
  },
}

const listeners = new Set<() => void>()

function readStored(): Lang {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (raw === 'zh' || raw === 'en') return raw
  } catch {
    /* ignore */
  }
  return 'zh'
}

let current: Lang = readStored()

function applyHtmlLang(): void {
  if (typeof document !== 'undefined') {
    document.documentElement.lang = current === 'zh' ? 'zh-CN' : 'en'
  }
}

applyHtmlLang()

export function getLang(): Lang {
  return current
}

export function setLang(lang: Lang): void {
  if (lang === current) return
  current = lang
  applyHtmlLang()
  try {
    localStorage.setItem(STORAGE_KEY, lang)
  } catch {
    /* ignore */
  }
  for (const listener of listeners) listener()
}

export function toggleLang(): Lang {
  setLang(current === 'zh' ? 'en' : 'zh')
  return current
}

export function onLangChange(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function t(): Dict {
  return DICT[current]
}

/** 场次文案：还没打过时显示「未开战」而不是「第 0 场」 */
export function battleLabel(count: number): string {
  return count > 0 ? DICT[current].battleNo(count) : DICT[current].noBattles
}

// ---------------------------------------------------------------- 数据文案

export function unitName(def: UnitDef): string {
  return current === 'zh' ? def.name : def.nameEn
}

export function unitShort(def: UnitDef): string {
  return current === 'zh' ? def.short : def.shortEn
}

export function unitDesc(def: UnitDef): string {
  return current === 'zh' ? def.desc : def.descEn
}

export function unitRole(def: UnitDef): string {
  return current === 'zh' ? def.role : def.roleEn
}

export function resourceName(def: ResourceDef): string {
  return current === 'zh' ? def.name : def.nameEn
}

export function resourceBonus(def: ResourceDef): string {
  return current === 'zh' ? def.bonus : def.bonusEn
}

export function itemName(def: ItemDef): string {
  return current === 'zh' ? def.name : def.nameEn
}

export function itemDesc(def: ItemDef): string {
  return current === 'zh' ? def.desc : def.descEn
}

export function rarityLabel(rarity: 'common' | 'rare' | 'epic'): string {
  return DICT[current][rarity]
}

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

export function statLabel(stat: StatKey): string {
  const label = STAT_LABEL[stat]
  return current === 'zh' ? label.zh : label.en
}
