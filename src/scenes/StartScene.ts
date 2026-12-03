import Phaser from 'phaser'
import { WORLD_HEIGHT, WORLD_WIDTH, renderScale } from '../constants'
import { galaxyStats } from '../game/galaxy'
import { archiveRun, listRecords } from '../game/records'
import { hasStoredDifficulty, setDifficulty } from '../difficulty'
import { toggleLang } from '../i18n'
import { clearRun, hasLegacyRun, loadRun } from '../store'
import { CodexPanel } from '../ui/codex'
import { GuidePanel } from '../ui/guide'
import { GalaxyMap } from '../ui/galaxyMap'
import { RecordsPanel } from '../ui/records'
import { StartPanel } from '../ui/start'
import { COLORS } from '../view/palette'
import { drawDust, drawStars, makeDust, makeStars } from '../view/starfield'
import type { Star } from '../view/starfield'

/** 开始页：纯黑星空 + 当前对局星图（若有）+ 标题 + 继续/新游戏/战绩 */
export class StartScene extends Phaser.Scene {
  private panel: StartPanel | null = null
  private recordsPanel: RecordsPanel | null = null
  private codexPanel: CodexPanel | null = null
  private guidePanel: GuidePanel | null = null
  private stars: Star[] = []
  private starGfx: Phaser.GameObjects.Graphics | null = null
  private bgMap: GalaxyMap | null = null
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
    drawDust(
      this.add.graphics().setDepth(-2),
      makeDust(2600, 1600, 1, WORLD_WIDTH / 2 - 1300, WORLD_HEIGHT / 2 - 800),
    )
    this.starGfx = this.add.graphics().setDepth(-1)
    drawStars(this.starGfx, this.stars, 0)

    const run = loadRun()
    const uiRoot = document.getElementById('ui')
    if (uiRoot) {
      // 有进行中的对局：把当前星图铺成减淡的背景；没有就留空
      if (run) {
        this.bgMap = new GalaxyMap(uiRoot, { onStart: () => undefined }, { backdrop: true })
        this.bgMap.showBackdrop(run.galaxy)
      }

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

    this.adviseNewPlayer(Boolean(run))

    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.guidePanel?.destroy()
      this.guidePanel = null
      this.codexPanel?.destroy()
      this.codexPanel = null
      this.recordsPanel?.destroy()
      this.recordsPanel = null
      this.bgMap?.destroy()
      this.bgMap = null
      this.panel?.destroy()
      this.panel = null
    })
  }

  /** 新玩家第一次进游戏：默认选中「轻松」，且不影响已经选过难度的老玩家 */
  private adviseNewPlayer(hasRun: boolean): void {
    if (hasRun || hasStoredDifficulty()) return
    void listRecords()
      .then((records) => {
        if (records.length > 0 || hasStoredDifficulty()) return
        setDifficulty('easy')
        this.panel?.render()
      })
      .catch(() => {
        /* 读不到战绩就保持当前默认 */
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

}
