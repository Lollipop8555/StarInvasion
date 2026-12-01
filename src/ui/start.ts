import { sfx } from '../audio/sfx'
import { t } from '../i18n'
import { ICONS } from './hud'

export interface StartCallbacks {
  onStart(): void
  onContinue(): void
  onNew(): void
  onRecords(): void
  onCodex(): void
  onGuide(): void
  onLegacyStart(): void
  onToggleLang(): void
}

/** 开始页：标题 + 继续/新游戏 + 战绩 + 语言切换 */
export class StartPanel {
  readonly root: HTMLDivElement
  private readonly callbacks: StartCallbacks
  private readonly langBtn: HTMLButtonElement
  private readonly soundBtn: HTMLButtonElement
  private readonly titleEl: HTMLHeadingElement
  private readonly kickerEl: HTMLDivElement
  private readonly subEl: HTMLParagraphElement
  private readonly primaryBtn: HTMLButtonElement
  private readonly newBtn: HTMLButtonElement
  private readonly recordsBtn: HTMLButtonElement
  private readonly codexBtn: HTMLButtonElement
  private readonly guideBtn: HTMLButtonElement
  private readonly legacyEl: HTMLDivElement
  private readonly legacyTitleEl: HTMLDivElement
  private readonly legacyBody: HTMLDivElement
  private readonly legacyOkEl: HTMLButtonElement
  private readonly legacyStartEl: HTMLButtonElement
  private readonly confirmEl: HTMLDivElement
  private readonly confirmTitle: HTMLDivElement
  private readonly confirmBody: HTMLDivElement
  private readonly confirmCancel: HTMLButtonElement
  private readonly confirmOk: HTMLButtonElement
  private readonly onKeyDown: (event: KeyboardEvent) => void
  private hasRun: boolean
  private readonly runLabel: string
  private legacyVisible: boolean

  constructor(
    parent: HTMLElement,
    hasRun: boolean,
    runLabel: string,
    callbacks: StartCallbacks,
    hasLegacy = false,
  ) {
    this.callbacks = callbacks
    this.hasRun = hasRun
    this.runLabel = runLabel
    this.legacyVisible = hasLegacy

    this.root = document.createElement('div')
    this.root.className = 'start'

    this.langBtn = document.createElement('button')
    this.langBtn.type = 'button'
    this.langBtn.className = 'start-lang'
    this.langBtn.addEventListener('click', () => this.callbacks.onToggleLang())

    this.soundBtn = document.createElement('button')
    this.soundBtn.type = 'button'
    this.soundBtn.className = 'start-lang start-lang--icon start-sound'
    this.soundBtn.addEventListener('click', () => {
      sfx.setMuted(!sfx.isMuted)
      sfx.ui()
      this.render()
    })

    const body = document.createElement('div')
    body.className = 'start-body'

    this.kickerEl = document.createElement('div')
    this.kickerEl.className = 'start-kicker'
    this.titleEl = document.createElement('h1')
    this.titleEl.className = 'start-title'
    this.subEl = document.createElement('p')
    this.subEl.className = 'start-sub'

    const actions = document.createElement('div')
    actions.className = 'start-actions'
    this.primaryBtn = document.createElement('button')
    this.primaryBtn.type = 'button'
    this.primaryBtn.className = 'start-btn start-btn--primary'
    this.primaryBtn.addEventListener('click', () => {
      if (this.hasRun) this.callbacks.onContinue()
      else this.callbacks.onStart()
    })
    this.newBtn = document.createElement('button')
    this.newBtn.type = 'button'
    this.newBtn.className = 'start-btn'
    this.newBtn.addEventListener('click', () => this.openConfirm())
    this.recordsBtn = document.createElement('button')
    this.recordsBtn.type = 'button'
    this.recordsBtn.className = 'start-btn'
    this.recordsBtn.addEventListener('click', () => this.callbacks.onRecords())
    this.codexBtn = document.createElement('button')
    this.codexBtn.type = 'button'
    this.codexBtn.className = 'start-btn'
    this.codexBtn.addEventListener('click', () => this.callbacks.onCodex())
    this.guideBtn = document.createElement('button')
    this.guideBtn.type = 'button'
    this.guideBtn.className = 'start-btn'
    this.guideBtn.addEventListener('click', () => this.callbacks.onGuide())
    actions.append(this.primaryBtn, this.newBtn, this.recordsBtn, this.codexBtn, this.guideBtn)

    // 旧版存档提示
    this.legacyEl = document.createElement('div')
    this.legacyEl.className = 'start-legacy'
    const legacyTitle = document.createElement('div')
    legacyTitle.className = 'start-legacy-title'
    this.legacyBody = document.createElement('div')
    this.legacyBody.className = 'start-legacy-body'
    const legacyOk = document.createElement('button')
    legacyOk.type = 'button'
    legacyOk.className = 'start-legacy-ok'
    legacyOk.addEventListener('click', () => {
      this.legacyVisible = false
      this.legacyEl.style.display = 'none'
    })
    const legacyStart = document.createElement('button')
    legacyStart.type = 'button'
    legacyStart.className = 'start-legacy-ok start-legacy-ok--primary'
    legacyStart.addEventListener('click', () => this.callbacks.onLegacyStart())
    const legacyActions = document.createElement('div')
    legacyActions.className = 'start-legacy-actions'
    legacyActions.append(legacyOk, legacyStart)
    this.legacyEl.append(legacyTitle, this.legacyBody, legacyActions)
    this.legacyTitleEl = legacyTitle
    this.legacyOkEl = legacyOk
    this.legacyStartEl = legacyStart

    body.append(this.kickerEl, this.titleEl, this.subEl, actions, this.legacyEl)
    this.root.append(this.soundBtn, this.langBtn, body)

    // 新游戏确认
    this.confirmEl = document.createElement('div')
    this.confirmEl.className = 'start-confirm'
    this.confirmEl.style.display = 'none'
    this.confirmEl.addEventListener('pointerdown', (event) => {
      if (event.target === this.confirmEl) this.closeConfirm()
    })

    const card = document.createElement('div')
    card.className = 'start-confirm-card'
    this.confirmTitle = document.createElement('div')
    this.confirmTitle.className = 'start-confirm-title'
    this.confirmBody = document.createElement('div')
    this.confirmBody.className = 'start-confirm-body'

    const confirmActions = document.createElement('div')
    confirmActions.className = 'start-confirm-actions'
    this.confirmCancel = document.createElement('button')
    this.confirmCancel.type = 'button'
    this.confirmCancel.className = 'start-btn'
    this.confirmCancel.addEventListener('click', () => this.closeConfirm())
    this.confirmOk = document.createElement('button')
    this.confirmOk.type = 'button'
    this.confirmOk.className = 'start-btn start-btn--danger'
    this.confirmOk.addEventListener('click', () => this.callbacks.onNew())
    confirmActions.append(this.confirmCancel, this.confirmOk)

    card.append(this.confirmTitle, this.confirmBody, confirmActions)
    this.confirmEl.append(card)
    this.root.append(this.confirmEl)

    this.onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') this.closeConfirm()
    }
    document.addEventListener('keydown', this.onKeyDown)

    parent.append(this.root)
    this.render()
  }

  render(): void {
    const dict = t()
    this.langBtn.textContent = dict.langLabel
    this.soundBtn.innerHTML = sfx.isMuted ? ICONS.mute : ICONS.sound
    this.soundBtn.title = dict.sound
    this.soundBtn.setAttribute('aria-label', dict.sound)
    this.soundBtn.classList.toggle('start-lang--muted', sfx.isMuted)
    this.kickerEl.textContent = dict.startKicker
    this.titleEl.textContent = dict.startTitle
    this.subEl.textContent = dict.startSubtitle
    this.primaryBtn.textContent = this.hasRun
      ? `${dict.startContinue}${this.runLabel ? ` · ${this.runLabel}` : ''}`
      : dict.startNew
    this.newBtn.textContent = dict.startNewRun
    this.newBtn.style.display = this.hasRun ? 'inline-flex' : 'none'
    this.recordsBtn.textContent = dict.records
    this.codexBtn.textContent = dict.codex
    this.guideBtn.textContent = dict.guide
    this.legacyTitleEl.textContent = dict.legacyTitle
    this.legacyBody.textContent = dict.legacyBody
    this.legacyOkEl.textContent = dict.legacyOk
    this.legacyStartEl.textContent = dict.legacyStart
    this.legacyEl.style.display = this.legacyVisible ? 'flex' : 'none'
    this.confirmTitle.textContent = dict.startRestartTitle
    this.confirmBody.textContent = dict.startRestartBody
    this.confirmCancel.textContent = dict.startCancel
    this.confirmOk.textContent = dict.startConfirm
  }

  private openConfirm(): void {
    this.confirmEl.style.display = 'flex'
    this.confirmCancel.focus()
  }

  private closeConfirm(): void {
    this.confirmEl.style.display = 'none'
  }

  destroy(): void {
    document.removeEventListener('keydown', this.onKeyDown)
    this.root.remove()
  }
}
