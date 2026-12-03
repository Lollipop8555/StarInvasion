import { sfx } from '../audio/sfx'
import type { Difficulty } from '../difficulty'
import { DIFFICULTY_ORDER, getDifficulty, setDifficulty } from '../difficulty'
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

/** 标题左侧的几何徽记：三棱星，和战场里的舰船同一套语言 */
const MARK = `<svg viewBox="0 0 28 28" aria-hidden="true" fill="none">
  <path d="M14 3 25 22H3z" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"/>
  <path d="M14 10.5 19.5 20h-11z" fill="currentColor" opacity="0.35"/>
</svg>`

const GO = `<svg viewBox="0 0 16 16" aria-hidden="true" fill="none">
  <path d="M6.2 3.6 10.6 8l-4.4 4.4" stroke="currentColor" stroke-width="1.5"
    stroke-linecap="round" stroke-linejoin="round"/>
</svg>`

/** 继续游戏按钮上的进度信息：文案在 render() 里现算，切语言才不会中英混排 */
export interface StartRunInfo {
  name: string
  battleIndex: number
  fought: number
  total: number
}

/** 开始页：标题 + 菜单 + 战绩/图鉴/玩法 + 语言切换 */
export class StartPanel {
  readonly root: HTMLDivElement
  private readonly callbacks: StartCallbacks
  private readonly langBtn: HTMLButtonElement
  private readonly soundBtn: HTMLButtonElement
  private readonly kickerEl: HTMLDivElement
  private readonly titleEl: HTMLHeadingElement
  private readonly subEl: HTMLParagraphElement
  private readonly chipsEl: HTMLDivElement
  private readonly difficultyEl: HTMLDivElement
  private readonly difficultyLabelEl: HTMLSpanElement
  private readonly difficultyBtns = new Map<Difficulty, HTMLButtonElement>()
  private readonly footEl: HTMLDivElement
  private readonly primaryBtn: HTMLButtonElement
  private readonly primaryLabel: HTMLSpanElement
  private readonly primaryMeta: HTMLSpanElement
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
  private readonly runInfo: StartRunInfo | null
  private legacyVisible: boolean

  constructor(
    parent: HTMLElement,
    hasRun: boolean,
    runInfo: StartRunInfo | null,
    callbacks: StartCallbacks,
    hasLegacy = false,
  ) {
    this.callbacks = callbacks
    this.hasRun = hasRun
    this.runInfo = runInfo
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

    // 徽记 + 英文小标题
    const brand = document.createElement('div')
    brand.className = 'start-brand'
    const mark = document.createElement('span')
    mark.className = 'start-mark'
    mark.innerHTML = MARK
    this.kickerEl = document.createElement('div')
    this.kickerEl.className = 'start-kicker'
    brand.append(mark, this.kickerEl)

    this.titleEl = document.createElement('h1')
    this.titleEl.className = 'start-title'
    this.subEl = document.createElement('p')
    this.subEl.className = 'start-sub'

    // 题材标签：让首页更像一张游戏封面，而不是一个说明页
    this.chipsEl = document.createElement('div')
    this.chipsEl.className = 'start-chips'

    // 难度：只影响 AI 的思考速度、行为等级与军工成长
    this.difficultyEl = document.createElement('div')
    this.difficultyEl.className = 'start-difficulty'
    this.difficultyLabelEl = document.createElement('span')
    this.difficultyLabelEl.className = 'start-difficulty-label'
    const difficultyOpts = document.createElement('div')
    difficultyOpts.className = 'start-difficulty-opts'
    for (const difficulty of DIFFICULTY_ORDER) {
      const button = document.createElement('button')
      button.type = 'button'
      button.className = 'start-difficulty-btn'
      button.dataset.difficulty = difficulty
      button.addEventListener('click', () => {
        setDifficulty(difficulty)
        sfx.ui()
        this.render()
      })
      this.difficultyBtns.set(difficulty, button)
      difficultyOpts.append(button)
    }
    this.difficultyEl.append(this.difficultyLabelEl, difficultyOpts)

    const actions = document.createElement('div')
    actions.className = 'start-actions'
    this.primaryBtn = document.createElement('button')
    this.primaryBtn.type = 'button'
    this.primaryBtn.className = 'start-btn start-btn--primary start-primary'
    this.primaryLabel = document.createElement('span')
    this.primaryLabel.className = 'start-primary-label'
    this.primaryMeta = document.createElement('span')
    this.primaryMeta.className = 'start-primary-meta'
    const go = document.createElement('span')
    go.className = 'start-primary-go'
    go.innerHTML = GO
    this.primaryBtn.append(this.primaryLabel, this.primaryMeta, go)
    this.primaryBtn.addEventListener('click', () => {
      if (this.hasRun) this.callbacks.onContinue()
      else this.callbacks.onStart()
    })

    const menu = document.createElement('div')
    menu.className = 'start-menu'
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
    menu.append(this.newBtn, this.recordsBtn, this.codexBtn, this.guideBtn)
    actions.append(this.primaryBtn, menu)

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

    body.append(brand, this.titleEl, this.chipsEl, this.subEl, this.difficultyEl, actions, this.legacyEl)

    this.footEl = document.createElement('div')
    this.footEl.className = 'start-foot'

    this.root.append(this.soundBtn, this.langBtn, body, this.footEl)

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
    this.footEl.textContent = dict.startFoot

    const difficulty = getDifficulty()
    const difficultyLabels: Record<Difficulty, string> = {
      easy: dict.difficultyEasy,
      normal: dict.difficultyNormal,
      hard: dict.difficultyHard,
    }
    this.difficultyEl.title = dict.difficultyHint
    this.difficultyLabelEl.textContent = dict.difficulty
    for (const [value, button] of this.difficultyBtns) {
      button.textContent = difficultyLabels[value]
      const active = value === difficulty
      button.classList.toggle('is-active', active)
      button.setAttribute('aria-pressed', active ? 'true' : 'false')
    }

    // 题材标签：纯装饰，跟随语言切换
    const chips = dict.startChips
    if (this.chipsEl.childElementCount !== chips.length) {
      this.chipsEl.textContent = ''
      for (const _ of chips) {
        const chip = document.createElement('span')
        chip.className = 'start-chip'
        this.chipsEl.append(chip)
      }
    }
    chips.forEach((text, index) => {
      const chip = this.chipsEl.children[index]
      if (chip) chip.textContent = text
    })

    this.primaryLabel.textContent = this.hasRun ? dict.startContinue : dict.startNew
    const info = this.hasRun ? this.runInfo : null
    const meta = info
      ? [
          info.name,
          dict.battleNo(info.battleIndex + 1),
          dict.recordHint(info.fought, info.total),
        ]
          .filter(Boolean)
          .join(' · ')
      : ''
    this.primaryMeta.textContent = meta
    this.primaryMeta.style.display = meta ? 'block' : 'none'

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
