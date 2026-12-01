import Phaser from 'phaser'
import { roundedOutline } from './rounded'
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
  spark: 'fx-spark',
} as const

export type TexKey = (typeof TEX)[keyof typeof TEX]

const S = 34
const WHITE = 0xffffff
/** 描边用 60% 灰：tint 后自然变成"同色系更深一档"，形成手绘感的轮廓 */
const EDGE = 0xc4c4c4

function pathFromOutline(g: Phaser.GameObjects.Graphics, points: ReadonlyArray<Point>): void {
  g.beginPath()
  points.forEach(([x, y], i) => {
    if (i === 0) g.moveTo(x, y)
    else g.lineTo(x, y)
  })
  g.closePath()
}

function hexagon(cx: number, cy: number, r: number): Point[] {
  const points: Point[] = []
  for (let i = 0; i < 6; i++) {
    const angle = (Math.PI / 3) * i
    points.push([cx + Math.cos(angle) * r, cy + Math.sin(angle) * r])
  }
  return points
}

export function bakeTextures(scene: Phaser.Scene): void {
  const g = scene.make.graphics({ x: 0, y: 0 })

  const bake = (key: string, width: number, height: number, draw: () => void): void => {
    g.clear()
    draw()
    g.generateTexture(key, width, height)
  }

  const fillShape = (points: ReadonlyArray<Point>, radius: number): void => {
    g.fillStyle(WHITE, 1)
    g.lineStyle(1.2, EDGE, 1)
    pathFromOutline(g, roundedOutline(points, radius))
    g.fillPath()
    g.strokePath()
  }

  // 游骑：圆角飞镖
  bake(TEX.scout, S, S, () => {
    fillShape(
      [
        [32, 17],
        [5, 7],
        [11, 17],
        [5, 27],
      ],
      6,
    )
  })

  // 铁壁：圆角六边形（实心）
  bake(TEX.guard, S, S, () => {
    fillShape(hexagon(17, 17, 11), 4.5)
  })

  // 歼击：圆角箭头
  bake(TEX.striker, S, S, () => {
    fillShape(
      [
        [32, 17],
        [6, 6],
        [12, 17],
        [6, 28],
      ],
      6,
    )
  })

  // 蜂群母体：六边形蜂窝（外框 + 内圈格线）
  bake(TEX.drone, S, S, () => {
    g.fillStyle(WHITE, 1)
    g.lineStyle(1.2, EDGE, 1)
    pathFromOutline(g, roundedOutline(hexagon(17, 17, 10.5), 2.5))
    g.fillPath()
    g.strokePath()

    g.lineStyle(1.2, EDGE, 1)
    pathFromOutline(g, roundedOutline(hexagon(17, 17, 5.5), 1.6))
    g.strokePath()
  })

  // 蜂群子体：更小的圆
  bake(TEX.droneChild, 18, 18, () => {
    g.fillStyle(WHITE, 1)
    g.lineStyle(1.2, EDGE, 1)
    g.fillCircle(9, 9, 3.4)
    g.strokeCircle(9, 9, 3.4)
  })

  // 殖民船：圆角方块
  bake(TEX.colony, S, S, () => {
    g.fillStyle(WHITE, 1)
    g.lineStyle(1.2, EDGE, 1)
    g.fillRoundedRect(7, 7, 20, 20, 5)
    g.strokeRoundedRect(7, 7, 20, 20, 5)
  })

  // 干扰舰：圆角菱形（实心）
  bake(TEX.jammer, S, S, () => {
    fillShape(
      [
        [28, 17],
        [17, 6],
        [6, 17],
        [17, 28],
      ],
      5,
    )
  })

  // 粒子火花：2px 点
  bake(TEX.spark, 6, 6, () => {
    g.fillStyle(WHITE, 1)
    g.fillCircle(3, 3, 2)
  })

  g.destroy()
}
