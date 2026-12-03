import Phaser from 'phaser'
import { WORLD_HEIGHT, WORLD_WIDTH, renderScale } from '../constants'
import type { GalaxyRecord } from '../game/records'
import { ResultPanel } from '../ui/result'
import { COLORS } from '../view/palette'
import { drawDust, drawStars, makeDust, makeStars } from '../view/starfield'
import type { Star } from '../view/starfield'

/** 任务结算：星系全同色后展示战绩与星图 */
export class ResultScene extends Phaser.Scene {
  private panel: ResultPanel | null = null
  private stars: Star[] = []
  private starGfx: Phaser.GameObjects.Graphics | null = null
  private record: GalaxyRecord | null = null

  constructor() {
    super('Result')
  }

  create(data: { record?: GalaxyRecord }): void {
    this.cameras.main.setBackgroundColor(COLORS.bg)
    this.cameras.main.setZoom(renderScale())
    this.cameras.main.centerOn(WORLD_WIDTH / 2, WORLD_HEIGHT / 2)
    this.stars = makeStars(150, WORLD_WIDTH, WORLD_HEIGHT)
    drawDust(
      this.add.graphics().setDepth(-2),
      makeDust(2600, 1600, 1, WORLD_WIDTH / 2 - 1300, WORLD_HEIGHT / 2 - 800),
    )
    this.starGfx = this.add.graphics().setDepth(-1)
    drawStars(this.starGfx, this.stars, 0)

    this.record = data?.record ?? null
    if (!this.record) {
      this.scene.start('Start')
      return
    }

    const uiRoot = document.getElementById('ui')
    if (uiRoot) {
      this.panel = new ResultPanel(uiRoot, this.record, () => this.scene.start('Start'))
    }

    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.panel?.destroy()
      this.panel = null
    })
  }

  override update(time: number): void {
    if (this.starGfx) drawStars(this.starGfx, this.stars, time / 1000)
  }
}
