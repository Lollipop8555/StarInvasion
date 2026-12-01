import { describe, expect, it } from 'vitest'
import {
  archiveRun,
  buildRecord,
  listRecords,
  resetRecordsForTests,
  uniqueGalaxyName,
} from '../src/game/records'
import { generateGalaxy } from '../src/game/galaxy'
import { battleLabel } from '../src/i18n'
import type { RunState } from '../src/store'

function makeRun(seed: number): RunState {
  const galaxy = generateGalaxy(seed)
  return {
    seed,
    name: galaxy.name,
    battleIndex: 3,
    level: 4,
    credits: 10,
    roster: { slots: [] },
    items: [],
    rerolls: 0,
    shopLocks: [null, null, null, null],
    levelStartCredits: 0,
    galaxy,
    battlefield: null,
    result: 'running',
  }
}

describe('战绩', () => {
  it('快照深拷贝，之后修改对局不影响记录', () => {
    const run = makeRun(40503)
    const record = buildRecord(run, 'abandoned')
    expect(record.name).toBe(run.name)
    expect(record.battles).toBe(3)
    expect(record.galaxy.planets.length).toBe(run.galaxy.planets.length)

    const first = run.galaxy.planets[0]!
    first.owner = 9 as typeof first.owner
    expect(record.galaxy.planets[0]!.owner).not.toBe(9)
  })

  it('不用 IndexedDB 时降级为内存列表并按时间倒序', async () => {
    resetRecordsForTests()
    await archiveRun({ ...makeRun(7), battleIndex: 3 }, 'won')
    await new Promise((resolve) => setTimeout(resolve, 2))
    await archiveRun({ ...makeRun(11), battleIndex: 5 }, 'lost')

    const list = await listRecords()
    expect(list.length).toBe(2)
    expect(list[0]!.createdAt).toBeGreaterThanOrEqual(list[1]!.createdAt)
  })

  it('重名时加长数字段且仍符合命名格式', async () => {
    resetRecordsForTests()
    const run = makeRun(23)
    const first = await archiveRun(run, 'abandoned')
    const second = await archiveRun({ ...run }, 'abandoned')

    expect(second.name).not.toBe(first.name)
    expect(second.name).toMatch(/^[A-Z]{1,4}[0-9]{0,5}$/)
    expect(uniqueGalaxyName('M78', ['M78'])).toBe('M781')
    expect(uniqueGalaxyName('M78', ['M78', 'M781'])).toBe('M782')
    expect(uniqueGalaxyName('AB', [])).toBe('AB')
  })

  it('未开战时显示「未开战」而不是「第 0 场」', () => {
    expect(battleLabel(0)).toBe('未开战')
    expect(battleLabel(2)).toBe('第 2 场')
  })
})
