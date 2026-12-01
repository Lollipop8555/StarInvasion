import Phaser from 'phaser'
import { sfx } from '../audio/sfx'
import { CHARGE_TIERS, GAME_WIDTH, MAX_SHIPS, TICK, WORLD_HEIGHT, WORLD_WIDTH } from '../constants'
import { levelConfig } from '../data/levels'
import { t } from '../i18n'
import { creditsFor } from '../sim/economy'
import { Battle } from '../sim/battle'
import { distance, segmentCircleHit } from '../sim/math'
import { garrisonCount, unitHp } from '../sim/planet'
import { accumulate } from '../sim/resolve'
import { createRoster, ownedTypes } from '../run/roster'
import type { Planet } from '../sim/types'
import { OWNER } from '../sim/types'
import { clearRun, loadRun, saveRun } from '../store'
import type { RunState } from '../store'
import { COLORS } from '../view/palette'
import { Effects } from '../view/effects'
import { drawStars, makeStars } from '../view/starfield'
import type { Star } from '../view/starfield'
import { LaneRenderer } from '../view/LaneRenderer'
import { PlanetRenderer } from '../view/PlanetRenderer'
import { ShipRenderer } from '../view/ShipRenderer'
import { ZoneRenderer } from '../view/ZoneRenderer'
import { Hud } from '../ui/hud'
import { Minimap } from '../ui/minimap'
import { UnitWheel } from '../ui/unitWheel'

interface DragState {
  sourceId: number
  holdStart: number
  moved: boolean
  batch: number
  x: number
  y: number
}

const MIN_ZOOM = 0.7
const MAX_ZOOM = 2.2
const HIT_SCALE = 1.4

export class BattleScene extends Phaser.Scene {
  private battle!: Battle
  private planetRenderer!: PlanetRenderer
  private shipRenderer!: ShipRenderer
  private laneRenderer!: LaneRenderer
  private zoneRenderer!: ZoneRenderer
  private effects!: Effects
  private dragGfx!: Phaser.GameObjects.Graphics
  private starGfx!: Phaser.GameObjects.Graphics
  private stars: Star[] = []
  private hud: Hud | null = null
  private minimap: Minimap | null = null
  private wheel: UnitWheel | null = null

  private levelNumber = 1
  private run: RunState | null = null
  private ended = false
  private finished = false
  private endTimer = 0
  private accumulator = 0
  private speed = 1
  private paused = false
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
    this.drag = null
    this.panning = false

    if (!this.run) {
      if (!devLevel) {
        this.scene.start('Shop')
        return
      }
      // 开发用：没存档时按 URL 参数直接进关
      this.run = {
        seed: devSeed || 1234,
        level: devLevel,
        credits: 0,
        roster: createRoster('striker'),
        items: [],
        rerolls: 0,
        shopLocks: [null, null, null, null],
        levelStartCredits: 0,
      }
    }

    this.levelNumber = devLevel || this.run.level
    const seed = devSeed || this.run.seed

    this.cameras.main.setBackgroundColor(COLORS.bg)
    this.cameras.main.setBounds(0, 0, WORLD_WIDTH, WORLD_HEIGHT)
    this.cameras.main.setZoom(0.85)
    this.cameras.main.centerOn(WORLD_WIDTH / 2, WORLD_HEIGHT / 2)

    this.stars = makeStars(150, WORLD_WIDTH, WORLD_HEIGHT)
    this.starGfx = this.add.graphics().setDepth(-1)
    drawStars(this.starGfx, this.stars, 0)

    this.battle = new Battle({ seed, level: levelConfig(this.levelNumber) })
    const tiers: Partial<Record<string, number>> = {}
    // 同机型可以有多架不同阶，出兵用其中最高阶
    for (const slot of this.run.roster.slots) {
      const prev = tiers[slot.typeId] ?? 0
      if (slot.tier > prev) tiers[slot.typeId] = slot.tier
    }
    this.battle.setLoadout(accumulate(this.run.items, this.run.roster.slots.length), tiers)

    const home = this.battle.planets[this.battle.homePlanetId]
    const starter = this.run.roster.slots[0]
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

    this.planetRenderer = new PlanetRenderer(this, this.battle)
    this.zoneRenderer = new ZoneRenderer(this)
    this.laneRenderer = new LaneRenderer(this)
    this.shipRenderer = new ShipRenderer(this, MAX_SHIPS)
    this.effects = new Effects(this)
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
        onMute: () => {
          sfx.setMuted(!sfx.isMuted)
          sfx.ui()
          this.syncControls()
        },
      })
      this.minimap = new Minimap(uiRoot, (x, y) => this.cameras.main.centerOn(x, y))
      this.wheel = new UnitWheel(uiRoot)
      this.syncControls()
    }

    // 拆线气泡：点管线任意位置出现，再点 × 才真正断开
    const bubble = document.createElement('button')
    bubble.type = 'button'
    bubble.className = 'lane-bubble'
    bubble.setAttribute('aria-label', t().cutLane)
    bubble.innerHTML =
      '<svg viewBox="0 0 18 18" aria-hidden="true"><path d="M5 5 L13 13 M13 5 L5 13" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>'
    bubble.addEventListener('click', () => {
      const id = this.bubbleLaneId
      this.hideLaneBubble()
      if (id >= 0 && this.battle.removeLane(id)) sfx.ui()
    })
    document.body.append(bubble)
    this.laneBubble = bubble
    document.addEventListener('pointerdown', this.onDocPointerDown, true)

    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.hud?.destroy()
      this.minimap?.destroy()
      this.wheel?.destroy()
      this.hud = null
      this.minimap = null
      this.wheel = null
      document.removeEventListener('pointerdown', this.onDocPointerDown, true)
      this.laneBubble?.remove()
      this.laneBubble = null
      this.bubbleLaneId = -1
    })

    this.bindInput()
  }

  override update(_time: number, delta: number): void {
    const dt = Math.min(delta / 1000, 0.1)

    if (!this.paused && this.battle.status === 'running') {
      this.accumulator += dt * this.speed
      let steps = 0
      while (this.accumulator >= TICK && steps < 4) {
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
    this.hud?.setControls({ speed: this.speed, paused: this.paused, muted: sfx.isMuted })
  }

  private finishBattle(): void {
    if (this.finished) return
    this.finished = true

    const run = this.run
    if (!run) return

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
    this.cssPerWorld = this.cameras.main.zoom * (this.scale.displaySize.width / GAME_WIDTH)
    this.planetRenderer.sync(this.battle, this.cssPerWorld, this.time.now / 1000)
    this.zoneRenderer.sync(this.battle)
    this.laneRenderer.sync(this.battle)
    this.shipRenderer.sync(this.battle)
    this.minimap?.setVisible(this.cameras.main.zoom > 0.95)
  }

  private handleEvents(): void {
    for (const event of this.battle.drainEvents()) {
      if (event.kind === 'hit') {
        this.effects.hit(event.x, event.y)
        sfx.hit()
      } else if (event.kind === 'kill') {
        this.effects.kill(event.x, event.y)
        sfx.kill()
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

  private drawDrag(): void {
    const g = this.dragGfx
    g.clear()
    if (!this.drag) {
      this.lastChargeTier = 1
      return
    }

    const source = this.battle.planets[this.drag.sourceId]
    if (!source) return

    const held = (this.time.now - this.drag.holdStart) / 1000
    const batch = this.drag.moved ? this.drag.batch : this.batchForHold(held)

    if (batch !== this.lastChargeTier) {
      this.lastChargeTier = batch
      sfx.charge(batch)
    }

    // 悬浮线段：直观显示当前蓄力档位，替代原来的环绕进度圈
    this.drawChargePips(g, source, batch)

    if (!this.drag.moved) return

    const width = batch <= 1 ? 1 : batch === 2 ? 3 : batch === 3 ? 6 : 10
    g.lineStyle(width, COLORS.player, 0.45)
    g.lineBetween(source.x, source.y, this.drag.x, this.drag.y)

    const { target, sources } = this.raycastDrag(source, this.drag.x, this.drag.y)
    if (sources.length > 1) {
      for (const id of sources) {
        const planet = this.battle.planets[id]
        if (!planet) continue
        g.lineStyle(1, COLORS.player, 0.55)
        g.strokeCircle(planet.x, planet.y, planet.r + 4)
      }
    }
    if (target) {
      g.lineStyle(1.5, COLORS.player, 0.9)
      g.strokeCircle(target.x, target.y, target.r + 8)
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
    let playerShips = 0
    let enemyShips = 0
    for (const zone of this.battle.zones) {
      playerShips += zone.occupancy[0]
      enemyShips += zone.occupancy[1]
    }
    this.hud.update({
      level: this.levelNumber,
      playerGarrison: mine,
      enemyGarrison: theirs,
      playerShips,
      enemyShips,
      cap: this.battle.cap,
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
        camera.setZoom(Phaser.Math.Clamp(camera.zoom * factor, MIN_ZOOM, MAX_ZOOM))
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
      if (this.battle.canRemoveLane(lane)) this.showLaneBubble(lane.id, point.x, point.y)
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
          Phaser.Math.Clamp(camera.zoom * (distance / this.pinchDistance), MIN_ZOOM, MAX_ZOOM),
        )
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
          const { target, sources } = this.raycastDrag(source, this.drag.x, this.drag.y)
          if (target) {
            for (const from of sources) {
              if (from !== target.id) this.battle.addLane(from, target.id, this.drag.batch)
            }
            sfx.ui()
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
    const owned = this.run ? ownedTypes(this.run.roster) : []
    this.wheel.open(x, y, planet.activeType, owned, (type) => {
      this.battle.setActiveType(planet.id, type)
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
    for (const planet of this.battle.planets) {
      const radius = planet.r * HIT_SCALE
      const dx = x - planet.x
      const dy = y - planet.y
      if (dx * dx + dy * dy <= radius * radius) return planet
    }
    return null
  }

  /**
   * 沿拖拽线段结算：途经己方星 → 加入发兵源；遇到敌/中立星 → 成为终点并截断。
   */
  private raycastDrag(
    source: Planet,
    x: number,
    y: number,
  ): { target: Planet | null; sources: number[] } {
    const hits: Array<{ planet: Planet; t: number }> = []
    for (const planet of this.battle.planets) {
      if (planet.id === source.id) continue
      const t = segmentCircleHit(
        source.x,
        source.y,
        x,
        y,
        planet.x,
        planet.y,
        planet.r * HIT_SCALE,
      )
      if (t >= 0) hits.push({ planet, t })
    }
    hits.sort((a, b) => a.t - b.t)

    const sources = [source.id]
    for (const hit of hits) {
      if (hit.planet.owner === OWNER.player) {
        sources.push(hit.planet.id)
        continue
      }
      return { target: hit.planet, sources }
    }
    return { target: this.planetAt(x, y), sources }
  }
}
