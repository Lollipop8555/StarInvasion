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

/** 马卡龙色的星点：暖白 + 淡蓝 / 淡粉 / 奶油 */
const STAR_COLORS = [0xf6f2ea, 0xbfe3f2, 0xf7c9d4, 0xf4e2a6]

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
