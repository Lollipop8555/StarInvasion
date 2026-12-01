import Phaser from 'phaser'
import type { Battle } from '../sim/battle'
import type { UnitTypeId } from '../sim/types'
import { OWNER } from '../sim/types'
import { ownerColor } from './palette'
import { TEX } from './textures'

const TEXTURE_BY_TYPE: Record<UnitTypeId, string> = {
  scout: TEX.scout,
  guard: TEX.guard,
  striker: TEX.striker,
  drone: TEX.drone,
  colony: TEX.colony,
  jammer: TEX.jammer,
}

/** 飞船：与 sim 飞船数组按下标一一对应，用可见性做对象池。 */
export class ShipRenderer {
  private readonly sprites: Phaser.GameObjects.Image[] = []

  constructor(scene: Phaser.Scene, capacity: number) {
    for (let i = 0; i < capacity; i++) {
      this.sprites.push(scene.add.image(0, 0, TEX.scout).setVisible(false).setDepth(3))
    }
  }

  sync(battle: Battle): void {
    for (let i = 0; i < this.sprites.length; i++) {
      const sprite = this.sprites[i] as Phaser.GameObjects.Image
      const ship = battle.ships[i]

      if (!ship || !ship.alive) {
        if (sprite.visible) sprite.setVisible(false)
        continue
      }

      if (!sprite.visible) sprite.setVisible(true)
      const texture = ship.gen > 0 ? TEX.droneChild : TEXTURE_BY_TYPE[ship.typeId]
      if (sprite.texture.key !== texture) sprite.setTexture(texture)
      sprite.setPosition(ship.x, ship.y)

      if (ship.vx !== 0 || ship.vy !== 0) {
        sprite.setRotation(Math.atan2(ship.vy, ship.vx))
      }

      const tint = ownerColor(ship.owner)
      if (sprite.tintTopLeft !== tint) sprite.setTint(tint)

      // 交战中略放大并提高不透明度，便于辨认
      sprite.setAlpha(ship.state === 'queued' ? 0.45 : ship.owner === OWNER.enemy ? 0.95 : 1)
    }
  }
}
