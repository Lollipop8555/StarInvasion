import { t } from '../i18n'

export function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className: string,
  text?: string,
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag)
  if (className) node.className = className
  if (text !== undefined) node.textContent = text
  return node
}

/** 只用几何小图标，不用 emoji */
export const ICONS = {
  pause:
    '<svg viewBox="0 0 14 14" aria-hidden="true"><rect x="3" y="2.5" width="2.6" height="9" rx="1"/><rect x="8.4" y="2.5" width="2.6" height="9" rx="1"/></svg>',
  play: '<svg viewBox="0 0 14 14" aria-hidden="true"><path d="M4.4 2.6 L11.4 7 L4.4 11.4 Z"/></svg>',
  sound:
    '<svg viewBox="0 0 14 14" aria-hidden="true"><path d="M2 5.4h2.6L8 2.8v8.4L4.6 8.6H2z"/><path d="M9.7 5.1a2.7 2.7 0 0 1 0 3.8" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/></svg>',
  mute: '<svg viewBox="0 0 14 14" aria-hidden="true"><path d="M2 5.4h2.6L8 2.8v8.4L4.6 8.6H2z"/><path d="M9.6 5.4l3 3.2M12.6 5.4l-3 3.2" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/></svg>',
} as const

export interface HudState {
  level: number
  playerGarrison: number
  enemyGarrison: number
  playerShips: number
  enemyShips: number
  cap: number
  status: 'running' | 'won' | 'lost'
}

export interface HudControlState {
  speed: number
  paused: boolean
  muted: boolean
}

export interface HudCallbacks {
  onSpeed(): void
  onPause(): void
  onMute(): void
}

export interface HudOptions {
  /** 银河模式：场次标签与战场状态文案 */
  battleMode?: boolean
}

/** 顶栏：关卡 / 兵力对比 / 战场占用 / 控制 */
export class Hud {
  readonly root: HTMLDivElement
  private readonly levelEl: HTMLSpanElement
  private readonly playerNumEl: HTMLSpanElement
  private readonly enemyNumEl: HTMLSpanElement
  private readonly playerBarEl: HTMLDivElement
  private readonly enemyBarEl: HTMLDivElement
  private readonly fieldEl: HTMLSpanElement
  private readonly hostileEl: HTMLSpanElement
  private readonly statusEl: HTMLDivElement
  private readonly speedBtn: HTMLButtonElement
  private readonly pauseBtn: HTMLButtonElement
  private readonly muteBtn: HTMLButtonElement
  private readonly battleMode: boolean
  private lastKey = ''

  constructor(parent: HTMLElement, callbacks: HudCallbacks, options: HudOptions = {}) {
    this.root = el('div', 'hud panel')
    this.battleMode = options.battleMode === true

    // 关卡
    const idCell = el('div', 'hud-cell')
    const level = el('div', 'hud-level')
    level.append(el('span', 'hud-tag', this.battleMode ? t().hudBattle : t().hudLevel))
    this.levelEl = el('span', '', '01')
    level.append(this.levelEl)
    idCell.append(level)

    // 兵力对比
    const forceCell = el('div', 'hud-cell')
    const forceHead = el('div', 'hud-force-head')
    this.playerNumEl = el('span', 'hud-force-num hud-force-num--player', '0')
    this.enemyNumEl = el('span', 'hud-force-num hud-force-num--enemy', '0')
    forceHead.append(this.playerNumEl, el('span', 'hud-tag', t().hudForce), this.enemyNumEl)
    const bar = el('div', 'hud-force-bar')
    this.playerBarEl = el('div', 'hud-force-bar-fill hud-force-bar-fill--player')
    this.enemyBarEl = el('div', 'hud-force-bar-fill hud-force-bar-fill--enemy')
    bar.append(this.playerBarEl, this.enemyBarEl)
    forceCell.append(forceHead, bar)

    // 战场占用
    const capCell = el('div', 'hud-cell')
    const fieldRow = el('div', 'hud-cap-row')
    fieldRow.append(el('span', 'hud-tag', t().hudField))
    this.fieldEl = el('span', 'hud-cap-value', '0/0')
    fieldRow.append(this.fieldEl)
    const hostileRow = el('div', 'hud-cap-row')
    hostileRow.append(el('span', 'hud-tag', t().hudVs))
    this.hostileEl = el('span', 'hud-cap-value hud-cap-value--enemy', '0/0')
    hostileRow.append(this.hostileEl)
    capCell.append(fieldRow, hostileRow)

    // 状态
    this.statusEl = el('div', 'hud-status')
    this.statusEl.style.display = 'none'

    // 控制
    const controls = el('div', 'hud-cell hud-controls')
    this.speedBtn = el('button', 'hud-btn', '1x')
    this.speedBtn.type = 'button'
    this.speedBtn.title = t().speed
    this.speedBtn.addEventListener('click', () => callbacks.onSpeed())
    this.pauseBtn = el('button', 'hud-btn')
    this.pauseBtn.type = 'button'
    this.pauseBtn.innerHTML = ICONS.pause
    this.pauseBtn.title = t().pause
    this.pauseBtn.addEventListener('click', () => callbacks.onPause())
    this.muteBtn = el('button', 'hud-btn')
    this.muteBtn.type = 'button'
    this.muteBtn.innerHTML = ICONS.sound
    this.muteBtn.title = t().mute
    this.muteBtn.addEventListener('click', () => callbacks.onMute())
    controls.append(this.speedBtn, this.pauseBtn, this.muteBtn)

    this.root.append(idCell, forceCell, capCell, this.statusEl, controls)
    parent.append(this.root)
  }

  update(state: HudState): void {
    const key = `${state.level}|${state.playerGarrison}|${state.enemyGarrison}|${state.playerShips}|${state.enemyShips}|${state.status}`
    if (key === this.lastKey) return
    this.lastKey = key

    this.levelEl.textContent = String(state.level).padStart(2, '0')
    this.playerNumEl.textContent = String(state.playerGarrison)
    this.enemyNumEl.textContent = String(state.enemyGarrison)

    const total = Math.max(1, state.playerGarrison + state.enemyGarrison)
    this.playerBarEl.style.width = `${(state.playerGarrison / total) * 100}%`
    this.enemyBarEl.style.width = `${(state.enemyGarrison / total) * 100}%`

    this.fieldEl.textContent = `${state.playerShips}/${state.cap}`
    this.hostileEl.textContent = `${state.enemyShips}/${state.cap}`

    if (state.status === 'running') {
      this.statusEl.style.display = 'none'
    } else {
      this.statusEl.style.display = 'flex'
      const won = state.status === 'won'
      const label = this.battleMode
        ? won
          ? t().statusFieldWon
          : t().statusFieldLost
        : won
          ? t().statusWon
          : t().statusLost
      this.statusEl.textContent = label
      this.statusEl.className = `hud-status hud-status--${state.status}`
    }
  }

  setControls(state: HudControlState): void {
    this.speedBtn.textContent = `${state.speed}x`
    this.speedBtn.classList.toggle('hud-btn--on', state.speed > 1)
    this.pauseBtn.innerHTML = state.paused ? ICONS.play : ICONS.pause
    this.pauseBtn.classList.toggle('hud-btn--on', state.paused)
    this.muteBtn.innerHTML = state.muted ? ICONS.mute : ICONS.sound
    this.muteBtn.classList.toggle('hud-btn--on', !state.muted)
  }

  destroy(): void {
    this.root.remove()
  }
}
