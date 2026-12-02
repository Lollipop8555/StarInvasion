import { boundsOf, roundPolygon } from './rounded'
import type { Point } from './rounded'
import { ITEM_ICON, LUCIDE_ICONS } from './itemIcons'

/**
 * 图标形状的唯一数据源。
 *
 * 这版不再用“多边形 + 小圆角”凑形：所有轮廓都由圆、胶囊、圆头矩形、
 * 圆弧带或螺旋线采样而成，从几何上保证没有尖角，也不会在缩小后扭曲。
 * 24×24 归一坐标，以 (12,12) 为中心，飞船朝 +X。
 */

export type ShapePart =
  | { kind: 'fill'; points: Point[] }
  | { kind: 'circleFill'; cx: number; cy: number; r: number }
  | { kind: 'line'; points: Point[]; width: number }
  | { kind: 'circleStroke'; cx: number; cy: number; r: number; width: number }
  /** 原样透传的 SVG path（图标包来源），不做几何归一化 */
  | { kind: 'raw'; d: string; width: number }

export interface ShapeDef {
  parts: ShapePart[]
  box?: number
}

const SHIP_BOX = 17.5
const STROKE = 2

// ---------------------------------------------------------------- 平滑曲线采样

function capsulePoints(x1: number, y1: number, x2: number, y2: number, r: number, steps = 14): Point[] {
  const a = Math.atan2(y2 - y1, x2 - x1)
  const px = -Math.sin(a) * r
  const py = Math.cos(a) * r
  const pts: Point[] = [[x1 + px, y1 + py], [x2 + px, y2 + py]]

  for (let i = 1; i <= steps; i++) {
    const angle = a + Math.PI / 2 - (Math.PI * i) / steps
    pts.push([x2 + Math.cos(angle) * r, y2 + Math.sin(angle) * r])
  }
  pts.push([x1 - px, y1 - py])
  for (let i = 1; i <= steps; i++) {
    const angle = a - Math.PI / 2 - (Math.PI * i) / steps
    pts.push([x1 + Math.cos(angle) * r, y1 + Math.sin(angle) * r])
  }
  return pts
}

/** 圆头圆弧带：用于护盾拱形，两端也是半圆。 */
function arcBandPoints(
  cx: number,
  cy: number,
  outer: number,
  inner: number,
  start: number,
  end: number,
  steps = 20,
): Point[] {
  const mid = (outer + inner) / 2
  const cap = (outer - inner) / 2
  const pts: Point[] = []

  for (let i = 0; i <= steps; i++) {
    const angle = start + ((end - start) * i) / steps
    pts.push([cx + Math.cos(angle) * outer, cy + Math.sin(angle) * outer])
  }
  const capSteps = 8
  const ecx = cx + Math.cos(end) * mid
  const ecy = cy + Math.sin(end) * mid
  for (let i = 1; i <= capSteps; i++) {
    const angle = end + (Math.PI * i) / capSteps
    pts.push([ecx + Math.cos(angle) * cap, ecy + Math.sin(angle) * cap])
  }
  for (let i = 0; i <= steps; i++) {
    const angle = end + ((start - end) * i) / steps
    pts.push([cx + Math.cos(angle) * inner, cy + Math.sin(angle) * inner])
  }
  const scx = cx + Math.cos(start) * mid
  const scy = cy + Math.sin(start) * mid
  for (let i = 1; i <= capSteps; i++) {
    const angle = start + Math.PI + (Math.PI * i) / capSteps
    pts.push([scx + Math.cos(angle) * cap, scy + Math.sin(angle) * cap])
  }
  return pts
}

function parts(box: number, ...items: ShapePart[]): ShapeDef {
  return { parts: items, box }
}

// ---------------------------------------------------------------- 星舰

const SHIPS: Record<string, ShapeDef> = {
  // 游骑：细长圆头机身 + 两片独立尾鳍，侦察艇的轻快轮廓。
  'ship-scout': parts(SHIP_BOX,
    { kind: 'fill', points: roundPolygon([[21, 12], [14, 9], [6, 12], [14, 15]], 2) },
    { kind: 'fill', points: roundPolygon([[13, 10], [5, 4], [8, 10]], 1.6) },
    { kind: 'fill', points: roundPolygon([[13, 14], [8, 14], [5, 20]], 1.6) },
  ),

  // 铁壁：扁平化星战驱逐舰——宽楔舰体 + 双后部引擎舱。
  'ship-guard': parts(SHIP_BOX,
    { kind: 'fill', points: roundPolygon([[21, 12], [6, 4], [4, 9], [4, 15], [6, 20], [14, 16]], 2.8) },
    { kind: 'fill', points: capsulePoints(7, 7.5, 4, 7.5, 1.6) },
    { kind: 'fill', points: capsulePoints(7, 16.5, 4, 16.5, 1.6) },
  ),

  // 烈焰：扁平化 X 翼战机——中央机身 + 四片后掠机翼。
  'ship-striker': parts(SHIP_BOX,
    { kind: 'fill', points: capsulePoints(7, 12, 21, 12, 2.2) },
    { kind: 'fill', points: roundPolygon([[14, 10], [9, 3], [5, 3], [10, 11]], 1.6) },
    { kind: 'fill', points: roundPolygon([[14, 14], [9, 21], [5, 21], [10, 13]], 1.6) },
    { kind: 'fill', points: roundPolygon([[9, 11], [5, 7], [3, 8], [8, 12]], 1.4) },
    { kind: 'fill', points: roundPolygon([[9, 13], [5, 17], [3, 16], [8, 12]], 1.4) },
  ),

  // 蜂群：三角形母舰 + 三枚圆形蜂舱，对应分裂定位。
  'ship-drone': parts(SHIP_BOX,
    { kind: 'fill', points: roundPolygon([[20, 12], [9, 6], [6, 12], [9, 18]], 2.2) },
    { kind: 'circleFill', cx: 7, cy: 6, r: 2.6 },
    { kind: 'circleFill', cx: 7, cy: 18, r: 2.6 },
    { kind: 'circleFill', cx: 4, cy: 12, r: 2.6 },
  ),

  // 殖民：扁平化运输舰——上下货舱与中央机舱融合成一个连续舰体。
  'ship-colony': parts(SHIP_BOX,
    { kind: 'fill', points: capsulePoints(7, 12, 21, 12, 3.4) },
    { kind: 'fill', points: capsulePoints(6, 8, 15, 8, 2.6) },
    { kind: 'fill', points: capsulePoints(6, 16, 15, 16, 2.6) },
  ),

  // 干扰：扁平化拦截舰——双弧翼 + 中央指挥脊，舰首圆头闭合。
  'ship-jammer': parts(SHIP_BOX,
    { kind: 'fill', points: roundPolygon([
      [21, 12],
      [16, 7],
      [6, 3],
      [4, 6],
      [10, 11],
      [12, 12],
      [10, 13],
      [4, 18],
      [6, 21],
      [16, 17],
    ], 1.8) },
    { kind: 'fill', points: capsulePoints(9, 12, 18, 12, 2) },
  ),

  // 穿刺：三平行枪轨 + 后掠尾翼，细长但和游骑的双尾鳍完全不同。
  'ship-lancer': parts(SHIP_BOX,
    { kind: 'fill', points: capsulePoints(8, 12, 21, 12, 1.9) },
    { kind: 'fill', points: capsulePoints(10, 8, 18, 8, 1.3) },
    { kind: 'fill', points: capsulePoints(10, 16, 18, 16, 1.3) },
    { kind: 'fill', points: roundPolygon([[11, 12], [5, 6], [3, 7], [7, 12], [3, 17], [5, 18]], 1.6) },
  ),

  // 堡垒：厚重炮舰舰体 + 双主炮 + 侧装甲块，方硬但全圆头。
  'ship-bastion': parts(SHIP_BOX,
    { kind: 'fill', points: roundPolygon([[17, 12], [14, 7], [7, 7], [5, 10], [5, 14], [7, 17], [14, 17]], 2.2) },
    { kind: 'fill', points: capsulePoints(15, 9, 22, 9, 1.3) },
    { kind: 'fill', points: capsulePoints(15, 15, 22, 15, 1.3) },
    { kind: 'fill', points: roundPolygon([[9, 7], [6, 4], [4, 6], [7, 9]], 1.4) },
    { kind: 'fill', points: roundPolygon([[9, 17], [6, 20], [4, 18], [7, 15]], 1.4) },
  ),

  // 幽影：蝠翼掠袭机，中央尖舱 + 两片宽后掠翼，和 X 翼的四片直翼不同。
  'ship-wraith': parts(SHIP_BOX,
    { kind: 'fill', points: roundPolygon([[20, 12], [10, 6], [5, 8], [12, 12]], 1.8) },
    { kind: 'fill', points: roundPolygon([[20, 12], [10, 18], [5, 16], [12, 12]], 1.8) },
    { kind: 'fill', points: roundPolygon([[18, 12], [12, 9], [8, 12], [12, 15]], 1.8) },
  ),

  // 回收：工程拖船舰体 + 前方双机械爪，维修定位一眼可辨。
  'ship-salvager': parts(SHIP_BOX,
    { kind: 'fill', points: roundPolygon([[18, 12], [13, 8], [7, 8], [5, 12], [7, 16], [13, 16]], 2) },
    { kind: 'fill', points: capsulePoints(12, 9, 18, 5, 1.5) },
    { kind: 'fill', points: capsulePoints(12, 15, 18, 19, 1.5) },
    { kind: 'fill', points: roundPolygon([[18, 5], [21, 4], [20, 7], [17, 7]], 1.2) },
    { kind: 'fill', points: roundPolygon([[18, 19], [21, 20], [20, 17], [17, 17]], 1.2) },
  ),

  // 翼卫：向前张开的双翼叉架 + 后部横梁，护航编队形态。
  'ship-warden': parts(SHIP_BOX,
    { kind: 'fill', points: capsulePoints(8, 7, 20, 9.5, 1.8) },
    { kind: 'fill', points: capsulePoints(8, 17, 20, 14.5, 1.8) },
    { kind: 'fill', points: capsulePoints(7, 7, 7, 17, 1.8) },
  ),

  // 弧光：圆头三角炮体 + 四根细速射管，和堡垒的粗双炮完全不同。
  'ship-arc': parts(SHIP_BOX,
    { kind: 'fill', points: roundPolygon([[18, 12], [13, 6.5], [5, 8], [4, 12], [5, 16], [13, 17.5]], 2.4) },
    { kind: 'fill', points: capsulePoints(13, 9, 22, 9, 0.8) },
    { kind: 'fill', points: capsulePoints(13, 11, 22, 11, 0.8) },
    { kind: 'fill', points: capsulePoints(13, 13, 22, 13, 0.8) },
    { kind: 'fill', points: capsulePoints(13, 15, 22, 15, 0.8) },
  ),

  // 蜂群子体：分裂产物，必须一眼看出比母体小，
  // 纯实心圆面积感强，尺寸要压到母体的一半左右
  'ship-droneChild': {
    parts: [{ kind: 'circleFill', cx: 12, cy: 12, r: 6 }],
    box: 7,
  },
}

// ---------------------------------------------------------------- 道具

/**
 * 道具图标改为直接用图标包（lucide-static，ISC）的 24×24 描边路径。
 * 统一 stroke-width = 2、圆头端点，和原有 stat 图标同一套线语言。
 */
const ITEMS: Record<string, ShapeDef> = {}
for (const [itemId, iconName] of Object.entries(ITEM_ICON)) {
  const paths = LUCIDE_ICONS[iconName]
  if (!paths || paths.length === 0) continue
  ITEMS[`item-${itemId}`] = {
    box: 24,
    parts: paths.map((d) => ({ kind: 'raw' as const, d, width: STROKE })),
  }
}

// ---------------------------------------------------------------- 属性 chip

// ---------------------------------------------------------------- 属性 chip

const STATS: Record<string, ShapeDef> = {
  'stat-hp': parts(16,
    { kind: 'fill', points: capsulePoints(12, 5, 12, 19, 2.2) },
    { kind: 'fill', points: capsulePoints(5, 12, 19, 12, 2.2) },
  ),
  'stat-atk': parts(16,
    { kind: 'line', points: [[5, 5], [19, 12], [5, 19]], width: 2.6 },
  ),
  'stat-speed': parts(16,
    { kind: 'line', points: [[5, 7], [17, 7]], width: 2.4 },
    { kind: 'line', points: [[7, 12], [19, 12]], width: 2.4 },
    { kind: 'line', points: [[5, 17], [17, 17]], width: 2.4 },
  ),
  'stat-atkCd': parts(16,
    { kind: 'circleStroke', cx: 12, cy: 12, r: 7.5, width: 2.2 },
    { kind: 'line', points: [[12, 12], [12, 7]], width: 2.2 },
    { kind: 'line', points: [[12, 12], [16, 14]], width: 2.2 },
    { kind: 'circleFill', cx: 12, cy: 12, r: 1.6 },
  ),
  'stat-range': parts(16,
    { kind: 'line', points: [[4, 12], [18, 12]], width: 2.2 },
    { kind: 'line', points: [[14, 7], [19, 12], [14, 17]], width: 2.2 },
  ),
  'stat-prod': parts(16,
    { kind: 'line', points: [[5, 19], [5, 14]], width: 2.6 },
    { kind: 'line', points: [[11, 19], [11, 9]], width: 2.6 },
    { kind: 'line', points: [[17, 19], [17, 5]], width: 2.6 },
    { kind: 'line', points: [[4, 20], [19, 20]], width: 2.2 },
  ),
  'stat-crit': parts(16,
    { kind: 'circleStroke', cx: 12, cy: 12, r: 4.5, width: 2 },
    { kind: 'line', points: [[12, 2], [12, 5]], width: 2 },
    { kind: 'line', points: [[12, 19], [12, 22]], width: 2 },
    { kind: 'line', points: [[2, 12], [5, 12]], width: 2 },
    { kind: 'line', points: [[19, 12], [22, 12]], width: 2 },
  ),
  'stat-armor': parts(16,
    { kind: 'fill', points: arcBandPoints(12, 11, 9, 6, Math.PI, Math.PI * 2) },
    { kind: 'line', points: [[6, 17], [18, 17]], width: 2.4 },
  ),
  'stat-shield': parts(16,
    { kind: 'fill', points: arcBandPoints(12, 12, 9, 6, Math.PI, Math.PI * 2) },
  ),
  'stat-splitGen': parts(16,
    { kind: 'line', points: [[12, 6], [12, 12], [6, 17]], width: 2 },
    { kind: 'line', points: [[12, 12], [18, 17]], width: 2 },
    { kind: 'circleFill', cx: 12, cy: 5, r: 2.6 },
    { kind: 'circleFill', cx: 5, cy: 18, r: 2.6 },
    { kind: 'circleFill', cx: 19, cy: 18, r: 2.6 },
  ),
  'stat-keyword': parts(16,
    { kind: 'circleStroke', cx: 12, cy: 12, r: 4, width: 2 },
    { kind: 'line', points: [[12, 2], [12, 6]], width: 2 },
    { kind: 'line', points: [[12, 18], [12, 22]], width: 2 },
    { kind: 'line', points: [[2, 12], [6, 12]], width: 2 },
    { kind: 'line', points: [[18, 12], [22, 12]], width: 2 },
  ),
}

const SOURCES: Record<string, ShapeDef> = { ...SHIPS, ...ITEMS, ...STATS }
const CACHE = new Map<string, ShapePart[]>()

interface RawBounds {
  minX: number
  minY: number
  maxX: number
  maxY: number
}

function partBounds(part: ShapePart): RawBounds {
  if (part.kind === 'fill') {
    const b = boundsOf(part.points)
    return { minX: b.minX, minY: b.minY, maxX: b.maxX, maxY: b.maxY }
  }
  if (part.kind === 'line') {
    const b = boundsOf(part.points)
    const pad = part.width / 2
    return { minX: b.minX - pad, minY: b.minY - pad, maxX: b.maxX + pad, maxY: b.maxY + pad }
  }
  if (part.kind === 'circleFill') {
    return { minX: part.cx - part.r, minY: part.cy - part.r, maxX: part.cx + part.r, maxY: part.cy + part.r }
  }
  if (part.kind === 'raw') {
    // 图标包已按 24×24 设计，固定占满画布，归一化时保持原坐标
    return { minX: 0, minY: 0, maxX: 24, maxY: 24 }
  }
  const pad = part.width / 2
  return {
    minX: part.cx - part.r - pad,
    minY: part.cy - part.r - pad,
    maxX: part.cx + part.r + pad,
    maxY: part.cy + part.r + pad,
  }
}

function unionBounds(parts: ReadonlyArray<ShapePart>): RawBounds {
  const boxes = parts.map(partBounds)
  return {
    minX: Math.min(...boxes.map((b) => b.minX)),
    minY: Math.min(...boxes.map((b) => b.minY)),
    maxX: Math.max(...boxes.map((b) => b.maxX)),
    maxY: Math.max(...boxes.map((b) => b.maxY)),
  }
}

/** 返回已归一化到 24×24 画布、以 (12,12) 为中心的部件。 */
export function shapeParts(id: string): ShapePart[] {
  const cached = CACHE.get(id)
  if (cached) return cached

  const source = SOURCES[id]
  if (!source || source.parts.length === 0) return []

  const box = unionBounds(source.parts)
  const cx = (box.minX + box.maxX) / 2
  const cy = (box.minY + box.maxY) / 2
  const scale = (source.box ?? SHIP_BOX) / Math.max(box.maxX - box.minX, box.maxY - box.minY, 1)
  const map = ([x, y]: Point): Point => [12 + (x - cx) * scale, 12 + (y - cy) * scale]

  const parts: ShapePart[] = source.parts.map((part) => {
    switch (part.kind) {
      case 'fill':
        return { kind: 'fill', points: part.points.map(map) }
      case 'line':
        return { kind: 'line', points: part.points.map(map), width: part.width * scale }
      case 'circleFill':
        return {
          kind: 'circleFill',
          cx: 12 + (part.cx - cx) * scale,
          cy: 12 + (part.cy - cy) * scale,
          r: part.r * scale,
        }
      case 'circleStroke':
        return {
          kind: 'circleStroke',
          cx: 12 + (part.cx - cx) * scale,
          cy: 12 + (part.cy - cy) * scale,
          r: part.r * scale,
          width: part.width * scale,
        }
      case 'raw':
        return part
    }
  })

  CACHE.set(id, parts)
  return parts
}

export interface SvgShapePart {
  d: string
  filled: boolean
  width: number
}

const fmt = (n: number): string => n.toFixed(2)

function polylineD(points: ReadonlyArray<Point>, close: boolean): string {
  const d = points.map(([x, y], i) => `${i === 0 ? 'M' : 'L'}${fmt(x)} ${fmt(y)}`).join(' ')
  return close ? `${d} Z` : d
}

function circleD(cx: number, cy: number, r: number): string {
  return `M${fmt(cx - r)} ${fmt(cy)} A${fmt(r)} ${fmt(r)} 0 1 0 ${fmt(cx + r)} ${fmt(cy)} A${fmt(r)} ${fmt(r)} 0 1 0 ${fmt(cx - r)} ${fmt(cy)} Z`
}

/** 供 DOM SVG 使用：每个部件一条 path，填充或描边由 filled 标记。 */
export function shapeSvgParts(id: string): SvgShapePart[] {
  return shapeParts(id).map((part) => {
    switch (part.kind) {
      case 'fill':
        return { d: polylineD(part.points, true), filled: true, width: 0 }
      case 'circleFill':
        return { d: circleD(part.cx, part.cy, part.r), filled: true, width: 0 }
      case 'line':
        return { d: polylineD(part.points, false), filled: false, width: part.width }
      case 'circleStroke':
        return { d: circleD(part.cx, part.cy, part.r), filled: false, width: part.width }
      case 'raw':
        return { d: part.d, filled: false, width: part.width }
    }
  })
}

/** 供星图 Canvas 使用：在 (x,y) 中心绘制 size×size 的形状。 */
export function drawShapeOnCanvas(
  ctx: CanvasRenderingContext2D,
  id: string,
  x: number,
  y: number,
  size: number,
  color: string,
): void {
  if (typeof Path2D === 'undefined') return

  ctx.save()
  ctx.translate(x, y)
  ctx.scale(size / 24, size / 24)
  ctx.fillStyle = color
  ctx.strokeStyle = color
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'

  for (const part of shapeParts(id)) {
    if (part.kind === 'raw') {
      const path = new Path2D(part.d)
      ctx.lineWidth = part.width
      ctx.stroke(path)
      continue
    }
    if (part.kind === 'circleFill' || part.kind === 'circleStroke') {
      const path = new Path2D()
      path.arc(part.cx, part.cy, part.r, 0, Math.PI * 2)
      if (part.kind === 'circleFill') ctx.fill(path)
      else {
        ctx.lineWidth = part.width
        ctx.stroke(path)
      }
      continue
    }

    const path = new Path2D()
    if (part.kind === 'fill') {
      part.points.forEach(([px, py], i) => (i === 0 ? path.moveTo(px, py) : path.lineTo(px, py)))
      path.closePath()
      ctx.fill(path)
    } else {
      part.points.forEach(([px, py], i) => (i === 0 ? path.moveTo(px, py) : path.lineTo(px, py)))
      ctx.lineWidth = part.width
      ctx.stroke(path)
    }
  }

  ctx.restore()
}
