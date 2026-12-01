import type { RunState } from '../store'
import type { Galaxy } from './galaxy'

/**
 * 战绩：一个星系一条记录。
 * 存 IndexedDB（库 stswarm / store records）；不可用时降级为内存列表。
 */
export type RecordResult = 'won' | 'lost' | 'abandoned'

export interface GalaxyRecord {
  /** IndexedDB 自增键；内存降级时由计数器生成 */
  id: number
  name: string
  seed: number
  result: RecordResult
  /** 已完成的战斗场次 */
  battles: number
  createdAt: number
  galaxy: Galaxy
}

const DB_NAME = 'stswarm'
const STORE = 'records'
const DB_VERSION = 1

let dbPromise: Promise<IDBDatabase | null> | null = null
let memory: GalaxyRecord[] = []
let memoryId = 1

function openDb(): Promise<IDBDatabase | null> {
  if (dbPromise) return dbPromise
  dbPromise = new Promise<IDBDatabase | null>((resolve) => {
    if (typeof indexedDB === 'undefined') {
      resolve(null)
      return
    }
    let request: IDBOpenDBRequest
    try {
      request = indexedDB.open(DB_NAME, DB_VERSION)
    } catch {
      resolve(null)
      return
    }
    request.onupgradeneeded = () => {
      const db = request.result
      if (!db.objectStoreNames.contains(STORE)) {
        db.createObjectStore(STORE, { keyPath: 'id', autoIncrement: true })
      }
    }
    request.onsuccess = () => {
      const db = request.result
      db.onversionchange = () => db.close()
      resolve(db)
    }
    request.onerror = () => resolve(null)
    request.onblocked = () => resolve(null)
  })
  return dbPromise
}

function requestResult<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}

/** 所有战绩，按时间倒序（最新在前） */
export async function listRecords(): Promise<GalaxyRecord[]> {
  const db = await openDb()
  if (!db) return [...memory].sort((a, b) => b.createdAt - a.createdAt)

  try {
    const tx = db.transaction(STORE, 'readonly')
    const all = await requestResult(tx.objectStore(STORE).getAll() as IDBRequest<GalaxyRecord[]>)
    return all.sort((a, b) => b.createdAt - a.createdAt)
  } catch {
    return [...memory].sort((a, b) => b.createdAt - a.createdAt)
  }
}

/** 写入一条战绩；返回带 id 的记录 */
export async function saveRecord(record: Omit<GalaxyRecord, 'id'>): Promise<GalaxyRecord> {
  const db = await openDb()
  if (!db) {
    const stored = { ...record, id: memoryId++ }
    memory.push(stored)
    return stored
  }

  try {
    const tx = db.transaction(STORE, 'readwrite')
    const store = tx.objectStore(STORE)
    const id = await requestResult(store.add(record) as IDBRequest<IDBValidKey>)
    await new Promise<void>((resolve, reject) => {
      tx.oncomplete = () => resolve()
      tx.onerror = () => reject(tx.error)
      tx.onabort = () => reject(tx.error)
    })
    return { ...record, id: Number(id) }
  } catch {
    const stored = { ...record, id: memoryId++ }
    memory.push(stored)
    return stored
  }
}

/** 名字冲突时加长数字段：M78 → M781（保持 1~4 字母 + 0~5 数字） */
export function uniqueGalaxyName(name: string, taken: Iterable<string>): string {
  const used = new Set(taken)
  if (!used.has(name)) return name

  const match = /^([A-Z]{1,4})([0-9]{0,5})$/.exec(name)
  const letters = match ? (match[1] as string) : name.slice(0, 4).replace(/[^A-Z]/g, '') || name
  const digits = match ? (match[2] as string) : ''
  for (let i = 1; i < 10000; i++) {
    const candidate = `${letters}${(digits + String(i)).slice(-5)}`
    if (!used.has(candidate)) return candidate
  }
  return `${letters}${('' + Date.now()).slice(-5)}`
}

/** 从当前对局生成一条战绩快照（深拷贝，之后修改对局不影响记录） */
export function buildRecord(run: RunState, result: RecordResult): Omit<GalaxyRecord, 'id'> {
  return {
    name: run.name || run.galaxy.name,
    seed: run.seed,
    result,
    battles: run.battleIndex,
    createdAt: Date.now(),
    galaxy: JSON.parse(JSON.stringify(run.galaxy)) as Galaxy,
  }
}

/** 归档当前对局；重名时自动加长数字段 */
export async function archiveRun(run: RunState, result: RecordResult): Promise<GalaxyRecord> {
  const record = buildRecord(run, result)
  const existing = await listRecords()
  record.name = uniqueGalaxyName(record.name, existing.map((item) => item.name))
  return saveRecord(record)
}

/** 仅测试用：清空内存降级列表，重置自增 id */
export function resetRecordsForTests(): void {
  memory = []
  memoryId = 1
}
