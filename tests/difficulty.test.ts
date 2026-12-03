import { afterEach, describe, expect, it } from 'vitest'
import { LEVELS } from '../src/data/levels'
import {
  DIFFICULTIES,
  applyDifficulty,
  contactAiEnabled,
  difficultyConfig,
  getDifficulty,
  setDifficulty,
} from '../src/difficulty'

afterEach(() => setDifficulty('normal'))

describe('难度开关', () => {
  it('默认标准难度，三档参数依次更凶', () => {
    expect(getDifficulty()).toBe('normal')
    expect(difficultyConfig()).toEqual(DIFFICULTIES.normal)
    expect(DIFFICULTIES.easy.interval).toBeGreaterThan(DIFFICULTIES.normal.interval)
    expect(DIFFICULTIES.hard.interval).toBeLessThan(DIFFICULTIES.normal.interval)
    expect(DIFFICULTIES.easy.incomeScale).toBeLessThan(DIFFICULTIES.hard.incomeScale)
  })

  it('轻松档让 AI 反应更慢、行为等级降一档，且不改关卡其它数值', () => {
    setDifficulty('easy')
    const tuned = applyDifficulty(LEVELS[0]!)
    expect(tuned.aiInterval).toBe(DIFFICULTIES.easy.interval)
    expect(tuned.tier).toBe(0)
    expect(tuned.planets).toBe(LEVELS[0]!.planets)
    expect(tuned.cap).toBe(LEVELS[0]!.cap)
  })

  it('硬核档把 AI 行为等级抬高一档，但不超过 T3', () => {
    setDifficulty('hard')
    const early = applyDifficulty(LEVELS[0]!)
    expect(early.tier).toBe(1)
    const late = applyDifficulty({ ...LEVELS[7]!, level: 12 })
    expect(late.tier).toBe(3)
  })

  it('难度选择会保留到下一次读取', () => {
    setDifficulty('hard')
    expect(getDifficulty()).toBe('hard')
    expect(difficultyConfig().interval).toBe(DIFFICULTIES.hard.interval)
  })

  it('首战接触模式只在轻松难度生效', () => {
    setDifficulty('normal')
    expect(contactAiEnabled(0)).toBe(false)
    expect(contactAiEnabled(1)).toBe(false)
    setDifficulty('easy')
    expect(contactAiEnabled(0)).toBe(true)
    setDifficulty('hard')
    expect(contactAiEnabled(0)).toBe(false)
  })
})
