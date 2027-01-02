import { createHash } from 'node:crypto'
import { describe, expect, it, vi } from 'vitest'
import type { KeyValueStore } from '../../src/platform/platform.ts'
import { makeLevel, score, type Level, type Score, type Work } from '../../src/puzzle/levels.ts'
import { Maker } from '../../src/puzzle/maker.ts'

function memory(text?: string): KeyValueStore & { text: string | undefined } {
  return { text, get() { return this.text ?? null }, set(_, value) { this.text = value } }
}
/** Level 2 that is known by a rate no search gives. */
const marked: Level = { ...makeLevel(2), rate: 0.123 }
const kept = (level: unknown): string => JSON.stringify({ '2/0/0': level })

it('keeps the original deals when a waiting level overtakes background work and answers arrive out of order', async () => {
  const pending: (() => void)[] = []
  const sent: number[] = []
  class TestWorker {
    onmessage?: (event: { data: Score | Omit<Score, 'tiles'> }) => void
    postMessage(work: Work): void {
      sent.push(work.order.level)
      pending.push(() => {
        const result = score(work)
        this.onmessage!({ data: 'tiles' in work.trial ? { wins: result.wins, early: result.early } : result })
      })
    }
  }
  vi.stubGlobal('Worker', TestWorker)
  vi.stubGlobal('navigator', { hardwareConcurrency: 8 })
  try {
    const maker = new Maker(memory(), 4)
    const later = maker.get(5, 0, 0, true)
    const needed = maker.get(4, 0.1, 1, true)
    expect(sent).toEqual([5])
    expect(maker.get(4, 0.1, 1)).toBe(needed)
    expect(sent).toEqual([5, 4, 4])
    const done = Promise.all([needed, later])
    while (pending.length) {
      pending.pop()!()
      await Promise.resolve()
      await Promise.resolve()
    }
    // Recorded before splitting the search. Includes the rate and every tile in order.
    expect((await done).map((level) => createHash('sha1').update(JSON.stringify(level)).digest('hex').slice(0, 16)))
      .toEqual(['0630191723b7b165', '6250e0cf05c895c2'])
  } finally { vi.unstubAllGlobals() }
})

it('promotes a near-win preview without restarting it or discarding the current deal', async () => {
  let sent = 0
  class TestWorker {
    onmessage?: (event: { data: Score }) => void
    postMessage(work: Work): void {
      sent++
      queueMicrotask(() => this.onmessage!({ data: score(work) }))
    }
  }
  vi.stubGlobal('Worker', TestWorker)
  vi.stubGlobal('navigator', { hardwareConcurrency: 8 })
  try {
    const maker = new Maker(memory(), 3)
    const current = maker.get(3, 0, 0)
    const preview = maker.get(4, 0, 0, 'soon')
    expect(sent).toBe(3)
    expect(maker.get(4, 0, 0, true)).toBe(preview)
    expect(maker.repeat(3)).toBe(current)
    expect(maker.get(4, 0, 0)).toBe(preview)
    expect(await preview).toEqual(makeLevel(4))
  } finally { vi.unstubAllGlobals() }
})

it('drops queued trials of a superseded preview and keeps the requested difficulty', async () => {
  let obsolete = 0
  class TestWorker {
    onmessage?: (event: { data: Score | Omit<Score, 'tiles'> }) => void
    postMessage(work: Work): void {
      if (work.order.ease === -0.04) obsolete++
      queueMicrotask(() => {
        const result = score(work)
        this.onmessage!({ data: 'tiles' in work.trial ? { wins: result.wins, early: result.early } : result })
      })
    }
  }
  vi.stubGlobal('Worker', TestWorker)
  try {
    const store = memory()
    const maker = new Maker(store, 5)
    const old = maker.get(5, -0.04, 0, true)
    const current = maker.get(5, -0.02, 0)
    await expect(old).rejects.toMatchObject({ name: 'AbortError' })
    expect(await current).toEqual(makeLevel(5, -0.02))
    expect(obsolete).toBe(1)
    expect(Object.keys(JSON.parse(store.text!))).toEqual(['5/0/-0.02'])
  } finally { vi.unstubAllGlobals() }
})

it('finishes the same search if the worker fails to load', async () => {
  class BrokenWorker {
    onerror?: () => void
    postMessage(): void { queueMicrotask(() => this.onerror!()) }
    terminate(): void { /* No real thread. */ }
  }
  vi.stubGlobal('Worker', BrokenWorker)
  try {
    expect(await new Maker(memory(), 4).get(4, 0, 0)).toEqual(makeLevel(4))
  } finally { vi.unstubAllGlobals() }
})

it('lets the browser handle input during a search without workers', async () => {
  vi.stubGlobal('Worker', undefined)
  try {
    const level = new Maker(memory(), 4).get(4, 0, 0)
    const input = new Promise<string>((resolve) => setTimeout(() => resolve('tap'), 0))
    expect(await Promise.race([level, input])).toBe('tap')
    expect(await level).toEqual(makeLevel(4))
  } finally { vi.unstubAllGlobals() }
})

describe('levels that are ready for the next visit', () => {
  it('are kept and used again', async () => {
    const store = memory()
    const made = await new Maker(store, 2).get(2, 0, 0)
    await expect.poll(() => store.text).toContain('"2/0/0"')
    expect(await new Maker(store, 2).get(2, 0, 0)).toEqual(made)
    expect((await new Maker(memory(kept(marked)), 2).get(2, 0, 0)).rate).toBe(0.123)
    expect((await new Maker(memory(kept(marked)), 1).get(2, 0, 0)).rate).toBe(0.123)
  })
  it('are made again after a new start, or when they make no sense', async () => {
    const strange = { ...marked, tiles: marked.tiles.map((t) => ({ ...t, kind: 'nothing' })) }
    const stuck = { ...marked, tiles: marked.tiles.map((t) => ({ ...t, wrap: 'rope' })) }
    for (const [text, current] of [[kept({ ...marked, level: 9 }), 2], [kept(strange), 2], [kept(stuck), 2], [kept({ ...marked, tiles: [] }), 2], [kept(null), 2], ['{', 2], ['null', 2], [kept(marked), 3]] as const) {
      expect((await new Maker(memory(text), current).get(2, 0, 0)).rate).toBe(1)
    }
  })
  it('discards a cached pile that cannot form complete sets', async () => {
    const broken = structuredClone(marked)
    broken.tiles[0]!.kind = broken.tiles.find((tile) => tile.kind !== broken.tiles[0]!.kind)!.kind
    expect(await new Maker(memory(kept(broken)), 2).get(2, 0, 0)).toEqual(makeLevel(2))
  })
  it('does not use a malformed deal key on the first retry', () => {
    const maker = new Maker(memory(JSON.stringify({ '2/0/0/extra': marked })), 2)
    expect(maker.repeat(2)).toBeUndefined()
  })
  it('regenerates cached tiles outside the board or in the same position', async () => {
    const { x, y, z } = marked.tiles[1]!
    for (const spot of [{ x: 500 }, { y: 500 }, { x, y, z }]) {
      const broken = structuredClone(marked)
      broken.tiles[0] = { ...broken.tiles[0]!, ...spot }
      expect(await new Maker(memory(kept(broken)), 2).get(2, 0, 0)).toEqual(makeLevel(2))
    }
  })
  it('keys each deal by difficulty, reuses the first pile and discards older deals', async () => {
    const store = memory()
    const maker = new Maker(store, 4)
    const original = maker.get(4, 0, 0, true)
    expect(maker.repeat(4)).toBe(original)
    await original
    expect(await new Maker(store, 4).get(4, -0.25, 0)).toEqual(makeLevel(4, -0.25))
    for (let i = 1; i < 4; i++) await maker.get(4, 0, i)
    expect(Object.keys(JSON.parse(store.text!))).toEqual(['4/3/0'])
    expect(maker.repeat(4)).toBeUndefined()
  })
  it('are not needed: a browser that stores nothing plays on', async () => {
    const shut: KeyValueStore = { get: () => { throw new Error('shut') }, set: () => { throw new Error('full') } }
    expect((await new Maker(shut, 2).get(2, 0, 0)).level).toBe(2)
  })
})
