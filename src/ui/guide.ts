import { getLang, t } from '../i18n'
import { guideArtDrag, guideArtRecall, guideArtReverse, guideArtType } from './guideArt'

type GuideSection = {
  title: string
  text: string
  art: () => string
}

type GuideCopy = {
  title: string
  sections: GuideSection[]
  tipsTitle: string
  tips: string[]
}

const COPY: Record<'zh' | 'en', GuideCopy> = {
  zh: {
    title: '玩法说明',
    sections: [
      {
        title: '连线出兵',
        text:
          '按住己方蓝色星球，拖到目标星球后松手，就会建立管线并开始出兵。按住时间越长，一次出兵的批次越大。拖到空白处松手则取消。',
        art: guideArtDrag,
      },
      {
        title: '反拖转向',
        text:
          '两颗星球之间始终只有一条管线。想从另一端打回去时，直接从另一端朝原来的星球拖一次并松手，方向会直接反转，在途舰船也会掉头，不会多出一条线。',
        art: guideArtReverse,
      },
      {
        title: '断线与撤回',
        text:
          '点击自己的管线，出现 × 后点它即可断开己方两星之间的内部管线。进攻中立星时，点击管线可以撤回兵力；红蓝交战的管线不会提供断开或撤回操作，必须打出结果。',
        art: guideArtRecall,
      },
      {
        title: '切换生产机型',
        text:
          '轻点己方星球（不要拖动），会弹出机型轮盘；点选一种机型，这颗星球之后就会生产该机型。',
        art: guideArtType,
      },
    ],
    tipsTitle: '怎样算赢',
    tips: [
      '用连线出兵，把战场内所有行星都占领成蓝色，这场战斗就结束。',
      '红方行星全部清空，任务胜利（剩下的中立星不用再打）。',
      '你没有任何己方星球，任务失败。',
      '每场战场里都有红方；对面只剩远处一小片时，那片战场会一起并进来。',
      '战斗中可以用滚轮或双指缩放，拖动空白区域平移视角，方便查看战场两端。',
    ],
  },
  en: {
    title: 'How to Play',
    sections: [
      {
        title: 'Draw a lane',
        text:
          'Press on one of your blue planets, drag to the target planet, then release to create a lane and start deploying. Hold longer for a bigger batch. Release over empty space to cancel.',
        art: guideArtDrag,
      },
      {
        title: 'Reverse a lane',
        text:
          'There is only ever one lane between two planets. To push back from the other side, drag from the other planet in the opposite direction and release. The lane reverses and ships in transit turn around; no second lane is created.',
        art: guideArtReverse,
      },
      {
        title: 'Cut or recall',
        text:
          'Click your own lane, then click the × bubble to cut an internal lane between two of your planets. Lanes attacking neutral planets can be recalled. Blue-vs-red lanes offer neither option and must fight to a result.',
        art: guideArtRecall,
      },
      {
        title: 'Switch production',
        text:
          'Tap one of your planets without dragging to open the ship wheel, then pick a type. That planet will produce the chosen ship from then on.',
        art: guideArtType,
      },
    ],
    tipsTitle: 'How to win',
    tips: [
      'Deploy ships through lanes and capture every planet in the battlefield as blue to finish the battle.',
      'Wipe out every red planet to win the mission (leftover neutral planets do not need to be taken).',
      'If you have no planets left, the mission is lost.',
      'Every battlefield has an opponent; if red only holds a far-off patch, that battleground is merged in.',
      'During battle, zoom with the mouse wheel or a pinch, and drag empty space to pan across the battlefield.',
    ],
  },

}

export interface GuideCallbacks {
  onClose(): void
}

export class GuidePanel {
  readonly root: HTMLDivElement
  private readonly onKeyDown: (event: KeyboardEvent) => void

  constructor(parent: HTMLElement, private readonly callbacks: GuideCallbacks) {
    const copy = COPY[getLang()]

    this.root = document.createElement('div')
    this.root.className = 'guide'
    this.root.addEventListener('pointerdown', (event) => {
      if (event.target === this.root) this.close()
    })

    const card = document.createElement('div')
    card.className = 'guide-card'

    const head = document.createElement('div')
    head.className = 'guide-head'
    const title = document.createElement('div')
    title.className = 'guide-title'
    title.textContent = copy.title
    const close = document.createElement('button')
    close.type = 'button'
    close.className = 'guide-close'
    close.textContent = t().close
    close.addEventListener('click', () => this.close())
    head.append(title, close)

    const body = document.createElement('div')
    body.className = 'guide-body'

    const grid = document.createElement('div')
    grid.className = 'guide-grid'
    for (const section of copy.sections) {
      const node = document.createElement('section')
      node.className = 'guide-section'
      const art = document.createElement('div')
      art.className = 'guide-art'
      art.innerHTML = section.art()
      const text = document.createElement('div')
      text.className = 'guide-copy'
      const heading = document.createElement('h3')
      heading.textContent = section.title
      const paragraph = document.createElement('p')
      paragraph.textContent = section.text
      text.append(heading, paragraph)
      node.append(art, text)
      grid.append(node)
    }
    body.append(grid)

    const tips = document.createElement('div')
    tips.className = 'guide-tips'
    const tipsTitle = document.createElement('h3')
    tipsTitle.textContent = copy.tipsTitle
    tips.append(tipsTitle)
    const list = document.createElement('ul')
    for (const line of copy.tips) {
      const item = document.createElement('li')
      item.textContent = line
      list.append(item)
    }
    tips.append(list)
    body.append(tips)

    card.append(head, body)
    this.root.append(card)
    parent.append(this.root)

    this.onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') this.close()
    }
    document.addEventListener('keydown', this.onKeyDown)
  }

  private close(): void {
    this.callbacks.onClose()
  }

  destroy(): void {
    document.removeEventListener('keydown', this.onKeyDown)
    this.root.remove()
  }
}
