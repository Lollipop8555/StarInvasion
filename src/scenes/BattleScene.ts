import Phaser from 'phaser'
import { sfx } from '../audio/sfx'
import { CHARGE_TIERS, MAX_SHIPS, TICK, WORLD_HEIGHT, WORLD_WIDTH, renderScale } from '../constants'
import { levelConfig } from '../data/levels'
import type { LevelConfig } from '../data/levels'
import { applyDifficulty } from '../difficulty'
import {
  GALAXY_HEIGHT,
  GALAXY_WIDTH,
  applyBattleResult,
  buildBattle,
  missionStatus,
  selectBattlefield,
} from '../game/galaxy'
import { archiveRun } from '../game/records'
import { t } from '../i18n'
import { battleCredits, creditsFor } from '../sim/economy'
import { Battle } from '../sim/battle'
import { distance } from '../sim/math'
import { garrisonCount, unitHp } from '../sim/planet'
import { accumulate } from '../sim/resolve'
import { enemyTiers, ingestBattleReport, runEnemyTurn } from '../run/enemy'
import type { Planet } from '../sim/types'
import { OWNER } from '../sim/types'
import { clearRun, loadRun, newRun, saveRun } from '../store'
import type { RunState } from '../store'
import { COLORS, CSS, ownerColor, shade } from '../view/palette'
import { Effects } from '../view/effects'
import { fitZoomFor, pickDragTarget, pickPlanetAt } from '../view/framing'
import { drawDust, drawStars, makeDust, makeStars } from '../view/starfield'
import type { Star } from '../view/starfield'
import { LaneRenderer } from '../view/LaneRenderer'
import { PlanetRenderer } from '../view/PlanetRenderer'
import { ShipRenderer } from '../view/ShipRenderer'
import { ZoneRenderer } from '../view/ZoneRenderer'
import { Hud } from '../ui/hud'
import { Minimap } from '../ui/minimap'
import type { MapBounds } from '../ui/minimap'
import { UnitWheel } from '../ui/unitWheel'

interface DragState {
  sourceId: number
  holdStart: number
  moved: boolean
  batch: number
  x: number
  y: number
}

const MIN_ZOOM = 0.35
const MAX_ZOOM = 2.2
const HIT_SCALE = 1.4
/** 初始取景与缩放下限用的包围盒外扩（世界像素），保证星球半径和描边都在框内 */
const FIT_PAD = 180

export class BattleScene extends Phaser.Scene {
  private battle!: Battle
  private planetRenderer!: PlanetRenderer
  private shipRenderer!: ShipRenderer
  private laneRenderer!: LaneRenderer
  private zoneRenderer!: ZoneRenderer
  private phaseGfx!: Phaser.GameObjects.Graphics
  private phaseHint!: Phaser.GameObjects.Text
  private effects!: Effects
  private dragGfx!: Phaser.GameObjects.Graphics
  private starGfx!: Phaser.GameObjects.Graphics
  private stars: Star[] = []
  private hud: Hud | null = null
  private minimap: Minimap | null = null
  private minimapBounds: MapBounds | null = null
  /** 需要一屏看全的世界范围：银河模式是行星包围盒，经典模式是整张地图 */
  private fieldBounds: { x: number; y: number; w: number; h: number } | null = null
  /** 本场允许的最小缩放：战场越大，允许缩得越小，保证能一屏看全 */
  private minZoom = MIN_ZOOM
  private wheel: UnitWheel | null = null
  private fieldTag: HTMLDivElement | null = null
  private confirmEl: HTMLDivElement | null = null
  private pausedBeforeConfirm = false

  private levelNumber = 1
  private run: RunState | null = null
  private galaxyMode = false
  private localToGalaxy: number[] = []
  private ended = false
  private finished = false
  private endTimer = 0
  private accumulator = 0
  private speed = 1
  private paused = false
  private lowDetail = false
  private readonly pointers = new Map<number, { x: number; y: number }>()
  private pinchDistance = 0
  private lastChargeTier = 1
  private laneBubble: HTMLButtonElement | null = null
  private bubbleLaneId = -1
  private readonly onDocPointerDown = (event: PointerEvent): void => {
    if (!this.laneBubble) return
    if (event.target instanceof Node && this.laneBubble.contains(event.target)) return
    this.hideLaneBubble()
  }
  private readonly onResize = (): void => this.applyZoomLimits()
  private cssPerWorld = 1
  private uiAccumulator = 0
  private drag: DragState | null = null
  private panning = false
  private panX = 0
  private panY = 0

  constructor() {
    super('Battle')
  }

  create(): void {
    const params = new URLSearchParams(window.location.search)
    const devSeed = Number(params.get('seed'))
    const devLevel = Number(params.get('level'))
    this.run = loadRun()

    // 场景实例会被复用，重开时必须重置结算状态
    this.ended = false
    this.finished = false
    this.endTimer = 0
    this.accumulator = 0
    this.uiAccumulator = 0
    this.speed = 1
    this.paused = false
    this.bubbleLaneId = -1
    this.cssPerWorld = 1
    this.pointers.clear()
    this.pinchDistance = 0
    this.lastChargeTier = 1
    this.drag = null
    this.panning = false
    this.confirmEl = null
    this.pausedBeforeConfirm = false

    if (!this.run) {
      if (!devLevel) {
        this.scene.start('Shop')
        return
      }
      // 开发用：按 URL 参数进一局经典战斗
      this.run = newRun(devSeed || 1234, 'striker')
      this.run.level = devLevel
    }

    const run = this.run
    if (!run) return
    this.galaxyMode =
      !devLevel && run.result === 'running' && Boolean(run.galaxy) && Boolean(run.battlefield)
    this.levelNumber = devLevel || run.battleIndex + 1
    this.localToGalaxy = []

    let config: LevelConfig
    let planets: Planet[] | undefined
    let seed = devSeed || run.seed

    if (this.galaxyMode && run.battlefield) {
      const setup = buildBattle(run.galaxy, run.battlefield, run.battleIndex)
      config = setup.config
      planets = setup.planets
      this.localToGalaxy = setup.localToGalaxy
      seed = (run.seed ^ (run.battleIndex * 2654435761)) >>> 0
      // 玩家没有手动指定过生产的星球，默认跟随编队第一张卡；
      // 手动指定的卡如果已经被卖掉/合成掉，也回退到第一张卡
      const first = run.roster.slots[0]
      if (first) {
        const ownedCards = new Set(run.roster.slots.map((slot) => `${slot.typeId}:${slot.tier}`))
        for (const planet of planets) {
          if (planet.owner !== OWNER.player) continue
          const keep =
            planet.manual &&
            ownedCards.has(`${planet.activeType}:${planet.activeTier ?? 1}`)
          if (keep) continue
          planet.activeType = first.typeId
          planet.activeTier = first.tier
          planet.manual = false
        }
      }
    } else {
      config = applyDifficulty(levelConfig(devLevel || run.level))
    }

    this.cameras.main.setBackgroundColor(COLORS.bg)
    const dpr = renderScale()
    const viewWidth = this.scale.width / dpr
    const viewHeight = this.scale.height / dpr

    if (planets) {
      const xs = planets.map((planet) => planet.x)
      const ys = planets.map((planet) => planet.y)
      const rawMinX = Math.min(...xs)
      const rawMaxX = Math.max(...xs)
      const rawMinY = Math.min(...ys)
      const rawMaxY = Math.max(...ys)

      // 初始视野按战场包围盒裁切；相机边界留出更大余量，放大后仍能平移查看边缘
      const boundsPad = 520
      this.cameras.main.setBounds(
        rawMinX - boundsPad,
        rawMinY - boundsPad,
        rawMaxX - rawMinX + boundsPad * 2,
        rawMaxY - rawMinY + boundsPad * 2,
      )
      this.fieldBounds = {
        x: rawMinX,
        y: rawMinY,
        w: rawMaxX - rawMinX,
        h: rawMaxY - rawMinY,
      }
      // 战场可能很狭长：缩放下限跟着包围盒走，否则会有星球永远出不了镜
      this.minZoom = Math.min(MIN_ZOOM, this.fitZoom())
      const zoom = Phaser.Math.Clamp(this.fitZoom(), this.minZoom, Math.min(MAX_ZOOM, 1.1))
      this.cameras.main.setZoom(zoom * dpr)
      this.cameras.main.centerOn((rawMinX + rawMaxX) / 2, (rawMinY + rawMaxY) / 2)
      this.stars = makeStars(180, GALAXY_WIDTH, GALAXY_HEIGHT)
      // 银河战场的坐标远离原点，小地图要跟着战场包围盒走
      this.minimapBounds = { ...this.fieldBounds }
    } else {
      this.cameras.main.setBounds(0, 0, WORLD_WIDTH, WORLD_HEIGHT)
      const zoom = Phaser.Math.Clamp(
        Math.max(viewWidth / WORLD_WIDTH, viewHeight / WORLD_HEIGHT),
        0.55,
        1.4,
      )
      this.cameras.main.setZoom(zoom * dpr)
      this.cameras.main.centerOn(WORLD_WIDTH / 2, WORLD_HEIGHT / 2)
      this.stars = makeStars(150, WORLD_WIDTH, WORLD_HEIGHT)
      // 经典地图也走同一套边距逻辑，靠近世界边缘的星球不会被裁
      this.minimapBounds = { x: 0, y: 0, w: WORLD_WIDTH, h: WORLD_HEIGHT }
      // 经典地图同样允许缩到"整个世界刚好入镜"，小窗口下也不会被切掉边缘
      this.fieldBounds = { x: 0, y: 0, w: WORLD_WIDTH, h: WORLD_HEIGHT }
      this.minZoom = Math.min(MIN_ZOOM, this.fitZoom())
    }
    this.refreshCameraBounds()
    // 底层远景微星：只画一次，铺满整个世界，让黑底不至于空得发死
    const dustGfx = this.add.graphics().setDepth(-2)
    drawDust(
      dustGfx,
      makeDust(
        planets ? GALAXY_WIDTH : WORLD_WIDTH,
        planets ? GALAXY_HEIGHT : WORLD_HEIGHT,
        planets ? 3 : 2,
      ),
    )
    this.starGfx = this.add.graphics().setDepth(-1)
    drawStars(this.starGfx, this.stars, 0)

    this.battle = new Battle({ seed, level: config, planets, battlefield: this.galaxyMode })
    const tiers: Partial<Record<string, number>> = {}
    // 同机型可以有多架不同阶，出兵用其中最高阶
    for (const slot of run.roster.slots) {
      const prev = tiers[slot.typeId] ?? 0
      if (slot.tier > prev) tiers[slot.typeId] = slot.tier
    }
    this.battle.setLoadout(accumulate(run.items, run.roster.slots.length), tiers)
    if (this.galaxyMode && run.enemy) {
      this.battle.setEnemyLoadout(
        accumulate(run.enemy.items, run.enemy.roster.slots.length),
        enemyTiers(run.enemy.roster),
      )
    }
    // 构筑（含驻军上限道具）应用完再清点，避免把道具提供的上限一并裁掉
    this.battle.clampStartingGarrisons()

    if (!this.galaxyMode) {
      const home = this.battle.planets[this.battle.homePlanetId]
      const starter = run.roster.slots[0]
      if (home && starter) {
        home.activeType = starter.typeId
        home.stacks = [
          {
            typeId: starter.typeId,
            tier: starter.tier,
            count: 20,
            topHp: unitHp(starter.typeId, starter.tier),
          },
        ]
      }
    }

    this.planetRenderer = new PlanetRenderer(this, this.battle)
    this.zoneRenderer = new ZoneRenderer(this)
    this.laneRenderer = new LaneRenderer(this)
    this.shipRenderer = new ShipRenderer(this, MAX_SHIPS)
    this.effects = new Effects(this)
    this.phaseGfx = this.add.graphics().setDepth(0)
    this.drawPhaseLinks()
    this.phaseHint = this.add
      .text(0, 0, '', {
        fontFamily: 'system-ui, -apple-system, "PingFang SC", sans-serif',
        fontSize: '14px',
        color: CSS.enemy,
        stroke: CSS.bg,
        strokeThickness: 3,
        align: 'center',
      })
      .setOrigin(0.5)
      .setDepth(6)
      .setVisible(false)
    this.dragGfx = this.add.graphics().setDepth(5)

    const uiRoot = document.getElementById('ui')
    if (uiRoot) {
      this.hud = new Hud(uiRoot, {
        onSpeed: () => {
          this.speed = this.speed === 1 ? 2 : 1
          sfx.ui()
          this.syncControls()
        },
        onPause: () => {
          this.paused = !this.paused
          sfx.ui()
          this.syncControls()
        },
        onExit: () => this.openAbandonConfirm(),
      }, { battleMode: this.galaxyMode })
      this.minimap = new Minimap(uiRoot, (x, y) => this.cameras.main.centerOn(x, y))
      if (this.minimapBounds) this.minimap.setBounds(this.minimapBounds)
      this.wheel = new UnitWheel(uiRoot)
      this.syncControls()

      // 战场标注：失衡 / 大规模
      const field = this.galaxyMode ? this.run?.battlefield ?? null : null
      if (field && (field.large || !field.balanced)) {
        const labels: string[] = []
        if (field.large) labels.push(t().fieldLarge)
        if (!field.balanced) labels.push(t().fieldUnbalanced)
        this.fieldTag = document.createElement('div')
        this.fieldTag.className = 'battle-field-tag'
        this.fieldTag.textContent = `${labels.join(' · ')} · ${field.planets.length} ${t().planets}`
        uiRoot.append(this.fieldTag)
      }
    }

    // 拆线气泡：点管线任意位置出现，再点 × 才真正断开
    const bubble = document.createElement('button')
    bubble.type = 'button'
    bubble.className = 'lane-bubble'
    bubble.setAttribute('aria-label', t().recallLane)
    bubble.innerHTML =
      '<svg viewBox="0 0 18 18" aria-hidden="true"><path d="M5 5 L13 13 M13 5 L5 13" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>'
    bubble.addEventListener('click', () => {
      const id = this.bubbleLaneId
      this.hideLaneBubble()
      if (id >= 0) {
        const lane = this.battle.lanes.find((item) => item.id === id && item.alive)
        const ok = lane && this.battle.canRemoveLane(lane)
          ? this.battle.removeLane(id)
          : this.battle.withdrawLane(id)
        if (ok) sfx.ui()
      }
    })
    document.body.append(bubble)
    this.laneBubble = bubble
    document.addEventListener('pointerdown', this.onDocPointerDown, true)

    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.hud?.destroy()
      this.minimap?.destroy()
      this.wheel?.destroy()
      this.fieldTag?.remove()
      this.fieldTag = null
      this.confirmEl?.remove()
      this.confirmEl = null
      this.hud = null
      this.minimap = null
      this.wheel = null
      document.removeEventListener('pointerdown', this.onDocPointerDown, true)
      this.scale.off(Phaser.Scale.Events.RESIZE, this.onResize)
      this.laneBubble?.remove()
      this.laneBubble = null
      this.bubbleLaneId = -1
    })

    this.scale.on(Phaser.Scale.Events.RESIZE, this.onResize)
    this.bindInput()
  }

  override update(_time: number, delta: number): void {
    const dt = Math.min(delta / 1000, 0.1)

    if (!this.paused && this.battle.status === 'running') {
      this.accumulator += dt * this.speed
      let steps = 0
      const maxSteps = this.speed > 1 ? 5 : 3
      while (this.accumulator >= TICK && steps < maxSteps) {
        this.battle.step(TICK)
        this.accumulator -= TICK
        steps += 1
      }
    }

    this.effects.beginFrame()
    this.handleEvents()
    this.renderWorld()
    this.drawDrag()
    drawStars(this.starGfx, this.stars, this.time.now / 1000)

    this.uiAccumulator += dt
    if (this.uiAccumulator >= 0.1) {
      this.uiAccumulator = 0
      let alive = 0
      for (const ship of this.battle.ships) if (ship.alive) alive += 1
      this.lowDetail = alive > 800
      this.effects.setLowDetail(this.lowDetail)
      this.syncHud()
      const view = this.cameras.main.worldView
      this.minimap?.update(this.battle, 0.1, {
        x: view.x,
        y: view.y,
        w: view.width,
        h: view.height,
      })
    }

    if (this.battle.status !== 'running' && !this.ended) {
      this.ended = true
      this.endTimer = 1.8
      if (this.battle.status === 'won') sfx.capture()
      else sfx.defeat()
    }
    if (this.ended) {
      this.endTimer -= dt
      if (this.endTimer <= 0) this.finishBattle()
    }
  }

  private syncControls(): void {
    this.hud?.setControls({ speed: this.speed, paused: this.paused })
  }

  /** 一屏装下整个战场需要的缩放（CSS 像素单位，不含 dpr） */
  private fitZoom(): number {
    const bounds = this.fieldBounds
    if (!bounds) return MIN_ZOOM
    const dpr = renderScale()
    return fitZoomFor(
      { x: bounds.x, y: bounds.y, w: bounds.w, h: bounds.h },
      this.scale.width / dpr,
      this.scale.height / dpr,
      FIT_PAD,
    )
  }

  /**
   * 相机可移动范围必须至少覆盖当前视口。
   *
   * Phaser 会把相机 scroll 夹在 bounds 内：当战场包围盒比视口还小时，
   * 缩到最小后相机被锁死，画面既拖不动也不会居中。
   * 这里按当前 zoom 反推视口的世界尺寸，取包围盒与视口的较大者。
   */
  private refreshCameraBounds(): void {
    const world = this.fieldBounds
    if (!world) return
    const camera = this.cameras.main
    const viewW = this.scale.width / camera.zoom
    const viewH = this.scale.height / camera.zoom
    const pad = 520
    const w = Math.max(world.w + pad * 2, viewW)
    const h = Math.max(world.h + pad * 2, viewH)
    const cx = world.x + world.w / 2
    const cy = world.y + world.h / 2
    camera.setBounds(cx - w / 2, cy - h / 2, w, h)
  }

  /** 视口变化后重算缩放下限，避免改窗口/转屏之后又有星球出不了镜 */
  private applyZoomLimits(): void {
    this.minZoom = this.fieldBounds ? Math.min(MIN_ZOOM, this.fitZoom()) : MIN_ZOOM
    const camera = this.cameras.main
    const min = this.minZoom * renderScale()
    if (camera.zoom < min) camera.setZoom(min)
    this.refreshCameraBounds()
  }

  /** 放弃战果：暂停并二次确认，确认后直接回首页，存档停在上一场结束时的营地 */
  private openAbandonConfirm(): void {
    if (this.confirmEl) return
    this.pausedBeforeConfirm = this.paused
    this.paused = true
    this.syncControls()

    const overlay = document.createElement('div')
    overlay.className = 'battle-confirm'

    const card = document.createElement('div')
    card.className = 'start-confirm-card'

    const title = document.createElement('div')
    title.className = 'start-confirm-title'
    title.textContent = t().abandonTitle

    const body = document.createElement('div')
    body.className = 'start-confirm-body'
    body.textContent = t().abandonBody

    const actions = document.createElement('div')
    actions.className = 'start-confirm-actions'

    const keep = document.createElement('button')
    keep.type = 'button'
    keep.className = 'start-btn'
    keep.textContent = t().abandonKeep
    keep.addEventListener('click', () => this.closeAbandonConfirm())

    const giveUp = document.createElement('button')
    giveUp.type = 'button'
    giveUp.className = 'start-btn start-btn--danger'
    giveUp.textContent = t().abandonOk
    giveUp.addEventListener('click', () => this.leaveBattle())

    actions.append(keep, giveUp)
    card.append(title, body, actions)
    overlay.append(card)
    overlay.addEventListener('pointerdown', (event) => {
      if (event.target === overlay) this.closeAbandonConfirm()
    })
    document.body.append(overlay)
    this.confirmEl = overlay
    keep.focus()
  }

  private closeAbandonConfirm(): void {
    if (!this.confirmEl) return
    this.confirmEl.remove()
    this.confirmEl = null
    this.paused = this.pausedBeforeConfirm
    this.syncControls()
  }

  private leaveBattle(): void {
    this.closeAbandonConfirm()
    sfx.ui()
    this.scene.start('Start')
  }

  private finishBattle(): void {
    if (this.finished) return
    this.finished = true

    const run = this.run
    if (!run) return

    if (this.galaxyMode) {
      applyBattleResult(run.galaxy, this.localToGalaxy, this.battle.planets)

      // 红方只读取本场“战场上看得见”的遥测，做跨场评估；换星图时随 EnemyState 一起重置
      if (run.enemy) {
        ingestBattleReport(run.enemy, this.battle.telemetry(), this.battle.status === 'won')
      }

      if (this.battle.status === 'won') {
        const captured = this.battle.planets.filter((planet) => planet.owner === OWNER.player).length
        const gold = this.battle.planets.filter(
          (planet) => planet.owner === OWNER.player && planet.gold,
        ).length
        run.credits += battleCredits(true, captured, this.battle.time, gold, run.battleIndex)
      } else {
        // 失败也给保底，避免输一场后彻底没钱补强
        run.credits += battleCredits(false, 0, this.battle.time, 0, run.battleIndex)
      }

      run.battleIndex += 1
      run.level = run.battleIndex + 1
      run.rerolls = 0
      run.levelStartCredits = run.credits
      run.result = missionStatus(run.galaxy)

      if (run.result !== 'running') {
        // 任务结束：归档战绩并进入结算页
        const result = run.result
        void archiveRun(run, result)
          .then((record) => {
            clearRun()
            this.scene.start('Result', { record })
          })
          .catch(() => {
            clearRun()
            this.scene.start('Start')
          })
        return
      }

      run.battlefield = selectBattlefield(run.galaxy, run.battleIndex)
      if (!run.battlefield) {
        clearRun()
        this.scene.start('Start')
        return
      }
      // 红方也按自己的军工账本经营：结算收入、逛自己的商店、把新机型铺回星球
      if (run.enemy) runEnemyTurn(run.enemy, run.galaxy, run.seed, run.battleIndex)
      saveRun(run)
      this.scene.start('Shop')
      return
    }

    // 经典模式
    if (this.battle.status === 'won') {
      const captured = this.battle.planets.filter((planet) => planet.owner === OWNER.player).length
      const gold = this.battle.planets.filter(
        (planet) => planet.owner === OWNER.player && planet.gold,
      ).length
      run.credits += creditsFor(captured, this.battle.time, gold)
      run.level += 1
      run.rerolls = 0
      run.levelStartCredits = run.credits
      saveRun(run)
    } else {
      clearRun()
    }

    this.scene.start('Shop')
  }

  // ------------------------------------------------------------ 渲染

  private renderWorld(): void {
    const displayWidth = this.scale.displaySize.width
    this.cssPerWorld = this.cameras.main.zoom * (displayWidth / Math.max(1, this.scale.width))
    this.planetRenderer.sync(this.battle, this.cssPerWorld, this.time.now / 1000)
    this.zoneRenderer.sync(this.battle)
    this.laneRenderer.sync(this.battle)
    this.shipRenderer.sync(this.battle)
    this.minimap?.setVisible(this.cameras.main.zoom > 0.95)
  }

  private handleEvents(): void {
    for (const event of this.battle.drainEvents()) {
      if (event.kind === 'hit') {
        if (this.lowDetail) continue
        this.effects.hit(event.x, event.y)
        sfx.hit()
      } else if (event.kind === 'kill') {
        this.effects.kill(event.x, event.y)
        if (!this.lowDetail) sfx.kill()
      } else if (event.kind === 'capture') {
        const planet = this.battle.planets[event.planetId]
        if (planet) {
          this.cameras.main.shake(120, 0.002)
          this.effects.kill(planet.x, planet.y)
          sfx.capture()
        }
      }
    }
  }

  /** 相位线：淡色底图，告诉玩家哪些星球之间可以建线 */
  private drawPhaseLinks(): void {
    const g = this.phaseGfx
    g.clear()
    const byId = new Map(this.battle.planets.map((planet) => [planet.id, planet]))
    // 可修建的航道：同阵营连成同色线路，异阵营用淡奶油色，像地铁图里的浅色支线
    // 线头是圆的，并且在星球外留一小段空隙，不贴着星球画
    for (const link of this.battle.phaseGraph.links) {
      const a = byId.get(link.a)
      const b = byId.get(link.b)
      if (!a || !b) continue
      const dx = b.x - a.x
      const dy = b.y - a.y
      const len = Math.hypot(dx, dy) || 1
      const ux = dx / len
      const uy = dy / len
      const from = a.r + 10
      const to = b.r + 10
      if (len <= from + to + 6) continue

      const sameOwner = a.owner === b.owner && a.owner !== OWNER.neutral
      const width = sameOwner ? 4 : 3.5
      // 不透明：线帽和线身用同一块实色，端头就不会叠出两个亮点
      const color = sameOwner ? shade(ownerColor(a.owner), 0.42) : 0x232329

      g.lineStyle(width, color, 1)
      const x0 = a.x + ux * from
      const y0 = a.y + uy * from
      const x1 = b.x - ux * to
      const y1 = b.y - uy * to
      g.lineBetween(x0, y0, x1, y1)
      // 圆头线帽
      g.fillStyle(color, 1)
      g.fillCircle(x0, y0, width / 2)
      g.fillCircle(x1, y1, width / 2)
    }
  }

  private drawDrag(): void {
    const g = this.dragGfx
    g.clear()
    if (!this.drag) {
      this.lastChargeTier = 1
      this.phaseHint.setVisible(false)
      return
    }

    const source = this.battle.planets[this.drag.sourceId]
    if (!source) {
      this.phaseHint.setVisible(false)
      return
    }

    const held = (this.time.now - this.drag.holdStart) / 1000
    const batch = this.drag.moved ? this.drag.batch : this.batchForHold(held)

    if (batch !== this.lastChargeTier) {
      this.lastChargeTier = batch
      sfx.charge(batch)
    }

    // 悬浮线段：直观显示当前蓄力档位，替代原来的环绕进度圈
    this.drawChargePips(g, source, batch)

    if (!this.drag.moved) {
      this.phaseHint.setVisible(false)
      return
    }

    const width = batch <= 1 ? 1 : batch === 2 ? 3 : batch === 3 ? 6 : 10
    const { target, invalid } = this.raycastDrag(source, this.drag.x, this.drag.y)
    const color = invalid ? 0xff6b81 : COLORS.player
    g.lineStyle(width, color, invalid ? 0.65 : 0.45)
    g.lineBetween(source.x, source.y, this.drag.x, this.drag.y)

    if (invalid) {
      g.lineStyle(2, 0xff6b81, 0.95)
      g.strokeCircle(invalid.x, invalid.y, invalid.r + 10)
      this.phaseHint.setText(t().phaseTooFar)
      this.phaseHint.setPosition(invalid.x, invalid.y - invalid.r - 18)
      this.phaseHint.setVisible(true)
    } else {
      this.phaseHint.setVisible(false)
      if (target) {
        g.lineStyle(1.5, COLORS.player, 0.9)
        g.strokeCircle(target.x, target.y, target.r + 8)
      }
    }
  }

  /** 星球上方悬浮的蓄力刻度：4 段线段，亮起的段数 = 当前兵力档位 */
  private drawChargePips(g: Phaser.GameObjects.Graphics, source: Planet, batch: number): void {
    const tiers = [1, 2, 3, 5]
    const level = Math.max(1, tiers.indexOf(batch) + 1)
    const scale = 1 / Math.max(0.15, this.cssPerWorld)
    const segW = 10 * scale
    const segH = 4 * scale
    const gap = 4 * scale
    const total = tiers.length * segW + (tiers.length - 1) * gap
    const x0 = source.x - total / 2
    const y = source.y - source.r - 18 * scale

    // 暗色衬底，避免压在高亮星球上时看不清
    const pad = 4 * scale
    g.fillStyle(0x000000, 0.32)
    g.fillRoundedRect(x0 - pad, y - pad, total + pad * 2, segH + pad * 2, (segH + pad * 2) / 2)

    for (let i = 0; i < tiers.length; i++) {
      const active = i < level
      g.fillStyle(COLORS.player, active ? 0.95 : 0.2)
      g.fillRoundedRect(x0 + i * (segW + gap), y, segW, segH, segH / 2)
    }
  }

  private syncHud(): void {
    if (!this.hud) return
    let mine = 0
    let theirs = 0
    for (const planet of this.battle.planets) {
      if (planet.owner === OWNER.player) mine += garrisonCount(planet)
      else if (planet.owner === OWNER.enemy) theirs += garrisonCount(planet)
    }
    this.hud.update({
      level: this.levelNumber,
      playerGarrison: mine,
      enemyGarrison: theirs,
      status: this.battle.status,
    })
  }

  // ------------------------------------------------------------ 输入

  private bindInput(): void {
    this.input.on('pointerdown', (pointer: Phaser.Input.Pointer) => this.onPointerDown(pointer))
    this.input.on('pointermove', (pointer: Phaser.Input.Pointer) => this.onPointerMove(pointer))
    this.input.on('pointerup', (pointer: Phaser.Input.Pointer) => this.onPointerUp(pointer))
    this.input.on(
      'wheel',
      (_p: Phaser.Input.Pointer, _over: unknown, _dx: number, dy: number) => {
        const camera = this.cameras.main
        const factor = dy > 0 ? 0.9 : 1.1
        camera.setZoom(
          Phaser.Math.Clamp(
            camera.zoom * factor,
            this.minZoom * renderScale(),
            MAX_ZOOM * renderScale(),
          ),
        )
        this.refreshCameraBounds()
      },
    )
  }

  private worldPoint(pointer: Phaser.Input.Pointer): { x: number; y: number } {
    const point = this.cameras.main.getWorldPoint(pointer.x, pointer.y)
    return { x: point.x, y: point.y }
  }

  private onPointerDown(pointer: Phaser.Input.Pointer): void {
    sfx.resume()
    this.pointers.set(pointer.id, { x: pointer.x, y: pointer.y })

    // 双指进入缩放模式，取消派兵与平移
    if (this.pointers.size >= 2) {
      this.pinchDistance = this.pointerDistance()
      this.drag = null
      this.panning = false
      return
    }

    const point = this.worldPoint(pointer)
    const planet = this.planetAt(point.x, point.y)

    if (planet && planet.owner === OWNER.player) {
      this.drag = {
        sourceId: planet.id,
        holdStart: this.time.now,
        moved: false,
        batch: 1,
        x: point.x,
        y: point.y,
      }
      return
    }

    // 点管线任意位置：能拆就弹出气泡 ×；交战/对外航线点击无反应
    const lane = this.battle.laneAt(point.x, point.y, 26, OWNER.player)
    if (lane) {
      if (this.battle.canRemoveLane(lane) || this.battle.canRecallLane(lane)) this.showLaneBubble(lane.id, point.x, point.y)
      return
    }

    this.panning = true
    this.panX = pointer.x
    this.panY = pointer.y
  }

  private onPointerMove(pointer: Phaser.Input.Pointer): void {
    if (this.pointers.has(pointer.id)) {
      this.pointers.set(pointer.id, { x: pointer.x, y: pointer.y })
    }

    if (this.pointers.size >= 2) {
      const distance = this.pointerDistance()
      if (this.pinchDistance > 0 && distance > 0) {
        const camera = this.cameras.main
        camera.setZoom(
          Phaser.Math.Clamp(
            camera.zoom * (distance / this.pinchDistance),
            this.minZoom * renderScale(),
            MAX_ZOOM * renderScale(),
          ),
        )
        this.refreshCameraBounds()
      }
      this.pinchDistance = distance
      return
    }

    const point = this.worldPoint(pointer)

    if (this.drag) {
      const source = this.battle.planets[this.drag.sourceId]
      this.drag.x = point.x
      this.drag.y = point.y
      if (!this.drag.moved && source && distance(source.x, source.y, point.x, point.y) > 8) {
        this.drag.moved = true
        const held = (this.time.now - this.drag.holdStart) / 1000
        this.drag.batch = this.batchForHold(held)
      }
      return
    }

    if (this.panning) {
      const camera = this.cameras.main
      camera.scrollX -= (pointer.x - this.panX) / camera.zoom
      camera.scrollY -= (pointer.y - this.panY) / camera.zoom
      this.panX = pointer.x
      this.panY = pointer.y
    }
  }

  private onPointerUp(pointer: Phaser.Input.Pointer): void {
    this.pointers.delete(pointer.id)
    if (this.pointers.size < 2) this.pinchDistance = 0
    if (this.pointers.size > 0) {
      this.drag = null
      this.panning = false
      return
    }

    if (this.drag) {
      const source = this.battle.planets[this.drag.sourceId]
      if (source) {
        if (this.drag.moved) {
          const { target } = this.raycastDrag(source, this.drag.x, this.drag.y)
          if (target && target.id !== source.id) {
            const lane = this.battle.orderLane(source.id, target.id, this.drag.batch)
            if (lane) sfx.ui()
          }
        } else if (this.time.now - this.drag.holdStart < 220) {
          this.openWheel(source, pointer)
        }
      }
      this.drag = null
    }
    this.panning = false
  }

  /** 管线中点 × 的命中测试：只有这里可以拆线，线身不响应 */
  /** 点管线后弹出气泡 ×：再点这个 × 才真正拆线 */
  private showLaneBubble(laneId: number, wx: number, wy: number): void {
    const bubble = this.laneBubble
    if (!bubble) return

    const size = 40
    const point = this.worldToScreen(wx, wy)
    const left = Phaser.Math.Clamp(point.x - size / 2, 8, window.innerWidth - size - 8)
    let top = point.y - size - 14
    if (top < 8) top = point.y + 14
    top = Phaser.Math.Clamp(top, 8, window.innerHeight - size - 8)

    this.bubbleLaneId = laneId
    bubble.style.left = `${left}px`
    bubble.style.top = `${top}px`
    bubble.style.display = 'flex'
  }

  private hideLaneBubble(): void {
    if (!this.laneBubble) return
    this.bubbleLaneId = -1
    this.laneBubble.style.display = 'none'
  }

  private worldToScreen(x: number, y: number): { x: number; y: number } {
    const cam = this.cameras.main
    const rect = this.game.canvas.getBoundingClientRect()
    const nx = (x - cam.worldView.x) / Math.max(1, cam.worldView.width)
    const ny = (y - cam.worldView.y) / Math.max(1, cam.worldView.height)
    return { x: rect.left + nx * rect.width, y: rect.top + ny * rect.height }
  }

  private pointerDistance(): number {
    const values = [...this.pointers.values()]
    const a = values[0]
    const b = values[1]
    if (!a || !b) return 0
    return Math.hypot(a.x - b.x, a.y - b.y)
  }

  private openWheel(planet: Planet, pointer: Phaser.Input.Pointer): void {
    if (!this.wheel) return
    const event = pointer.event as PointerEvent | undefined
    const x = event?.clientX ?? window.innerWidth / 2
    const y = event?.clientY ?? window.innerHeight / 2
    const cards = this.run
      ? this.run.roster.slots.map((slot) => ({ typeId: slot.typeId, tier: slot.tier }))
      : []
    const current = { typeId: planet.activeType, tier: planet.activeTier ?? 1 }
    this.wheel.open(x, y, current, cards, (card) => {
      this.battle.setActiveType(planet.id, card.typeId, card.tier)
      sfx.ui()
    })
  }

  // ------------------------------------------------------------ 工具

  private batchForHold(heldSeconds: number): number {
    let batch = 1
    for (const tier of CHARGE_TIERS) {
      if (heldSeconds >= tier.at) batch = tier.batch
    }
    return batch
  }

  private planetAt(x: number, y: number): Planet | null {
    return pickPlanetAt(this.battle.planets, x, y, HIT_SCALE)
  }

  /**
   * 拖拽终点判定：起点固定为按下的那颗星，终点只由指针落点决定。
   *
   * 之前是"沿线段穿透"——途经的己方星也会被当成发兵源，
   * 于是 A→C 的路径擦过 B 时会顺带建出 B→C，属于不该有的中间影响。
   */
  private raycastDrag(
    source: Planet,
    x: number,
    y: number,
  ): { target: Planet | null; sources: number[]; invalid: Planet | null } {
    const hovered = this.planetAt(x, y)
    if (hovered && hovered.id !== source.id && !this.battle.areAdjacent(source.id, hovered.id)) {
      return { target: null, sources: [source.id], invalid: hovered }
    }

    const direct = pickDragTarget(source, this.battle.planets, x, y, HIT_SCALE)
    if (direct && direct.id !== source.id) {
      if (this.battle.areAdjacent(source.id, direct.id)) {
        return { target: direct, sources: [source.id], invalid: null }
      }
      return { target: null, sources: [source.id], invalid: direct }
    }

    // 指针没落在合法目标上：吸附到离指针最近的相位线邻居
    let best: Planet | null = null
    let bestDist = Infinity
    for (const planet of this.battle.neighborsOf(source.id)) {
      const dist = Math.hypot(planet.x - x, planet.y - y)
      if (dist < bestDist) {
        bestDist = dist
        best = planet
      }
    }
    const snapRadius = Math.max(70, source.r * 2.5)
    return {
      target: best && bestDist <= snapRadius ? best : null,
      sources: [source.id],
      invalid: null,
    }
  }
}
