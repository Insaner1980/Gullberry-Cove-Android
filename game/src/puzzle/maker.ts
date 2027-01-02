import type { KeyValueStore } from '../platform/platform.ts'
import { planFor, score, search, validTiles, type Level, type Order, type Score, type Work } from './levels.ts'
import { countKinds, GIFT, Pile, SET } from './rules.ts'

type Task = { key: string; work: Work; resolve: (result: Score) => void; reject: (error: unknown) => void }

export const DAILY_LEVEL = 9
const LEVELS_KEY = 'finnvek.gullberryCove.levels.v1'
/** Whether a level from the memory of the browser can be played: every tile in its place, with a find that the game still has. */
function isLevel(data: unknown): data is Level {
  const { level, gull, tide, tiles } = (data ?? {}) as Partial<Level>
  if (level === undefined || !Number.isInteger(level) || level < 1 || !validTiles(tiles)) return false
  const plan = planFor(level)
  return gull === plan.gull && tide === Number(plan.tide) && tiles.length === plan.layers.reduce((sum, n) => sum + n, 0)
    && [...countKinds(tiles).values()].every((count) => count % SET === 0)
    && new Pile({ tiles, gull, tide }).free().length > 0
}

/** Makes levels in the background, so the next one is ready when the player is. What is ready stays in the browser until the next visit, as making one again can take seconds.
 * It is no part of the progress: without it the level is only made again. */
export class Maker {
  private readonly made = new Map<string, Level | Promise<Level>>()
  private readonly ready = new Map<string, Level>()
  private readonly previews = new Map<string, AbortController>()
  private readonly store: KeyValueStore
  private readonly workers: Worker[] = []
  private readonly queue: Task[] = []
  private priority = ''
  private unavailable = false
  private scoring = false

  /** `current` is the level that the player has reached. */
  constructor(store: KeyValueStore, current: number) {
    this.store = store
    try {
      for (const [key, level] of Object.entries(JSON.parse(store.get(LEVELS_KEY) ?? '{}') as Record<string, unknown>)) {
        const [number, deal, ease] = key.split('/').map(Number)
        if (!isLevel(level) || level.level !== number || number < current || number > current + 1
          || !Number.isSafeInteger(deal) || deal! < 0 || !Number.isFinite(ease) || key !== `${number}/${deal}/${ease}`) continue
        this.ready.set(key, level)
        this.made.set(key, level)
      }
    } catch { /* The levels are made again. */ }
  }
  /** A shared date and a fixed layout. Keep the island's queue and saved deals separate. */
  async daily(day: string): Promise<Level> {
    this.priority = 'daily'
    const level = await this.make('daily', { level: DAILY_LEVEL, ease: 0, deals: Number(day.replaceAll('-', '')) })
    // The compass stands in for the one gift set. It is not in this early level's pool.
    for (const tile of level.tiles) if (tile.kind === GIFT) tile.kind = 'compass'
    return level
  }

  /** Give a restored level the same shared promise as a new one on first use. */
  private prepared(key: string): Promise<Level> | undefined {
    const level = this.made.get(key)
    if (!level || level instanceof Promise) return level
    const ready = Promise.resolve(level)
    this.made.set(key, ready)
    return ready
  }
  /** The first retry keeps the original pile even though losing changed the difficulty. */
  repeat(level: number): Promise<Level> | undefined {
    for (const key of this.made.keys()) if (key.startsWith(`${level}/0/`)) {
      this.previews.delete(key)
      return this.prepared(key)
    }
  }
  private discardOlder(key: string, level: number, deals: number, background: boolean): void {
    for (const old of this.made.keys()) {
      if (old === key) continue
      const [number, deal] = old.split('/').map(Number)
      if ((number === level && deal === deals) || (!background && (number! < level || (number === level && deal! < deals)))) {
        this.previews.get(old)?.abort()
        this.previews.delete(old)
        this.made.delete(old)
        this.ready.delete(old)
      }
    }
  }
  get(level: number, ease: number, deals: number, background: boolean | 'soon' = false): Promise<Level> {
    const key = `${level}/${deals}/${ease}`
    this.discardOlder(key, level, deals, !!background)
    if (!background) this.previews.delete(key)
    // A nearly finished save needs the next deal soon, but help can still change its difficulty.
    if (background !== true && !this.ready.has(key)) this.priority = key
    let level$ = this.prepared(key)
    if (!level$) {
      const preview = background ? new AbortController() : undefined
      if (preview) this.previews.set(key, preview)
      level$ = this.make(key, { level, ease, deals }, preview?.signal)
      this.made.set(key, level$)
      void level$.then((made) => {
        if (this.made.get(key) !== level$) return
        this.previews.delete(key)
        this.ready.set(key, made)
        this.keep()
      }, (error) => {
        if (!preview?.signal.aborted) throw error
      })
    }
    this.dispatch()
    return level$
  }
  private keep(): void {
    try { this.store.set(LEVELS_KEY, JSON.stringify(Object.fromEntries(this.ready))) } catch { /* There is no room. The levels are made again on the next visit. */ }
  }
  private async make(key: string, order: Order, signal?: AbortSignal): Promise<Level> {
    // Let in-flight trials finish, but discard queued trials and stop before the next batch.
    signal?.addEventListener('abort', () => {
      for (let i = this.queue.length - 1; i >= 0; i--) {
        if (this.queue[i]!.work.order === order) this.queue.splice(i, 1)[0]!.reject(signal.reason)
      }
    }, { once: true })
    const steps = search(order)
    let step = steps.next()
    while (!step.done) {
      const results = step.value.map((trial) => new Promise<Score>((resolve, reject) => {
        this.queue.push({ key, work: { order, trial }, resolve, reject })
      }))
      this.dispatch()
      const scores = await Promise.all(results)
      signal?.throwIfAborted()
      step = steps.next(scores)
    }
    if (this.priority === key) this.priority = ''
    return step.value
  }
  /** One worker prepares future levels during play. A waiting player can use up to three. */
  private dispatch(): void {
    while (this.queue.length) {
      const index = this.queue.findIndex((task) => task.key === this.priority)
      const limit = index < 0 ? 1 : Math.min(3, navigator.hardwareConcurrency || 2)
      if (!this.unavailable && this.workers.length < limit) {
        try {
          this.workers.push(new Worker(new URL('./maker-worker.ts', import.meta.url), { type: 'module' }))
        } catch { this.unavailable = true }
      }
      const worker = this.workers.slice(0, limit).find((w) => !w.onmessage)
      if (!worker && (this.workers.length || this.scoring)) return
      const task = this.queue.splice(Math.max(0, index), 1)[0]!
      if (!worker) {
        // Let the browser render and handle input between trials.
        this.scoring = true
        setTimeout(() => {
          try { task.resolve(score(task.work)) } catch (error) { task.reject(error) }
          this.scoring = false
          this.dispatch()
        }, 0)
        return
      }
      worker.onmessage = ({ data }: MessageEvent<Score | Omit<Score, 'tiles'>>) => {
        worker.onmessage = worker.onerror = null
        const { trial } = task.work
        if ('tiles' in data) task.resolve(data)
        else if ('tiles' in trial) task.resolve({ tiles: trial.tiles, ...data })
        this.dispatch()
      }
      worker.onerror = () => {
        worker.terminate()
        this.unavailable = true
        this.workers.splice(this.workers.indexOf(worker), 1)
        this.queue.unshift(task)
        this.dispatch()
      }
      worker.postMessage(task.work)
    }
  }
}
