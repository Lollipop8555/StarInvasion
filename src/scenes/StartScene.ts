import Phaser from 'phaser'
import { WORLD_HEIGHT, WORLD_WIDTH, renderScale } from '../constants'
import { galaxyStats } from '../game/galaxy'
import { archiveRun } from '../game/records'
import { toggleLang } from '../i18n'
import { clearRun, hasLegacyRun, loadRun } from '../store'
import { CodexPanel } from '../ui/codex'
import { GuidePanel } from '../ui/guide'
import { RecordsPanel } from '../ui/records'
import { StartPanel } from '../ui/start'
import { COLORS } from '../view/palette'
import { drawStars, makeStars } from '../view/starfield'
import type { Star } from '../view/starfield'

/** 开始页：纯黑星空 + 标题 + 继续/新游戏/战绩 */
export class StartScene extends Phaser.Scene {
  private panel: StartPanel | null = null
  private recordsPanel: RecordsPanel | null = null
  private codexPanel: CodexPanel | null = null
  private guidePanel: GuidePanel | null = null
  private stars: Star[] = []
  private starGfx: Phaser.GameObjects.Graphics | null = null
  private starting = false

  constructor() {
    super('Start')
  }

  create(): void {
    this.starting = false
    this.cameras.main.setBackgroundColor(COLORS.bg)
    this.cameras.main.setZoom(renderScale())
    this.cameras.main.centerOn(WORLD_WIDTH / 2, WORLD_HEIGHT / 2)
    this.stars = makeStars(180, WORLD_WIDTH, WORLD_HEIGHT)
    this.starGfx = this.add.graphics().setDepth(-1)
    drawStars(this.starGfx, this.stars, 0)

    this.drawDecor()

    const run = loadRun()
    const uiRoot = document.getElementById('ui')
    if (uiRoot) {
      // 继续游戏按钮上直接给出进度，首页更像游戏主菜单
      const stats = run ? galaxyStats(run.galaxy) : null
      const runInfo =
        run && stats
          ? {
              name: run.name,
              battleIndex: run.battleIndex,
              fought: stats.fought,
              total: stats.total,
            }
          : null
      this.panel = new StartPanel(
        uiRoot,
        Boolean(run),
        runInfo,
        {
          onStart: () => this.scene.start('Shop'),
          onContinue: () => this.scene.start('Shop'),
          onNew: () => this.startNewRun(run),
          onRecords: () => this.openRecords(),
          onCodex: () => this.openCodex(),
          onGuide: () => this.openGuide(),
          onLegacyStart: () => {
            clearRun()
            this.scene.start('Shop')
          },
          onToggleLang: () => {
            toggleLang()
            this.panel?.render()
          },
        },
        hasLegacyRun(),
      )
    }

    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.guidePanel?.destroy()
      this.guidePanel = null
      this.codexPanel?.destroy()
      this.codexPanel = null
      this.recordsPanel?.destroy()
      this.recordsPanel = null
      this.panel?.destroy()
      this.panel = null
    })
  }

  /** 新游戏：先把当前星系归档为“放弃”，再清空存档 */
  private startNewRun(run: ReturnType<typeof loadRun>): void {
    if (this.starting) return
    this.starting = true
    const go = (): void => {
      clearRun()
      this.scene.start('Shop')
    }
    if (run) void archiveRun(run, 'abandoned').finally(go)
    else go()
  }

  private openRecords(): void {
    if (this.recordsPanel) return
    const uiRoot = document.getElementById('ui')
    if (!uiRoot) return
    this.recordsPanel = new RecordsPanel(uiRoot, {
      onClose: () => {
        this.recordsPanel?.destroy()
        this.recordsPanel = null
      },
    })
  }

  private openCodex(): void {
    if (this.codexPanel) return
    const uiRoot = document.getElementById('ui')
    if (!uiRoot) return
    this.codexPanel = new CodexPanel(uiRoot, {
      onClose: () => {
        this.codexPanel?.destroy()
        this.codexPanel = null
      },
    })
  }

  private openGuide(): void {
    if (this.guidePanel) return
    const uiRoot = document.getElementById('ui')
    if (!uiRoot) return
    this.guidePanel = new GuidePanel(uiRoot, {
      onClose: () => {
        this.guidePanel?.destroy()
        this.guidePanel = null
      },
    })
  }

  override update(time: number): void {
    if (this.starGfx) drawStars(this.starGfx, this.stars, time / 1000)
  }

  /** 背景里几颗柔和的星球与航道，暗示玩法 */
  private drawDecor(): void {
    const g = this.add.graphics().setDepth(0)
    const nodes = [
      { x: 210, y: 190, r: 26, c: COLORS.player },
      { x: 470, y: 400, r: 12, c: COLORS.neutral },
      { x: 380, y: 700, r: 18, c: COLORS.gold },
      { x: 860, y: 160, r: 16, c: COLORS.enemy },
      { x: 1120, y: 380, r: 24, c: COLORS.player },
      { x: 950, y: 700, r: 14, c: COLORS.neutral },
      { x: 1360, y: 620, r: 20, c: COLORS.enemy },
    ] as const
    const links: ReadonlyArray<readonly [number, number]> = [
      [0, 1],
      [1, 2],
      [1, 3],
      [3, 4],
      [4, 6],
      [4, 5],
      [5, 2],
    ]

    for (const [a, b] of links) {
      const from = nodes[a] as (typeof nodes)[number]
      const to = nodes[b] as (typeof nodes)[number]
      g.lineStyle(1.2, from.c, 0.16)
      g.lineBetween(from.x, from.y, to.x, to.y)
    }
    for (const node of nodes) {
      g.fillStyle(node.c, 0.09)
      g.fillCircle(node.x, node.y, node.r)
      g.lineStyle(1.2, node.c, 0.3)
      g.strokeCircle(node.x, node.y, node.r)
    }
  }
}
