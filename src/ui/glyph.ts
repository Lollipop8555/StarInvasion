import type { UnitTypeId } from '../sim/types'
import { shapeSvgParts } from '../view/shapes'

const NS = 'http://www.w3.org/2000/svg'

function paint(svg: SVGSVGElement, shapeId: string): void {
  svg.replaceChildren()
  for (const part of shapeSvgParts(shapeId)) {
    const path = document.createElementNS(NS, 'path')
    path.setAttribute('d', part.d)
    if (part.filled) {
      path.setAttribute('fill', 'currentColor')
    } else {
      path.setAttribute('fill', 'none')
      path.setAttribute('stroke', 'currentColor')
      path.setAttribute('stroke-width', String(part.width))
      path.setAttribute('stroke-linecap', 'round')
      path.setAttribute('stroke-linejoin', 'round')
    }
    svg.append(path)
  }
}

/** 把已有图标换成另一种机型（用于复用节点） */
export function setGlyph(svg: SVGSVGElement, typeId: UnitTypeId): void {
  paint(svg, `ship-${typeId}`)
}

function glyph(shapeId: string): SVGSVGElement {
  const svg = document.createElementNS(NS, 'svg')
  svg.setAttribute('viewBox', '0 0 24 24')
  svg.setAttribute('aria-hidden', 'true')
  paint(svg, shapeId)
  return svg
}

/** 与游戏内飞船纹理同形的商店/图鉴图标（24×24，朝 +X） */
export function unitGlyph(typeId: UnitTypeId): SVGSVGElement {
  return glyph(`ship-${typeId}`)
}

/** 道具图标：按道具 id 取形状，不再按主属性复用同一图形 */
export function itemGlyph(itemId: string): SVGSVGElement {
  return glyph(`item-${itemId}`)
}

/** 属性/关键词图标（图鉴属性 chip 用） */
export function statGlyph(key: string): SVGSVGElement {
  return glyph(`stat-${key}`)
}
