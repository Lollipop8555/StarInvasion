import type { GalaxyRecord } from '../game/records'
import { listRecords } from '../game/records'
import { battleLabel, t } from '../i18n'
import { GalaxyMap } from './galaxyMap'

export interface RecordsCallbacks {
  onClose(): void
}

/** 首页战绩：左侧星系列表，右侧只读星图 */
export class RecordsPanel {
  readonly root: HTMLDivElement
  private readonly listEl: HTMLDivElement
  private readonly detailEl: HTMLDivElement
  private readonly countEl: HTMLSpanElement
  private readonly map: GalaxyMap
  private readonly onKeyDown: (event: KeyboardEvent) => void
  private records: GalaxyRecord[] = []
  private selected = -1
  private disposed = false

  constructor(parent: HTMLElement, private readonly callbacks: RecordsCallbacks) {
    this.root = document.createElement('div')
    this.root.className = 'records'
    this.root.addEventListener('pointerdown', (event) => {
      if (event.target === this.root) this.close()
    })

    const card = document.createElement('div')
    card.className = 'records-card'

    const head = document.createElement('div')
    head.className = 'records-head'
    const title = document.createElement('div')
    title.className = 'records-title'
    title.textContent = t().records
    this.countEl = document.createElement('span')
    this.countEl.className = 'records-count'
    const close = document.createElement('button')
    close.type = 'button'
    close.className = 'records-close'
    close.textContent = t().close
    close.addEventListener('click', () => this.close())
    head.append(title, this.countEl, close)

    const body = document.createElement('div')
    body.className = 'records-body'
    this.listEl = document.createElement('div')
    this.listEl.className = 'records-list'
    const detail = document.createElement('div')
    detail.className = 'records-detail'
    this.detailEl = detail
    body.append(this.listEl, detail)

    card.append(head, body)
    this.root.append(card)
    parent.append(this.root)

    this.map = new GalaxyMap(detail, { onStart: () => undefined }, { embedded: true })

    this.onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') this.close()
    }
    document.addEventListener('keydown', this.onKeyDown)

    void this.load()
  }

  private async load(): Promise<void> {
    const records = await listRecords()
    if (this.disposed) return
    this.records = records
    this.renderList()
    if (records.length > 0) this.select(0)
  }

  private renderList(): void {
    this.listEl.replaceChildren()
    this.countEl.textContent = t().recordsCount(this.records.length)
    if (this.records.length === 0) {
      const empty = document.createElement('div')
      empty.className = 'records-empty'
      empty.textContent = t().recordsEmpty
      this.listEl.append(empty)
      const placeholder = document.createElement('div')
      placeholder.className = 'records-detail-empty'
      placeholder.textContent = t().recordsEmpty
      this.detailEl.append(placeholder)
      return
    }

    this.records.forEach((record, index) => {
      const item = document.createElement('button')
      item.type = 'button'
      item.className = `record-item record-item--${record.result}`
      item.classList.toggle('record-item--active', index === this.selected)
      item.addEventListener('click', () => this.select(index))

      const name = document.createElement('span')
      name.className = 'record-name'
      name.textContent = record.name

      const result = document.createElement('span')
      result.className = 'record-result'
      result.textContent =
        record.result === 'won'
          ? t().resultWon
          : record.result === 'lost'
            ? t().resultLost
            : t().resultAbandoned

      const meta = document.createElement('span')
      meta.className = 'record-meta'
      meta.textContent = `${battleLabel(record.battles)} · ${new Date(record.createdAt).toLocaleDateString()}`

      item.append(name, result, meta)
      this.listEl.append(item)
    })
  }

  private select(index: number): void {
    const record = this.records[index]
    if (!record) return
    this.selected = index
    for (const [i, item] of Array.from(this.listEl.children).entries()) {
      item.classList.toggle('record-item--active', i === index)
    }
    this.map.renderRecord({
      name: record.name,
      result: record.result,
      battles: record.battles,
      galaxy: record.galaxy,
    })
    this.map.show()
  }

  private close(): void {
    this.callbacks.onClose()
  }

  destroy(): void {
    this.disposed = true
    document.removeEventListener('keydown', this.onKeyDown)
    this.map.destroy()
    this.root.remove()
  }
}
