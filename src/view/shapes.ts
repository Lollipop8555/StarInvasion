import { boundsOf, roundPolygon } from './rounded'
import type { Point } from './rounded'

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

export interface ShapeDef {
  parts: ShapePart[]
  box?: number
}

const SHIP_BOX = 17.5
const ITEM_BOX = 16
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

function roundedRectPoints(cx: number, cy: number, w: number, h: number, r: number, steps = 6): Point[] {
  const x0 = cx - w / 2
  const x1 = cx + w / 2
  const y0 = cy - h / 2
  const y1 = cy + h / 2
  const corners: Array<[number, number, number, number]> = [
    [x1 - r, y0 + r, -Math.PI / 2, 0],
    [x1 - r, y1 - r, 0, Math.PI / 2],
    [x0 + r, y1 - r, Math.PI / 2, Math.PI],
    [x0 + r, y0 + r, Math.PI, Math.PI * 1.5],
  ]
  const pts: Point[] = []
  for (const [ax, ay, from, to] of corners) {
    for (let i = 0; i <= steps; i++) {
      const angle = from + ((to - from) * i) / steps
      pts.push([ax + Math.cos(angle) * r, ay + Math.sin(angle) * r])
    }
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

function spiralPoints(
  cx: number,
  cy: number,
  fromR: number,
  toR: number,
  turns: number,
  startAngle: number,
  steps = 40,
): Point[] {
  const pts: Point[] = []
  for (let i = 0; i <= steps; i++) {
    const t = i / steps
    const r = fromR + (toR - fromR) * t
    const angle = startAngle + turns * Math.PI * 2 * t
    pts.push([cx + Math.cos(angle) * r, cy + Math.sin(angle) * r])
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

  'ship-droneChild': {
    parts: [{ kind: 'circleFill', cx: 12, cy: 12, r: 6 }],
    box: 12,
  },
}

// ---------------------------------------------------------------- 道具

const ITEMS: Record<string, ShapeDef> = {
  // 曲率引擎：圆角引擎舱 + 三道圆尾焰
  'item-warp-engine': parts(ITEM_BOX,
    { kind: 'line', points: roundedRectPoints(10, 12, 9, 10, 2.5), width: STROKE },
    { kind: 'line', points: [[15, 9], [20, 7]], width: STROKE },
    { kind: 'line', points: [[15, 12], [21, 12]], width: STROKE },
    { kind: 'line', points: [[15, 15], [20, 17]], width: STROKE },
    { kind: 'circleFill', cx: 10, cy: 12, r: 2.2 },
  ),

  // 纳米流水线：三颗圆节点串在圆头线上
  'item-nano-line': parts(ITEM_BOX,
    { kind: 'line', points: [[8, 12], [16, 12]], width: STROKE },
    { kind: 'circleStroke', cx: 5.5, cy: 12, r: 2.5, width: STROKE },
    { kind: 'circleStroke', cx: 12, cy: 12, r: 2.5, width: STROKE },
    { kind: 'circleStroke', cx: 18.5, cy: 12, r: 2.5, width: STROKE },
  ),

  // 等离子：单环 + 核心
  'item-plasma': parts(ITEM_BOX,
    { kind: 'circleStroke', cx: 12, cy: 12, r: 7, width: STROKE },
    { kind: 'circleFill', cx: 12, cy: 12, r: 2.4 },
  ),

  // 加特林：三根圆头枪管 + 圆形机匣
  'item-gatling': parts(ITEM_BOX,
    { kind: 'line', points: [[7, 8], [19, 8]], width: STROKE },
    { kind: 'line', points: [[7, 12], [17, 12]], width: STROKE },
    { kind: 'line', points: [[7, 16], [19, 16]], width: STROKE },
    { kind: 'circleFill', cx: 5, cy: 12, r: 3 },
  ),

  // 重装骨架：两个圆角框架 + 中梁
  'item-heavy-frame': parts(ITEM_BOX,
    { kind: 'line', points: roundedRectPoints(8, 12, 8, 14, 2.5), width: STROKE },
    { kind: 'line', points: roundedRectPoints(16, 12, 8, 14, 2.5), width: STROKE },
    { kind: 'line', points: [[6, 12], [18, 12]], width: STROKE },
  ),

  // 精密瞄具：圆环 + 四段圆头刻度
  'item-scope': parts(ITEM_BOX,
    { kind: 'circleStroke', cx: 12, cy: 12, r: 7, width: STROKE },
    { kind: 'line', points: [[12, 2], [12, 5]], width: STROKE },
    { kind: 'line', points: [[12, 19], [12, 22]], width: STROKE },
    { kind: 'line', points: [[2, 12], [5, 12]], width: STROKE },
    { kind: 'line', points: [[19, 12], [22, 12]], width: STROKE },
  ),

  // 偏导护盾：圆头拱形罩 + 底座 + 核心
  'item-shield-cap': parts(ITEM_BOX,
    { kind: 'fill', points: arcBandPoints(12, 12, 9, 6, Math.PI, Math.PI * 2) },
    { kind: 'line', points: [[5, 18], [19, 18]], width: STROKE },
    { kind: 'circleFill', cx: 12, cy: 13, r: 2.2 },
  ),

  // 蜂巢催化：外环 + 三枚圆点
  'item-hive-catalyst': parts(ITEM_BOX,
    { kind: 'circleStroke', cx: 12, cy: 12, r: 7, width: STROKE },
    { kind: 'circleFill', cx: 9, cy: 10, r: 1.8 },
    { kind: 'circleFill', cx: 15, cy: 10, r: 1.8 },
    { kind: 'circleFill', cx: 12, cy: 15.5, r: 1.8 },
  ),

  // 链式核心：两个相扣圆环
  'item-chain-core': parts(ITEM_BOX,
    { kind: 'circleStroke', cx: 8.5, cy: 12, r: 5, width: STROKE + 0.2 },
    { kind: 'circleStroke', cx: 15.5, cy: 12, r: 5, width: STROKE + 0.2 },
  ),

  // 混编协议：两个错位圆角舱块
  'item-mixed-protocol': parts(ITEM_BOX,
    { kind: 'line', points: roundedRectPoints(9, 10, 10, 10, 2.5), width: STROKE },
    { kind: 'line', points: roundedRectPoints(15, 14, 10, 10, 2.5), width: STROKE },
  ),

  // 引力虹吸：平滑收拢的螺旋
  'item-gravity-siphon': parts(ITEM_BOX,
    { kind: 'line', points: spiralPoints(12, 12, 8.5, 2.5, 1.25, -Math.PI / 2), width: STROKE },
  ),
}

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
