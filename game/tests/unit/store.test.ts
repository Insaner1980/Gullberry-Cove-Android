import { describe, expect, it } from 'vitest'
import { almostWon } from '../../scripts/player.ts'
import { freshProgress } from '../../src/save/progress.ts'
import { BACKUP_KEY, SAVE_KEY, Store } from '../../src/save/store.ts'

const shelf = (start: Record<string, string> = {}): { data: Map<string, string>; get: (k: string) => string | null; set: (k: string, v: string) => void } => {
  const data = new Map(Object.entries(start))
  return { data, get: (k) => data.get(k) ?? null, set: (k, v) => { data.set(k, v) } }
}
const text = (level: number, revision = 0): string => JSON.stringify({ ...freshProgress(), level, revision })

describe('the crossing', () => {
  const key = SAVE_KEY + '.pending'
  const legacy = (level: number, revision = 4) => JSON.stringify({
    ...freshProgress(), version: 9, pinewoodStart: undefined, level, revision, coins: 75, premiumGift: true,
  })
  it.each([[99, 101], [100, 101], [101, 111], [103, 111], [110, 111], [150, 151], [250, 251]])('finishes the old chapter at %i', (level, start) => {
    const storage = shelf({ [SAVE_KEY]: legacy(level!) })
    const store = new Store(storage)
    store.recoverPending()
    expect(store.progress).toMatchObject({ version: 10, revision: 5, level, pinewoodStart: start })
    const again = new Store(storage)
    again.recoverPending()
    expect(again.progress).toEqual(store.progress)
    expect(again.reset()).toBe(true)
    expect(new Store(storage).progress).toMatchObject({ level: 1, pinewoodStart: 101, premiumGift: true })
  })
  it('recovers the last complete legacy move before choosing a boundary', () => {
    for (const [pending, level] of [[legacy(101), 101], [legacy(101, 3), 100], ['{"revision":4,"version":9,"level":101}', 100]] as const) {
      const storage = shelf({ [SAVE_KEY]: legacy(100), [key]: pending })
      const store = new Store(storage)
      store.recoverPending()
      expect(new Store(storage).progress).toMatchObject({ level, pinewoodStart: level === 101 ? 111 : 101 })
    }
  })
  it('retains the selected Cove place, shelf, undo order, wish and Daily across two loads', () => {
    const { progress } = almostWon(103, { done: [3, 5], place: 1, wish: { who: 'otto', find: 'bell', sets: 2, made: 1, story: true } })
    progress.daily = { day: '2026-12-29', best: 12, game: almostWon(9).progress.game }
    const storage = shelf({ [SAVE_KEY]: JSON.stringify({ ...progress, version: 9, pinewoodStart: undefined }) })
    const store = new Store(storage)
    store.recoverPending()
    expect(new Store(storage).progress).toEqual({ ...progress, pinewoodStart: 111, revision: 1 })
  })
  it('keeps both sources if writing the migration fails', () => {
    const storage = shelf({ [SAVE_KEY]: legacy(100), [key]: legacy(101) })
    const store = new Store({ ...storage, set: () => { throw Error('full') } })
    store.recoverPending()
    expect(store.notice).toBe('volatile')
    expect(storage.get(SAVE_KEY)).toBe(legacy(100))
    expect(storage.get(key)).toBe(legacy(101))
  })
  it('uses the matching boundary without rolling back other moves, or protects the ambiguous save', () => {
    const damaged = JSON.stringify({ ...freshProgress(), level: 103, pinewoodStart: 121, coins: 42, revision: 5 })
    const storage = shelf({ [SAVE_KEY]: damaged })
    const blocked = new Store(storage)
    blocked.save()
    expect(blocked.notice).toBe('ambiguous')
    expect(storage.get(SAVE_KEY)).toBe(damaged)
    storage.set(BACKUP_KEY, text(103, 4))
    const recovered = new Store(storage)
    recovered.recoverPending()
    expect(new Store(storage).progress).toMatchObject({ pinewoodStart: 101, coins: 42, revision: 6 })
  })
})

describe('the store', () => {
  it('migrates welcome receipts without granting another gift or keeping the identifier', () => {
    for (const receipt of ['', 'old-receipt']) {
      const storage = shelf({ [SAVE_KEY]: JSON.stringify({ ...freshProgress(), premiumGift: receipt }) })
      const store = new Store(storage)
      store.save()
      expect(JSON.parse(storage.get(SAVE_KEY)!).premiumGift).toBe(Boolean(receipt))
      store.reset()
      expect(new Store(storage).progress.premiumGift).toBe(Boolean(receipt))
    }
  })
  it('keeps the active island and coins when adding voyage rewards to version six', () => {
    const data = shelf({ [SAVE_KEY]: JSON.stringify({ version: 6, level: 12, coins: 324, done: [3], place: 2, revision: 5, treats: ['rope-coil'] }) })
    const store = new Store(data)
    store.save()
    expect(new Store(data).progress).toMatchObject({ level: 12, coins: 324, done: [3], place: 2, treats: ['rope-coil'], pearls: 0, voyages: [], cottage: { walls: 0, roof: 0, flowers: false } })
  })
  const previous = 'finnvek.patchworkIsland.save.v2'
  it('protects future legacy entries during reset', () => {
    const future = JSON.stringify({ version: 99 })
    const storage = shelf({ [SAVE_KEY]: text(12), [previous]: future, [`${previous}.backup`]: text(8) })
    new Store(storage).reset()
    expect(storage.get(previous)).toBe(future)
    expect(storage.get(`${previous}.backup`)).toBe('')
  })
  it('checks equal-revision changes before the first local write', () => {
    const storage = shelf({ [SAVE_KEY]: text(12, 4) })
    const store = new Store(storage)
    storage.set(SAVE_KEY, text(13, 4))
    expect(store.behind()).toBe(true)
    store.save()
    expect(storage.get(SAVE_KEY)).toBe(text(13, 4))
  })
  it('preserves a concurrent save at the recovered backup revision', () => {
    const storage = shelf({ [SAVE_KEY]: text(8, 8), [BACKUP_KEY]: text(9, 9) })
    const older = new Store(storage)
    storage.data.delete(SAVE_KEY)
    const recovered = new Store(storage)
    expect(recovered.notice).toBe('restored')
    older.save()
    const written = storage.get(SAVE_KEY)
    expect(recovered.behind()).toBe(true)
    recovered.save()
    expect(storage.get(SAVE_KEY)).toBe(written)
  })
  it('does not replace a complete island with a partial closing snapshot', () => {
    const pending = JSON.stringify({ version: 9, revision: 4 })
    const storage = shelf({ [SAVE_KEY]: text(12, 4), [`${SAVE_KEY}.pending`]: pending })
    new Store(storage).recoverPending()
    expect(storage.get(SAVE_KEY)).toBe(text(12, 4))
  })
  it('recovers a backup when the primary is a JSON array, but cleans an object in place', () => {
    const storage = shelf({ [SAVE_KEY]: '[]', [BACKUP_KEY]: text(12) })
    expect(new Store(storage).progress.level).toBe(12)
    storage.set(SAVE_KEY, JSON.stringify({ level: 7, revision: 3.5, coins: -1 }))
    new Store(storage).save()
    expect(new Store(storage).progress).toMatchObject({ level: 7, revision: 1, coins: 0 })
  })
  it('prefers the current backup over pre-rename progress when the primary is missing', () => {
    const storage = shelf({ [BACKUP_KEY]: text(18, 12), [previous]: text(15, 7) })
    expect(new Store(storage).progress.level).toBe(18)
  })
  it.each([null, '{broken'])('recovers the previous backup when the old save is %s', (old) => {
    const storage = shelf({ [`${previous}.backup`]: text(21, 19) })
    if (old !== null) storage.set(previous, old)
    const store = new Store(storage)
    expect(store.notice).toBe('restored')
    expect(store.progress.level).toBe(21)
    store.save()
    expect(storage.get(BACKUP_KEY)).toEqual(storage.get(SAVE_KEY))
    expect(new Store(storage).progress).toMatchObject({ level: 21, revision: 20 })
  })
  it('gives the renamed game priority and does not resurrect a reset save', () => {
    const storage = shelf({ [SAVE_KEY]: text(12), [previous]: text(15, 7), [`${previous}.backup`]: text(14) })
    const store = new Store(storage)
    expect(store.progress.level).toBe(12)
    store.reset()
    storage.data.delete(SAVE_KEY)
    expect(new Store(storage).progress.level).toBe(1)
  })
  it('never imports a newer format or overwrites a newer move during migration', () => {
    const storage = shelf({ [previous]: text(9, 4) })
    const store = new Store(storage)
    storage.set(previous, text(10, 5))
    store.save()
    expect(storage.get(SAVE_KEY)).toBeNull()
    storage.set(previous, JSON.stringify({ version: 99 }))
    const future = new Store(storage)
    expect(future.notice).toBe('future')
    future.save()
    expect(storage.get(SAVE_KEY)).toBeNull()
  })
  it('starts fresh, saves and loads the same progress', () => {
    const storage = shelf()
    const store = new Store(storage)
    expect(store.progress).toEqual(freshProgress())
    Object.assign(store.progress, { level: 7, place: 3, done: [0, 9, 4, 5, 2, 8] })
    store.save()
    expect(new Store(storage).progress).toEqual(store.progress)
  })
  it('keeps a backup and falls back to it', () => {
    const storage = shelf()
    const store = new Store(storage)
    for (let level = 2; level <= 12; level++) { store.progress.level = level; store.save() }
    expect(storage.data.has(BACKUP_KEY)).toBe(true)
    storage.data.set(SAVE_KEY, '{half')
    const again = new Store(storage)
    expect(again.notice).toBe('restored')
    expect(again.progress.level).toBe(10)
  })
  it('never writes over a save of a newer version', () => {
    const future = JSON.stringify({ version: 99, level: 500 })
    const storage = shelf({ [SAVE_KEY]: future })
    const store = new Store(storage)
    store.save()
    expect([store.notice, storage.data.get(SAVE_KEY)]).toEqual(['future', future])
  })
  it.each([null, '{broken'])('protects a newer backup when the primary is %s', (primary) => {
    const future = JSON.stringify({ version: 99, level: 500 })
    const storage = shelf({ [BACKUP_KEY]: future, [previous]: text(7) })
    if (primary !== null) storage.set(SAVE_KEY, primary)
    const store = new Store(storage)
    for (let i = 0; i < 10; i++) store.save()
    store.reset()
    expect(store.notice).toBe('future')
    expect(storage.get(SAVE_KEY)).toBe(primary)
    expect(storage.get(BACKUP_KEY)).toBe(future)
  })
  it('does not replace a newer backup added after loading', () => {
    const storage = shelf({ [SAVE_KEY]: text(5, 9) })
    const store = new Store(storage)
    const future = JSON.stringify({ version: 99, level: 500 })
    storage.set(BACKUP_KEY, future)
    store.save()
    expect(storage.get(BACKUP_KEY)).toBe(future)
  })
  it('protects a newer save format that appeared while this window was open', () => {
    const storage = shelf({ [SAVE_KEY]: text(3, 10) })
    const store = new Store(storage)
    const future = JSON.stringify({ version: 99, revision: 10, level: 500 }, null, 2)
    storage.data.set(SAVE_KEY, future)
    store.save()
    expect(storage.data.get(SAVE_KEY)).toBe(future)
  })
  it('keeps the original island if reset cannot replace the backup', () => {
    const storage = shelf({ [SAVE_KEY]: text(12), [BACKUP_KEY]: text(9) })
    const store = new Store({ get: storage.get, set(key, value) {
      if (key === BACKUP_KEY) throw new Error('full')
      storage.set(key, value)
    } })
    expect(store.reset()).toBe(false)
    expect(store.progress.level).toBe(12)
    expect(new Store(storage).progress.level).toBe(12)
    storage.data.delete(SAVE_KEY)
    expect(new Store(storage).progress.level).toBe(9)
  })
  it('keeps saving when only the backup has no room', () => {
    const storage = shelf({ [SAVE_KEY]: text(5, 9) })
    const store = new Store({ get: storage.get, set(key, value) {
      if (key === BACKUP_KEY) throw new Error('full')
      storage.set(key, value)
    } })
    store.save()
    store.progress.coins = 88
    store.save()
    expect(new Store(storage).progress).toMatchObject({ coins: 88, revision: 11 })
  })
  it('recovers a pending move only once if the page closed before its lock was granted', () => {
    const storage = shelf({ [SAVE_KEY]: text(3, 10) })
    const closing = new Store(storage)
    closing.progress.coins = 88
    closing.leavePending()
    expect(storage.get(SAVE_KEY)).toBe(text(3, 10))
    const next = new Store(storage)
    next.recoverPending()
    next.recoverPending()
    expect(new Store(storage).progress).toMatchObject({ coins: 88, revision: 11 })
  })
  it('keeps the locked write when another window closes during that write', () => {
    const storage = shelf({ [SAVE_KEY]: text(3, 10) })
    const closing = new Store(storage)
    const winner = new Store(storage)
    closing.progress.coins = 88
    closing.leavePending()
    winner.progress.settings.muted = true
    winner.save()
    new Store(storage).recoverPending()
    expect(new Store(storage).progress).toMatchObject({ coins: 0, revision: 11, settings: { muted: true } })
  })
  it('does not replace a pending save from a newer version', () => {
    const key = `${SAVE_KEY}.pending`
    const future = JSON.stringify({ version: 99, revision: 0 })
    const storage = shelf({ [SAVE_KEY]: text(7), [key]: future })
    const game = new Store(storage)
    game.recoverPending()
    game.leavePending()
    expect(game.progress.level).toBe(7)
    expect(storage.get(key)).toBe(future)
  })
  it('stops when another window has saved first', () => {
    const storage = shelf({ [SAVE_KEY]: text(3) })
    const [one, two] = [new Store(storage), new Store(storage)]
    let told = 0
    one.onBehind = () => { told++ }
    two.progress.level = 4
    two.save()
    one.save()
    one.save()
    expect([told, new Store(storage).progress.level]).toEqual([1, 4])
  })
  it('does not overwrite a conflicting save with the same revision', () => {
    const storage = shelf()
    const store = new Store(storage)
    store.save()
    storage.data.set(SAVE_KEY, text(7, store.progress.revision))
    store.save()
    expect(new Store(storage).progress.level).toBe(7)
  })
  it('tells once that nothing can be stored', () => {
    let told = 0
    const store = new Store({ get: () => null, set: () => { throw new Error('full') } })
    store.onVolatile = () => { told++ }
    store.save()
    store.save()
    expect(told).toBe(1)
    expect(new Store({ get: () => { throw new Error('denied') }, set: () => undefined }).notice).toBe('volatile')
  })
  it('starts over but keeps the settings', () => {
    const storage = shelf({ [SAVE_KEY]: text(9, 40) })
    const store = new Store(storage)
    store.progress.settings.largeText = true
    store.reset()
    expect(new Store(storage).progress).toMatchObject({ level: 1, revision: 41, settings: { largeText: true } })
  })
  it.each([8, 9])('never restores an erased island after resetting revision %i', (revision) => {
    const storage = shelf({ [SAVE_KEY]: text(12, revision), [BACKUP_KEY]: text(9), 'patchwork-island-trial': text(5) })
    new Store(storage).reset()
    storage.data.set(SAVE_KEY, '{broken')
    expect(new Store(storage).progress.level).toBe(1)
    storage.data.delete(SAVE_KEY)
    expect(new Store(storage).progress.level).toBe(1)
  })
})
