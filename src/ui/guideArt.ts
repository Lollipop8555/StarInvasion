import { UNIT_ORDER } from '../data/units'
import { UNIT_CSS } from '../view/palette'
import { shapeSvgParts } from '../view/shapes'

const PLAYER = '#9BD8F2'
const ENEMY = '#F7A8B8'
const NEUTRAL = '#D6D2C8'
const TEXT = '#F6F2EA'
const LINE = 'rgba(246, 242, 234, 0.42)'

const svg = (body: string): string =>
  `<svg viewBox="0 0 320 120" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">${body}</svg>`

const shapeMarkup = (shapeId: string, color: string): string =>
  shapeSvgParts(shapeId).map((part) => part.filled
    ? `<path d="${part.d}" fill="${color}" />`
    : `<path d="${part.d}" fill="none" stroke="${color}" stroke-width="${part.width}" stroke-linecap="round" stroke-linejoin="round" />`
  ).join('')

const planet = (x: number, y: number, r: number, color: string): string => `
  <circle cx="${x}" cy="${y}" r="${r}" fill="${color}" />
  <circle cx="${x}" cy="${y}" r="${r}" fill="none" stroke="rgba(0,0,0,.28)" stroke-width="1" />`

const ship = (x: number, y: number, color: string, angle = 0): string => `
  <g transform="translate(${x} ${y}) rotate(${angle}) scale(0.7) translate(-12 -12)">
    ${shapeMarkup('ship-scout', color)}
  </g>`

const arrow = (x1: number, x2: number, y: number, color: string): string => {
  const dir = x2 >= x1 ? 1 : -1
  return `
    <line x1="${x1}" y1="${y}" x2="${x2 - dir * 8}" y2="${y}" stroke="${color}" stroke-width="2" stroke-linecap="round" />
    <path d="M${x2} ${y} L${x2 - dir * 9} ${y - 5} L${x2 - dir * 9} ${y + 5} Z" fill="${color}" />`
}

const lane = (x1: number, x2: number, y: number, color: string): string => `
  <line x1="${x1}" y1="${y}" x2="${x2}" y2="${y}" stroke="${color}" stroke-width="14" stroke-linecap="round" opacity="0.1" />
  <line x1="${x1}" y1="${y - 8}" x2="${x2}" y2="${y - 8}" stroke="${color}" stroke-width="1.5" opacity="0.55" />
  <line x1="${x1}" y1="${y + 8}" x2="${x2}" y2="${y + 8}" stroke="${color}" stroke-width="1.5" opacity="0.55" />`

const badge = (x: number, y: number, text: string): string => `
  <circle cx="${x}" cy="${y}" r="9" fill="rgba(255,255,255,.08)" stroke="${LINE}" />
  <text x="${x}" y="${y + 3.5}" text-anchor="middle" font-size="10" fill="${TEXT}">${text}</text>`

export const guideArtDrag = (): string =>
  svg(`
    ${lane(62, 258, 60, PLAYER)}
    ${planet(42, 60, 22, PLAYER)}
    ${planet(278, 60, 20, NEUTRAL)}
    ${arrow(72, 246, 60, PLAYER)}
    ${ship(110, 52, PLAYER)}
    ${ship(146, 68, PLAYER)}
    ${ship(182, 52, PLAYER)}
    <circle cx="222" cy="84" r="16" fill="none" stroke="${PLAYER}" stroke-width="1.5" stroke-dasharray="4 4" />
    ${badge(294, 22, '1')}
  `)

export const guideArtReverse = (): string =>
  svg(`
    ${badge(18, 18, '1')}
    ${badge(178, 18, '2')}
    <line x1="158" y1="18" x2="158" y2="102" stroke="${LINE}" stroke-dasharray="3 4" />
    ${lane(46, 132, 58, PLAYER)}
    ${planet(28, 58, 18, PLAYER)}
    ${planet(138, 58, 18, PLAYER)}
    ${arrow(50, 124, 58, PLAYER)}

    ${lane(186, 272, 58, PLAYER)}
    ${planet(186, 58, 18, PLAYER)}
    ${planet(296, 58, 18, PLAYER)}
    ${arrow(280, 206, 58, PLAYER)}
  `)

export const guideArtRecall = (): string =>
  svg(`
    ${badge(18, 18, '1')}
    ${badge(178, 18, '2')}
    <line x1="158" y1="18" x2="158" y2="102" stroke="${LINE}" stroke-dasharray="3 4" />

    ${lane(52, 136, 62, PLAYER)}
    ${planet(32, 62, 18, PLAYER)}
    ${planet(148, 62, 16, NEUTRAL)}
    ${arrow(54, 130, 62, PLAYER)}
    <path d="M122 84 C122 104 82 108 58 90" fill="none" stroke="${PLAYER}" stroke-width="1.8" stroke-linecap="round" stroke-dasharray="5 4" />
    <path d="M58 90 L68 87 L64 97 Z" fill="${PLAYER}" />

    ${lane(186, 276, 62, ENEMY)}
    ${planet(186, 62, 18, PLAYER)}
    ${planet(296, 62, 16, ENEMY)}
    ${arrow(194, 278, 62, PLAYER)}
    <line x1="216" y1="84" x2="244" y2="104" stroke="${ENEMY}" stroke-width="2.4" stroke-linecap="round" />
    <line x1="244" y1="84" x2="216" y2="104" stroke="${ENEMY}" stroke-width="2.4" stroke-linecap="round" />
  `)


export const guideArtType = (): string => {
  const cx = 160
  const cy = 60
  const radius = 42
  const options = UNIT_ORDER.map((typeId, index) => {
    const color = UNIT_CSS[typeId] ?? TEXT
    const angle = (Math.PI * 2 * index) / UNIT_ORDER.length - Math.PI / 2
    const x = cx + Math.cos(angle) * radius
    const y = cy + Math.sin(angle) * radius
    const ring = index === 2
      ? `<circle cx="${x}" cy="${y}" r="14" fill="none" stroke="${color}" stroke-width="1.6" />`
      : ''
    return `
      <circle cx="${x}" cy="${y}" r="11" fill="rgba(255,255,255,.06)" stroke="${color}" stroke-width="1.2" />
      ${ring}
      <g transform="translate(${x} ${y}) rotate(${angle * 180 / Math.PI}) scale(0.55) translate(-12 -12)">
        ${shapeMarkup(`ship-${typeId}`, color)}
      </g>`
  })
  return svg(`
    <circle cx="${cx}" cy="${cy}" r="46" fill="none" stroke="${PLAYER}" stroke-width="1.2" stroke-dasharray="4 4" opacity="0.7" />
    ${planet(cx, cy, 20, PLAYER)}
    ${options.join('')}
    <path d="M188 92 L188 108 L192 103 L198 112 L202 108 L196 100 L203 96 Z" fill="${TEXT}" opacity="0.9" />
  `)
}
