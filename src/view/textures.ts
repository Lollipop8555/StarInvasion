import Phaser from 'phaser'
import { shapeParts } from './shapes'
import type { Point } from './rounded'

/** 所有程序化纹理的 key。朝 +X 方向绘制，飞船用 setRotation 对齐航向。 */
export const TEX = {
  scout: 'unit-scout',
  guard: 'unit-guard',
  striker: 'unit-striker',
  drone: 'unit-drone',
  droneChild: 'unit-drone-child',
  colony: 'unit-colony',
  jammer: 'unit-jammer',
  lancer: 'unit-lancer',
  bastion: 'unit-bastion',
  wraith: 'unit-wraith',
  salvager: 'unit-salvager',
  warden: 'unit-warden',
  arc: 'unit-arc',
  spark: 'fx-spark',
} as const

export type TexKey = (typeof TEX)[keyof typeof TEX]

const S = 34
const WHITE = 0xffffff
/** 描边用 60% 灰：tint 后自然变成"同色系更深一档"，形成手绘感的轮廓 */
const EDGE = 0xc4c4c4
const MAP = S / 24

function pathFromPoints(g: Phaser.GameObjects.Graphics, points: ReadonlyArray<Point>): void {
  g.beginPath()
  points.forEach(([x, y], i) => {
    if (i === 0) g.moveTo(x, y)
    else g.lineTo(x, y)
  })
  g.closePath()
}

/** 把 shapes.ts 的统一形状画成 Phaser 纹理，和 DOM 图标共用同一份轮廓。 */
function drawShape(g: Phaser.GameObjects.Graphics, shapeId: string): void {
  const map = ([x, y]: Point): Point => [S / 2 + (x - 12) * MAP, S / 2 + (y - 12) * MAP]

  for (const part of shapeParts(shapeId)) {
    switch (part.kind) {
      case 'fill': {
        const points = part.points.map(map)
        g.fillStyle(WHITE, 1)
        g.lineStyle(1.2, EDGE, 1)
        pathFromPoints(g, points)
        g.fillPath()
        g.strokePath()
        break
      }
      case 'circleFill': {
        const [cx, cy] = map([part.cx, part.cy])
        g.fillStyle(WHITE, 1)
        g.lineStyle(1.2, EDGE, 1)
        g.fillCircle(cx, cy, part.r * MAP)
        g.strokeCircle(cx, cy, part.r * MAP)
        break
      }
      case 'line': {
        g.lineStyle(part.width * MAP, EDGE, 1)
        const points = part.points.map(map) as Point[]
        g.beginPath()
        points.forEach(([x, y], i) => (i === 0 ? g.moveTo(x, y) : g.lineTo(x, y)))
        g.strokePath()
        break
      }
      case 'circleStroke': {
        const [cx, cy] = map([part.cx, part.cy])
        g.lineStyle(part.width * MAP, EDGE, 1)
        g.strokeCircle(cx, cy, part.r * MAP)
        break
      }
      case 'raw':
        // 图标包路径只用于 DOM 图标（商店/图鉴），不参与飞船纹理烘焙
        break
    }
  }
}

export function bakeTextures(scene: Phaser.Scene): void {
  const g = scene.make.graphics({ x: 0, y: 0 })

  const bake = (key: string, width: number, height: number, draw: () => void): void => {
    g.clear()
    draw()
    g.generateTexture(key, width, height)
  }

  const bakeShip = (key: string, shapeId: string): void => {
    bake(key, S, S, () => drawShape(g, shapeId))
  }

  bakeShip(TEX.scout, 'ship-scout')
  bakeShip(TEX.guard, 'ship-guard')
  bakeShip(TEX.striker, 'ship-striker')
  bakeShip(TEX.drone, 'ship-drone')
  bakeShip(TEX.colony, 'ship-colony')
  bakeShip(TEX.jammer, 'ship-jammer')
  bakeShip(TEX.lancer, 'ship-lancer')
  bakeShip(TEX.bastion, 'ship-bastion')
  bakeShip(TEX.wraith, 'ship-wraith')
  bakeShip(TEX.salvager, 'ship-salvager')
  bakeShip(TEX.warden, 'ship-warden')
  bakeShip(TEX.arc, 'ship-arc')

  // 蜂群子体：与母舰同语言的小圆舱
  bakeShip(TEX.droneChild, 'ship-droneChild')

  // 粒子火花：2px 点
  bake(TEX.spark, 6, 6, () => {
    g.fillStyle(WHITE, 1)
    g.fillCircle(3, 3, 2)
  })

  g.destroy()
}
