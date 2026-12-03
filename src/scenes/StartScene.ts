import Phaser from 'phaser'
import { WORLD_HEIGHT, WORLD_WIDTH, renderScale } from '../constants'
import { galaxyStats } from '../game/galaxy'
import { archiveRun, listRecords } from '../game/records'
import { hasStoredDifficulty, setDifficulty } from '../difficulty'
import { toggleLang } from '../i18n'
import { clearRun, hasLegacyRun, loadRun } from '../store'
import { CodexPanel } from '../ui/codex'
import { GuidePanel } from '../ui/guide'
import { RecordsPanel } from '../ui/records'
import { StartPanel } from '../ui/start'
import { COLORS } from '../view/palette'
import { drawStars, makeStars } from '../view/starfield'
import type { Star } from '../view/starfield'
import { TEX } from '../view/textures'

interface DecorShip {
  sprite: Phaser.GameObjects.Image
  vx: number
  vy: number
}

/** 开始页：纯黑星空 + 标题 + 继续/新游戏/战绩 */
export class StartScene extends Phaser.Scene {
  private panel: StartPanel | null = null
  private recordsPanel: RecordsPanel | null = null
  private codexPanel: CodexPanel | null = null
  private guidePanel: GuidePanel | null = null
  private stars: Star[] = []
  private starGfx: Phaser.GameObjects.Graphics | null = null
  private readonly decorShips: DecorShip[] = []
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
    this.decorShips.length = 0
    this.spawnDecorShips()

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

    this.adviseNewPlayer(Boolean(run))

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

  override update(time: number, delta: number): void {
    if (this.starGfx) drawStars(this.starGfx, this.stars, time / 1000)

    const dt = Math.min(delta, 50) / 1000
    const view = this.viewBounds()
    const pad = 36
    const left = view.left + pad
    const right = view.right - pad
    const top = view.top + pad
    const bottom = view.bottom - pad

    for (const ship of this.decorShips) {
      const sprite = ship.sprite
      sprite.x += ship.vx * dt
      sprite.y += ship.vy * dt
      if (right > left) {
        if (sprite.x < left) {
          sprite.x = left
          ship.vx = Math.abs(ship.vx)
        } else if (sprite.x > right) {
          sprite.x = right
          ship.vx = -Math.abs(ship.vx)
        }
      }
      if (bottom > top) {
        if (sprite.y < top) {
          sprite.y = top
          ship.vy = Math.abs(ship.vy)
        } else if (sprite.y > bottom) {
          sprite.y = bottom
          ship.vy = -Math.abs(ship.vy)
        }
      }
      sprite.setRotation(Math.atan2(ship.vy, ship.vx))
    }
  }

  /** 当前相机可见世界范围 */
  private viewBounds(): { left: number; top: number; right: number; bottom: number } {
    const cam = this.cameras.main
    const width = cam.width / cam.zoom
    const height = cam.height / cam.zoom
    return {
      left: cam.scrollX,
      top: cam.scrollY,
      right: cam.scrollX + width,
      bottom: cam.scrollY + height,
    }
  }

  /** 首页背景的几架巡航舰：在当前视图内反弹，低透明度，不抢 UI 焦点 */
  private spawnDecorShips(): void {
    const specs = [
      { key: TEX.scout, fx: 0.16, fy: 0.33, vx: 26, vy: 9, scale: 0.85, tint: COLORS.player },
      { key: TEX.striker, fx: 0.84, fy: 0.4, vx: -24, vy: 11, scale: 0.8, tint: COLORS.enemy },
      { key: TEX.drone, fx: 0.22, fy: 0.72, vx: 30, vy: -12, scale: 0.75, tint: COLORS.player },
      { key: TEX.wraith, fx: 0.8, fy: 0.68, vx: -28, vy: -9, scale: 0.8, tint: COLORS.enemy },
      { key: TEX.lancer, fx: 0.52, fy: 0.24, vx: 20, vy: 14, scale: 0.9, tint: COLORS.neutral },
      { key: TEX.arc, fx: 0.6, fy: 0.78, vx: -22, vy: -13, scale: 0.8, tint: COLORS.neutral },
    ] as const

    const view = this.viewBounds()
    const width = view.right - view.left
    const height = view.bottom - view.top
    for (const spec of specs) {
      const sprite = this.add
        .image(view.left + spec.fx * width, view.top + spec.fy * height, spec.key)
        .setScale(spec.scale)
        .setAlpha(0.48)
        .setTint(spec.tint)
        .setDepth(0.5)
        .setRotation(Math.atan2(spec.vy, spec.vx))
      this.decorShips.push({ sprite, vx: spec.vx, vy: spec.vy })
    }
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
