import { t } from '../i18n'

export interface StartCallbacks {
  onStart(): void
  onContinue(): void
  onNew(): void
  onToggleLang(): void
}

/** 开始页：标题 + 继续/新游戏 + 语言切换 */
export class StartPanel {
  readonly root: HTMLDivElement
  private readonly callbacks: StartCallbacks
  private readonly langBtn: HTMLButtonElement
  private readonly titleEl: HTMLHeadingElement
  private readonly kickerEl: HTMLDivElement
  private readonly subEl: HTMLParagraphElement
  private readonly primaryBtn: HTMLButtonElement
  private readonly newBtn: HTMLButtonElement
  private readonly confirmEl: HTMLDivElement
  private readonly confirmTitle: HTMLDivElement
  private readonly confirmBody: HTMLDivElement
  private readonly confirmCancel: HTMLButtonElement
  private readonly confirmOk: HTMLButtonElement
  private readonly onKeyDown: (event: KeyboardEvent) => void
  private hasRun: boolean

  constructor(parent: HTMLElement, hasRun: boolean, callbacks: StartCallbacks) {
    this.callbacks = callbacks
    this.hasRun = hasRun

    this.root = document.createElement('div')
    this.root.className = 'start'

    this.langBtn = document.createElement('button')
    this.langBtn.type = 'button'
    this.langBtn.className = 'start-lang'
    this.langBtn.addEventListener('click', () => this.callbacks.onToggleLang())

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
    actions.append(this.primaryBtn, this.newBtn)

    body.append(this.kickerEl, this.titleEl, this.subEl, actions)
    this.root.append(this.langBtn, body)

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
    this.kickerEl.textContent = dict.startKicker
    this.titleEl.textContent = dict.startTitle
    this.subEl.textContent = dict.startSubtitle
    this.primaryBtn.textContent = this.hasRun ? dict.startContinue : dict.startNew
    this.newBtn.textContent = dict.startNewRun
    this.newBtn.style.display = this.hasRun ? 'inline-flex' : 'none'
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
