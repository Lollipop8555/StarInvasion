/** 战场取景：把一组世界坐标围成一个盒，算出"一屏装下"需要的缩放 */

export interface FramingBox {
  x: number
  y: number
  w: number
  h: number
}

/** 包围盒（世界坐标，含每颗星自己的半径） */
export function boundsOf(points: ReadonlyArray<{ x: number; y: number; r?: number }>): FramingBox {
  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  for (const point of points) {
    const r = point.r ?? 0
    if (point.x - r < minX) minX = point.x - r
    if (point.y - r < minY) minY = point.y - r
    if (point.x + r > maxX) maxX = point.x + r
    if (point.y + r > maxY) maxY = point.y + r
  }
  return { x: minX, y: minY, w: Math.max(1, maxX - minX), h: Math.max(1, maxY - minY) }
}

/**
 * 视口（CSS 像素）装下整个包围盒所需的缩放。
 * pad 是留给星球描边、标签的余量（世界像素）。
 */
export function fitZoomFor(box: FramingBox, viewWidth: number, viewHeight: number, pad: number): number {
  return Math.min(
    viewWidth / (box.w + pad * 2),
    viewHeight / (box.h + pad * 2),
  )
}
