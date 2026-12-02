/**
 * 生成道具图标数据：src/view/itemIcons.ts
 *
 * 用法：npm run icons
 *
 * 图标来自 lucide-static（ISC 许可），统一使用它的 24×24 描边路径、stroke-width 2、
 * 圆头端点，和项目原有的 stat 图标是同一套线语言。
 * 道具按「主属性」从候选池里轮转取图标，保证同类道具不会全挤在同一张图上。
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { ITEMS } from '../src/data/items'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const NODES_PATH = path.join(root, 'node_modules/lucide-static/icon-nodes.json')

type LucideNode = [string, Record<string, string | number>]
type LucideMap = Record<string, LucideNode[]>

const nodes: LucideMap = JSON.parse(fs.readFileSync(NODES_PATH, 'utf8'))

/** 属性 → 候选图标；池子越深，同类道具的图标重复越少 */
const POOLS: Record<string, string[]> = {
  hp: ['heart', 'heart-pulse', 'activity', 'syringe', 'pill', 'stethoscope', 'cross', 'hand-heart', 'heart-handshake', 'bandage', 'shield-plus'],
  atk: ['sword', 'swords', 'axe', 'hammer', 'trending-up', 'chevron-up', 'flame', 'pickaxe'],
  atkCd: ['zap', 'timer', 'clock', 'gauge', 'fast-forward', 'repeat', 'audio-lines', 'rotate-cw'],
  speed: ['wind', 'rabbit', 'navigation', 'move-right', 'chevrons-right', 'footprints', 'orbit', 'rocket'],
  range: ['crosshair', 'binoculars', 'telescope', 'radar', 'scan', 'focus', 'expand', 'tally-4'],
  prod: ['factory', 'cog', 'boxes', 'package', 'container', 'anvil', 'workflow', 'layers'],
  crit: ['target', 'sparkles', 'star', 'flame', 'diamond', 'focus', 'sparkle', 'zap'],
  armor: ['shield', 'hard-hat', 'brick-wall', 'hexagon', 'box', 'blocks', 'shield-half', 'square-stack'],
  shield: ['shield-check', 'shield-plus', 'circle-dashed', 'wifi', 'radar', 'orbit', 'hexagon', 'scan-line'],
  splitGen: ['split', 'git-branch', 'share-2', 'network', 'copy', 'grid-3x3', 'maximize-2', 'rows-3'],
  pierce: ['arrow-up-right', 'thermometer', 'funnel', 'chevrons-up', 'move-up-right', 'sword', 'crosshair', 'arrow-big-up'],
  splash: ['bomb', 'radiation', 'sparkles', 'circle-dot-dashed', 'disc-3', 'radius', 'chart-scatter', 'focus'],
  slow: ['snail', 'hourglass', 'anchor', 'snowflake', 'timer-off', 'gauge', 'turtle', 'move-horizontal'],
  disable: ['power-off', 'plug-zap', 'unplug', 'ban', 'wifi-off', 'battery-low', 'circle-slash', 'zap-off'],
  capture: ['flag', 'map-pin', 'landmark', 'tent', 'signpost', 'milestone', 'flag-triangle-right', 'goal'],
  keyword: ['link', 'shuffle', 'magnet', 'infinity', 'workflow', 'share-2', 'git-merge', 'atom'],
}

for (const [stat, list] of Object.entries(POOLS)) {
  const missing = list.filter((name) => !nodes[name])
  if (missing.length > 0) console.warn(`[warn] ${stat} 候选图标不存在，已跳过: ${missing.join(', ')}`)
  POOLS[stat] = list.filter((name) => nodes[name])
}

/** 把 lucide 的图元转成一条 SVG path，统一成纯描边 */
function toPath([tag, attrs]: LucideNode): string | null {
  if (tag === 'path') return String(attrs.d)
  if (tag === 'line') return `M${attrs.x1} ${attrs.y1}L${attrs.x2} ${attrs.y2}`
  if (tag === 'circle') {
    const cx = Number(attrs.cx)
    const cy = Number(attrs.cy)
    const r = Number(attrs.r)
    return `M${cx - r} ${cy}A${r} ${r} 0 1 0 ${cx + r} ${cy}A${r} ${r} 0 1 0 ${cx - r} ${cy}Z`
  }
  if (tag === 'rect') {
    const x = Number(attrs.x)
    const y = Number(attrs.y)
    const w = Number(attrs.width)
    const h = Number(attrs.height)
    const r = Number(attrs.rx ?? 0)
    if (!r) return `M${x} ${y}h${w}v${h}h${-w}Z`
    return (
      `M${x + r} ${y}h${w - 2 * r}a${r} ${r} 0 0 1 ${r} ${r}v${h - 2 * r}` +
      `a${r} ${r} 0 0 1 ${-r} ${r}h${-(w - 2 * r)}a${r} ${r} 0 0 1 ${-r} ${-r}` +
      `v${-(h - 2 * r)}a${r} ${r} 0 0 1 ${r} ${-r}Z`
    )
  }
  if (tag === 'polyline' || tag === 'polygon') {
    const nums = String(attrs.points).trim().split(/[\s,]+/).map(Number)
    let d = `M${nums[0]} ${nums[1]}`
    for (let i = 2; i < nums.length; i += 2) d += `L${nums[i]} ${nums[i + 1]}`
    return tag === 'polygon' ? `${d}Z` : d
  }
  return null
}

const used: Record<string, number> = {}
const iconByItem: Record<string, string> = {}
const icons: Record<string, string[]> = {}

for (const item of ITEMS) {
  const stat: string = item.keyword ? 'keyword' : (item.effects[0]?.stat ?? 'atk')
  const pool = POOLS[stat] ?? POOLS.atk!
  const index = used[stat] ?? 0
  used[stat] = index + 1
  const iconName = pool[index % pool.length] as string
  iconByItem[item.id] = iconName
  if (!icons[iconName]) {
    icons[iconName] = (nodes[iconName] ?? []).map(toPath).filter((d): d is string => !!d)
  }
}

const banner = `/**
 * 道具图标：来自 lucide-static（ISC 许可），24×24 描边风格。
 * 由 scripts/gen-item-icons.ts 生成，请勿手改；改动请跑 npm run icons。
 */`

const out = `${banner}

export const LUCIDE_ICONS: Record<string, readonly string[]> = ${JSON.stringify(icons, null, 2)}

/** 道具 id → 图标名 */
export const ITEM_ICON: Record<string, string> = ${JSON.stringify(iconByItem, null, 2)}
`

fs.writeFileSync(path.join(root, 'src/view/itemIcons.ts'), out)
console.log(`生成完成：${ITEMS.length} 件道具 → ${Object.keys(icons).length} 个图标`)
