import { galaxyStats } from '../game/galaxy'
import type { GalaxyRecord } from '../game/records'
import { t } from '../i18n'
import { GalaxyMap } from './galaxyMap'

/** 任务结算页：整张星系同色后的结果与星图 */
export class ResultPanel {
  readonly root: HTMLDivElement
  private readonly map: GalaxyMap

  constructor(parent: HTMLElement, record: GalaxyRecord, onHome: () => void) {
    this.root = document.createElement('div')
    this.root.className = 'result'

    const card = document.createElement('div')
    card.className = 'result-card'

    const head = document.createElement('div')
    head.className = 'result-head'
    const tag = document.createElement('span')
    tag.className = 'tag'
    tag.textContent = t().galaxyLabel
    const title = document.createElement('div')
    title.className = `result-title result-title--${record.result}`
    title.textContent = record.result === 'won' ? t().resultMissionWon : t().resultMissionLost
    const summary = document.createElement('div')
    summary.className = 'result-summary'
    const stats = galaxyStats(record.galaxy)
    summary.textContent =
      `${t().resultSummary(record.name, record.battles)} · ` +
      `${t().recordHint(stats.fought, stats.total)}`
    head.append(tag, title, summary)

    const mapWrap = document.createElement('div')
    mapWrap.className = 'result-map'

    const actions = document.createElement('div')
    actions.className = 'result-actions'
    const home = document.createElement('button')
    home.type = 'button'
    home.className = 'result-home'
    home.textContent = t().backHome
    home.addEventListener('click', onHome)
    actions.append(home)

    card.append(head, mapWrap, actions)
    this.root.append(card)
    parent.append(this.root)

    this.map = new GalaxyMap(mapWrap, { onStart: () => undefined }, { embedded: true })
    this.map.renderRecord({
      name: record.name,
      result: record.result,
      battles: record.battles,
      galaxy: record.galaxy,
    })
    this.map.show()
  }

  destroy(): void {
    this.map.destroy()
    this.root.remove()
  }
}
