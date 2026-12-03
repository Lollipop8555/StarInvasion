/**
 * 无头战局节奏基线。
 *
 * 用法：
 *   npm run pace
 *   npm run pace -- --levels=1,3,5,8 --seeds=1-6 --modes=idle,slow,fast
 *   npm run pace -- --json
 *   npm run pace -- --out=plans/pace-v1.json
 *
 * 目的：在改动战斗模型前，记录“首星易主 / 单局时长 / 指令数 / 胜负”
 * 的可复现基线；v2 用同一脚本对比。
 *
 * 玩家策略只有一种：贪心最近目标。三种模式只改下令间隔：
 *   idle = 不下令；slow = 每 5 秒；fast = 每 1.5 秒。
 * 这不是人类操作上限，而是衡量“指令频率的收益”。
 */
import fs from 'node:fs'
import path from 'node:path'
import { levelConfig } from '../src/data/levels'
import { Battle } from '../src/sim/battle'
import { garrisonCount } from '../src/sim/planet'
import { OWNER } from '../src/sim/types'
import type { Owner, Planet } from '../src/sim/types'

const STEP = 1 / 60
const MIN_GARRISON = 6
const SEED_BASE = 20261202

type Mode = 'idle' | 'slow' | 'fast'
type OwnerName = 'player' | 'enemy' | 'neutral'

const INTERVAL: Record<Mode, number> = {
  idle: Number.POSITIVE_INFINITY,
  slow: 5,
  fast: 1.5,
}

interface Options {
  levels: number[]
  seeds: number[]
  modes: Mode[]
  maxSeconds: number
  batch: number
  json: boolean
  out: string | null
}

interface RunResult {
  level: number
  seed: number
  mode: Mode
  status: 'running' | 'won' | 'lost'
  endTime: number
  firstCapture: number | null
  firstCaptureOwner: OwnerName | null
  firstCapturePlanet: number | null
  firstCaptureFrom: OwnerName | null
  firstCaptureGarrison: number | null
  commands: number
  playerPlanets: number
  enemyPlanets: number
  neutralPlanets: number
}

interface Aggregate {
  level: number
  mode: Mode
  runs: number
  wins: number
  losses: number
  unfinished: number
  avgEnd: number
  avgFirst: number | null
  avgCommands: number
  firstPlayer: number
  firstEnemy: number
  firstNone: number
}

function parseNumberList(raw: string, fallback: number[]): number[] {
  if (!raw) return fallback
  const out: number[] = []
  for (const part of raw.split(',')) {
    const piece = part.trim()
    if (!piece) continue
    const [a, b] = piece.split('-')
    if (b !== undefined) {
      const start = Number(a)
      const end = Number(b)
      if (Number.isFinite(start) && Number.isFinite(end)) {
        const step = start <= end ? 1 : -1
        for (let value = start; value !== end + step; value += step) out.push(value)
      }
    } else {
      const value = Number(piece)
      if (Number.isFinite(value)) out.push(value)
    }
  }
  return out.length > 0 ? out : fallback
}

function parseModes(raw: string, fallback: Mode[]): Mode[] {
  if (!raw) return fallback
  const valid: Mode[] = ['idle', 'slow', 'fast']
  const out = raw
    .split(',')
    .map((value) => value.trim())
    .filter((value): value is Mode => (valid as string[]).includes(value))
  return out.length > 0 ? out : fallback
}

function parseArgs(argv: string[]): Options {
  let levels = '1,3,5,8'
  let seeds = '1-6'
  let modes = 'idle,slow,fast'
  let maxSeconds = 240
  let batch = 1
  let json = false
  let out: string | null = null

  for (const arg of argv) {
    if (arg === '--json') json = true
    else if (arg.startsWith('--levels=')) levels = arg.slice('--levels='.length)
    else if (arg.startsWith('--seeds=')) seeds = arg.slice('--seeds='.length)
    else if (arg.startsWith('--modes=')) modes = arg.slice('--modes='.length)
    else if (arg.startsWith('--max=')) {
      const value = Number(arg.slice('--max='.length))
      if (Number.isFinite(value) && value > 0) maxSeconds = value
    } else if (arg.startsWith('--batch=')) {
      const value = Number(arg.slice('--batch='.length))
      if (Number.isFinite(value) && value >= 1) batch = Math.min(5, Math.floor(value))
    } else if (arg.startsWith('--out=')) {
      out = arg.slice('--out='.length)
    } else if (arg === '--help' || arg === '-h') {
      printUsage()
      process.exit(0)
    }
  }

  return {
    levels: parseNumberList(levels, [1, 3, 5, 8]),
    seeds: parseNumberList(seeds, [1, 2, 3, 4, 5, 6]),
    modes: parseModes(modes, ['idle', 'slow', 'fast']),
    maxSeconds,
    batch,
    json,
    out,
  }
}

function printUsage(): void {
  console.log(`用法: npm run pace [options]

  --levels=1,3,5,8       关卡列表，支持 1-8 区间
  --seeds=1-6            种子列表，支持 1-6 区间
  --modes=idle,slow,fast 玩家策略：不下令 / 5s / 1.5s
  --max=240              单局上限（秒），默认 240
  --batch=1              每次下令的批次（1~5），默认 1
  --json                 只输出 JSON
  --out=path             额外写一份 JSON

说明:
  玩家侧固定“贪心最近目标”：选驻军 >= ${MIN_GARRISON} 的己方星，朝最近的敌/中立星建线。
  种子公式: ${SEED_BASE} + level * 100 + seed。`)
}

function seedFor(level: number, seed: number): number {
  return SEED_BASE + level * 100 + seed
}

function ownerName(owner: Owner): OwnerName {
  if (owner === OWNER.player) return 'player'
  if (owner === OWNER.enemy) return 'enemy'
  return 'neutral'
}

function countOwner(battle: Battle, owner: Owner): number {
  let count = 0
  for (const planet of battle.planets) {
    if (planet.owner === owner) count += 1
  }
  return count
}

/**
 * 贪心最近目标：优先开一条新战线；所有可选对都已有线时，选最近的一条刷新。
 * 返回是否真的下了令。
 */
function issueGreedy(battle: Battle, batch: number): boolean {
  let best: { from: Planet; to: Planet; dist: number; existing: boolean } | null = null

  for (const from of battle.planets) {
    if (from.owner !== OWNER.player) continue
    if (garrisonCount(from) < MIN_GARRISON) continue

    for (const to of battle.planets) {
      if (to.owner === OWNER.player) continue
      const dist = Math.hypot(from.x - to.x, from.y - to.y)
      const existing = battle.lanes.some(
        (lane) =>
          lane.alive &&
          ((lane.a === from.id && lane.b === to.id) || (lane.a === to.id && lane.b === from.id)),
      )

      if (!best) {
        best = { from, to, dist, existing }
        continue
      }
      // 优先新战线；同为旧线时选更近的
      if (existing !== best.existing) {
        if (!existing) best = { from, to, dist, existing }
      } else if (dist < best.dist) {
        best = { from, to, dist, existing }
      }
    }
  }

  if (!best) return false
  return battle.addLane(best.from.id, best.to.id, batch) !== null
}

function runOne(level: number, seed: number, mode: Mode, maxSeconds: number, batch: number): RunResult {
  const battle = new Battle({
    seed: seedFor(level, seed),
    level: levelConfig(level),
    ai: true,
  })

  const maxSteps = Math.round(maxSeconds / STEP)
  let steps = 0
  let commands = 0
  let nextCommandAt = 0
  let firstCapture: number | null = null
  let firstCaptureOwner: OwnerName | null = null
  let firstCapturePlanet: number | null = null
  let firstCaptureFrom: OwnerName | null = null
  let firstCaptureGarrison: number | null = null
  const initial = new Map(
    battle.planets.map((planet) => [
      planet.id,
      { owner: planet.owner, garrison: garrisonCount(planet) },
    ]),
  )

  while (battle.status === 'running' && steps < maxSteps) {
    if (mode !== 'idle' && battle.time >= nextCommandAt) {
      if (issueGreedy(battle, batch)) commands += 1
      nextCommandAt += INTERVAL[mode]
    }

    battle.step(STEP)
    steps += 1

    for (const event of battle.drainEvents()) {
      if (event.kind !== 'capture') continue
      if (firstCapture === null) {
        firstCapture = battle.time
        firstCaptureOwner = ownerName(event.owner)
        firstCapturePlanet = event.planetId
        const before = initial.get(event.planetId)
        firstCaptureFrom = before ? ownerName(before.owner) : null
        firstCaptureGarrison = before ? before.garrison : null
      }
    }
  }

  return {
    level,
    seed,
    mode,
    status: battle.status,
    endTime: battle.time,
    firstCapture,
    firstCaptureOwner,
    firstCapturePlanet,
    firstCaptureFrom,
    firstCaptureGarrison,
    commands,
    playerPlanets: countOwner(battle, OWNER.player),
    enemyPlanets: countOwner(battle, OWNER.enemy),
    neutralPlanets: countOwner(battle, OWNER.neutral),
  }
}

function aggregate(level: number, mode: Mode, runs: RunResult[]): Aggregate {
  const wins = runs.filter((run) => run.status === 'won').length
  const losses = runs.filter((run) => run.status === 'lost').length
  const unfinished = runs.filter((run) => run.status === 'running').length
  const firstRuns = runs.filter((run) => run.firstCapture !== null)
  const avgFirst =
    firstRuns.length > 0
      ? firstRuns.reduce((sum, run) => sum + (run.firstCapture as number), 0) / firstRuns.length
      : null
  const avgEnd = runs.reduce((sum, run) => sum + run.endTime, 0) / Math.max(1, runs.length)
  const avgCommands = runs.reduce((sum, run) => sum + run.commands, 0) / Math.max(1, runs.length)

  return {
    level,
    mode,
    runs: runs.length,
    wins,
    losses,
    unfinished,
    avgEnd,
    avgFirst,
    avgCommands,
    firstPlayer: runs.filter((run) => run.firstCaptureOwner === 'player').length,
    firstEnemy: runs.filter((run) => run.firstCaptureOwner === 'enemy').length,
    firstNone: runs.filter((run) => run.firstCaptureOwner === null).length,
  }
}

function formatNumber(value: number | null, digits = 1): string {
  return value === null ? '-' : value.toFixed(digits)
}

function printTable(aggregates: Aggregate[]): void {
  const header = ['Lv', 'Mode', 'Runs', 'W-L-U', 'End(s)', 'First(s)', 'Cmd', 'First(P/E)']
  const rows = aggregates.map((item) => [
    String(item.level),
    item.mode,
    String(item.runs),
    `${item.wins}-${item.losses}-${item.unfinished}`,
    formatNumber(item.avgEnd),
    formatNumber(item.avgFirst),
    formatNumber(item.avgCommands),
    `${item.firstPlayer}/${item.firstEnemy}`,
  ])

  const widths = header.map((label, index) =>
    Math.max(label.length, ...rows.map((row) => (row[index] as string).length)),
  )
  const format = (row: string[]): string =>
    row.map((cell, index) => cell.padEnd(widths[index] as number)).join('  ')

  console.log(format(header))
  console.log(widths.map((width) => '-'.repeat(width)).join('  '))
  for (const row of rows) console.log(format(row))
}

function main(): void {
  const options = parseArgs(process.argv.slice(2))
  const runs: RunResult[] = []

  for (const level of options.levels) {
    for (const seed of options.seeds) {
      for (const mode of options.modes) {
        runs.push(runOne(level, seed, mode, options.maxSeconds, options.batch))
      }
    }
  }

  const aggregates: Aggregate[] = []
  for (const level of options.levels) {
    for (const mode of options.modes) {
      const filtered = runs.filter((run) => run.level === level && run.mode === mode)
      if (filtered.length > 0) aggregates.push(aggregate(level, mode, filtered))
    }
  }

  const payload = {
    version: 1,
    config: {
      step: STEP,
      minGarrison: MIN_GARRISON,
      maxSeconds: options.maxSeconds,
      batch: options.batch,
      levels: options.levels,
      seeds: options.seeds,
      modes: options.modes,
      seedFormula: `${SEED_BASE} + level * 100 + seed`,
    },
    aggregates,
    runs,
  }

  const json = JSON.stringify(payload, null, 2)

  if (options.out) {
    const outPath = path.resolve(process.cwd(), options.out)
    fs.mkdirSync(path.dirname(outPath), { recursive: true })
    fs.writeFileSync(outPath, `${json}\n`, 'utf8')
  }

  if (options.json) {
    console.log(json)
    return
  }

  printTable(aggregates)
  if (options.out) console.log(`\nJSON 已写入 ${options.out}`)
}

main()
