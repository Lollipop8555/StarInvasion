import Phaser from 'phaser'

export interface Star {
  x: number
  y: number
  r: number
  alpha: number
  speed: number
  phase: number
  color: number
}

/** 夜色星点：以暖白为主，少量极淡的蓝，保持黑底干净 */
const STAR_COLORS = [0xf6f2ea, 0xf6f2ea, 0xbfe3f2, 0xd6d2c8]

export function makeStars(count: number, width: number, height: number): Star[] {
  const stars: Star[] = []
  for (let i = 0; i < count; i++) {
    const big = Math.random() < 0.12
    stars.push({
      x: Math.random() * width,
      y: Math.random() * height,
      r: big ? 1.4 + Math.random() * 0.8 : 0.6 + Math.random() * 0.8,
      alpha: big ? 0.45 + Math.random() * 0.35 : 0.18 + Math.random() * 0.34,
      speed: 0.6 + Math.random() * 1.6,
      phase: Math.random() * Math.PI * 2,
      color: STAR_COLORS[Math.floor(Math.random() * STAR_COLORS.length)] as number,
    })
  }
  return stars
}

/** 远景微星：数量按面积铺，作为一层很淡的底噪，不闪。size 用来补偿战场缩放 */
export function makeDust(
  width: number,
  height: number,
  size = 1,
  originX = 0,
  originY = 0,
): Star[] {
  const count = Math.round((width * height) / 8000)
  const dust: Star[] = []
  for (let i = 0; i < count; i++) {
    dust.push({
      x: originX + Math.random() * width,
      y: originY + Math.random() * height,
      r: (0.4 + Math.random() * 0.6) * size,
      alpha: 0.08 + Math.random() * 0.16,
      speed: 0,
      phase: 0,
      color: STAR_COLORS[Math.floor(Math.random() * STAR_COLORS.length)] as number,
    })
  }
  return dust
}

/** 远景微星只画一次，之后跟着相机走，不参与每帧重绘 */
export function drawDust(
  g: Phaser.GameObjects.Graphics,
  stars: readonly Star[],
): void {
  g.clear()
  for (const star of stars) {
    g.fillStyle(star.color, star.alpha)
    g.fillCircle(star.x, star.y, star.r)
  }
}

/** 每帧重绘，用正弦做出闪烁 */
export function drawStars(
  g: Phaser.GameObjects.Graphics,
  stars: readonly Star[],
  time: number,
): void {
  g.clear()
  for (const star of stars) {
    const pulse = 0.55 + 0.45 * Math.sin(time * star.speed + star.phase)
    g.fillStyle(star.color, star.alpha * pulse)
    g.fillCircle(star.x, star.y, star.r)
  }
}
