import type { ItemDef } from './data/items'
import type { ResourceDef } from './data/resources'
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
  cutLane: string
  lockOn: string
  lockOff: string
  common: string
  rare: string
  epic: string
  hudLevel: string
  hudForce: string
  hudField: string
  hudVs: string
  statusWon: string
  statusLost: string
  minimap: string
  speed: string
  pause: string
  mute: string
  langLabel: string
  startKicker: string
  startTitle: string
  startSubtitle: string
  startNew: string
  startContinue: string
  startNewRun: string
  startRestartTitle: string
  startRestartBody: string
  startConfirm: string
  startCancel: string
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
    cutLane: '断开管线',
    lockOn: '已锁定：刷新与换关都保留',
    lockOff: '锁定：刷新与换关都保留',
    // 稀有度
    common: '普通',
    rare: '稀有',
    epic: '史诗',
    // HUD
    hudLevel: '关卡',
    hudForce: '兵力',
    hudField: '我方',
    hudVs: '敌方',
    statusWon: '星域肃清',
    statusLost: '母星失守',
    speed: '倍速',
    pause: '暂停',
    mute: '静音',
    // 小地图
    minimap: '战术图',
    // 其它
    langLabel: 'EN',
    startKicker: 'STAR SWARM',
    startTitle: '星轨虫群',
    startSubtitle: '指挥舰队，占领宇宙',
    startNew: '开始游戏',
    startContinue: '继续游戏',
    startNewRun: '新游戏',
    startRestartTitle: '重新开始？',
    startRestartBody: '当前存档会被清空',
    startConfirm: '重新开始',
    startCancel: '取消',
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
    cutLane: 'Cut lane',
    lockOn: 'Locked: kept across rerolls and sectors',
    lockOff: 'Lock: kept across rerolls and sectors',
    common: 'Common',
    rare: 'Rare',
    epic: 'Epic',
    hudLevel: 'SEC',
    hudForce: 'FORCE',
    hudField: 'MINE',
    hudVs: 'FOE',
    statusWon: 'SECTOR CLEAR',
    statusLost: 'HOME LOST',
    speed: 'Speed',
    pause: 'Pause',
    mute: 'Mute',
    minimap: 'Tactical',
    langLabel: '中文',
    startKicker: 'STAR SWARM',
    startTitle: 'StarSwarm',
    startSubtitle: 'Command your fleet. Conquer the universe.',
    startNew: 'Start Run',
    startContinue: 'Continue Run',
    startNewRun: 'New Run',
    startRestartTitle: 'Start over?',
    startRestartBody: 'Your current run will be deleted',
    startConfirm: 'Start Over',
    startCancel: 'Cancel',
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
