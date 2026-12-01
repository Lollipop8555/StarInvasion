import type { UnitTypeId } from '../sim/types'
import { STAT_GLYPH, UNIT_GLYPH } from '../view/palette'

const NS = 'http://www.w3.org/2000/svg'

/** 把已有图标的形状换成另一种机型（用于复用节点） */
export function setGlyph(svg: SVGSVGElement, typeId: UnitTypeId): void {
  const path = svg.querySelector('path')
  if (!path) return

  path.setAttribute('d', UNIT_GLYPH[typeId] ?? '')

  path.setAttribute('fill', 'currentColor')
  path.removeAttribute('fill-rule')
  path.removeAttribute('stroke')
  path.removeAttribute('stroke-width')
}

/** 与飞船纹理同形的几何图标（24×24，朝 +X） */
export function unitGlyph(typeId: UnitTypeId): SVGSVGElement {
  const svg = document.createElementNS(NS, 'svg')
  svg.setAttribute('viewBox', '0 0 24 24')
  svg.setAttribute('aria-hidden', 'true')

  const path = document.createElementNS(NS, 'path')
  svg.append(path)
  setGlyph(svg, typeId)

  return svg
}

/** 属性/关键词图标（道具卡用） */
export function statGlyph(key: string): SVGSVGElement {
  const svg = document.createElementNS(NS, 'svg')
  svg.setAttribute('viewBox', '0 0 24 24')
  svg.setAttribute('aria-hidden', 'true')

  const path = document.createElementNS(NS, 'path')
  const def = STAT_GLYPH[key] ?? STAT_GLYPH.keyword!
  path.setAttribute('d', def.d)

  if (def.outline) {
    path.setAttribute('fill', 'none')
    path.setAttribute('stroke', 'currentColor')
    path.setAttribute('stroke-width', '2')
  } else {
    path.setAttribute('fill', 'currentColor')
  }

  svg.append(path)
  return svg
}
