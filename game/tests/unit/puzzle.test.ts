import { describe, expect, it } from 'vitest'
import { carefulPlay, lossMove, studyDeal } from '../../src/puzzle/bot.ts'
import { alike, CHAPTER, FINDS, findsAt, hintAfter, makeLevel, newFind, PLACES, planFor, search, target, withWanted } from '../../src/puzzle/levels.ts'
import { Pile, seeded, SET, SHELF, type Tile } from '../../src/puzzle/rules.ts'
import { coinsIn, dayPresent, levelPresent } from '../../src/save/presents.ts'
import { adjust, clean, freshProgress, rescuePrice } from '../../src/save/progress.ts'
import { onLand } from '../../src/content/island.ts'
import { PEOPLE } from '../../src/content/people.ts'
import { CHOICE_FROM, finishPlace, mayChoose, placeChoices } from '../../src/save/places.ts'
import { nextWish, settleWish, WISHES_FROM, wishReward, wordsOf } from '../../src/save/wishes.ts'
import { animalsAt, looksOf, TREATS } from '../../src/content/seasons.ts'

const flat = (kinds: string): Tile[] => [...kinds].map((kind, id) => ({ id, kind, x: id * 2, y: 0, z: 0 }))
const take = (pile: Pile, ...ids: number[]): void => { for (const id of ids) pile.pick(pile.tiles[id]!) }
const shelf = (pile: Pile): string => pile.shelf.map((t) => t.kind).join('')

describe('three of a kind', () => {
  it('puts alike tiles side by side and removes the third', () => {
    const pile = new Pile({ tiles: flat('abaab') })
    take(pile, 0, 1, 2)
    expect(shelf(pile)).toBe('aab')
    take(pile, 3)
    expect(shelf(pile)).toBe('b')
  })
  it('refuses covered tiles and names what covers them', () => {
    const pile = new Pile({ tiles: [{ id: 0, kind: 'a', x: 0, y: 0, z: 0 }, { id: 1, kind: 'b', x: 1, y: 1, z: 1 }] })
    const first = pile.pick(pile.tiles[0]!)
    expect(first.ok ? [] : first.blockers.map((t) => t.id)).toEqual([1])
    take(pile, 1, 0)
    expect(shelf(pile)).toBe('ba')
  })
  it('is lost with a full shelf, and making room lets the game go on', () => {
    const pile = new Pile({ tiles: flat('aabcdefg') })
    take(pile, 0, 1, 2, 3, 4, 5, 6)
    expect(pile.full).toBe(true)
    expect(pile.pick(pile.tiles[7]!).ok).toBe(false)
    pile.makeRoom(SET)
    expect(pile.shelf).toHaveLength(SHELF - SET)
    expect(shelf(pile)).toContain('aa')
  })
  it('finds a different return if keeping both pairs would block the only match', () => {
    const tiles = flat('aabbccdxabcddxx').map(t => ({ ...t, x: t.x + 4 }))
    // Both c tiles and x cover the last a. Everything else is under that a.
    for (const id of [4, 5, 7]) Object.assign(tiles[id]!, { x: id === 5 ? 2 : 0, y: id === 7 ? 2 : 0, z: 8 })
    for (let id = 8; id < tiles.length; id++) Object.assign(tiles[id]!, { x: 1, y: 1, z: 15 - id })
    const pile = new Pile({ tiles })
    take(pile, 0, 1, 2, 3, 4, 5, 6)
    const before = pile.snapshot()
    const { back, picks } = pile.rescuePlan()!
    expect(pile.snapshot()).toEqual(before)
    expect(back).toHaveLength(3)
    pile.putBack(back)
    take(pile, ...picks)
    expect(pile.setsLeft).toBe(4)
    expect(pile.full).toBe(false)
  })
  it('offers no rescue when no three picks can form a set', () => {
    const pile = new Pile({ tiles: flat('abcdefgabcdefgabcdefg').map((t) => ({ ...t, x: 0, z: 21 - t.id })) })
    take(pile, 0, 1, 2, 3, 4, 5, 6)
    const before = pile.snapshot()
    expect(pile.rescuePlan()).toBeNull()
    expect(pile.snapshot()).toEqual(before)
  })
  it('undoes the last tile, and the magnet finishes the nearest set', () => {
    const pile = new Pile({ tiles: flat('abaa') })
    take(pile, 0, 1)
    expect(pile.undo()?.id).toBe(1)
    expect(pile.isFree(pile.tiles[1]!)).toBe(true)
    expect(pile.magnet().taken).toHaveLength(SET)
    expect([pile.lying.size, pile.shelf.length]).toEqual([1, 0])
  })
  it('keeps complete sets after a shuffle', () => {
    const pile = new Pile(makeLevel(12))
    take(pile, pile.free()[0]!.id)
    pile.shuffle(seeded(3))
    expect(uneven(pile.tiles)).toEqual([])
  })
})

const uneven = (tiles: readonly Tile[]): string[] => [...new Set(tiles.map((t) => t.kind))].filter((k) => tiles.filter((t) => t.kind === k).length % SET !== 0)

describe('obstacles', () => {
  it('hides a parcel until nothing lies on it', () => {
    const pile = new Pile({ tiles: [{ id: 0, kind: 'a', x: 0, y: 0, z: 0, wrap: 'parcel' }, { id: 1, kind: 'b', x: 1, y: 1, z: 1 }] })
    expect(pile.isSecret(pile.tiles[0]!)).toBe(true)
    take(pile, 1)
    expect(pile.isSecret(pile.tiles[0]!)).toBe(false)
  })
  it('loosens an open rope with a set, and never blocks the whole pile', () => {
    const tiles = flat('aaabc')
    tiles[3]!.wrap = 'rope'
    tiles[4]!.wrap = 'rope'
    const pile = new Pile({ tiles })
    expect(pile.pick(pile.tiles[3]!).ok).toBe(false)
    take(pile, 0, 1, 2)
    expect(pile.isFree(pile.tiles[3]!)).toBe(true)
    const stuck = new Pile({ tiles: flat('ab').map((t, i) => (i === 1 ? { ...t, wrap: 'rope' as const } : t)) })
    take(stuck, 0)
    expect(stuck.isFree(stuck.tiles[1]!)).toBe(true)
  })
  it('loosens a rope uncovered by the magnet just like a picked set', () => {
    const tiles = flat('aaabbb')
    tiles[3]!.wrap = 'rope'
    tiles[2] = { ...tiles[2]!, x: 6, z: 1 }
    const pile = new Pile({ tiles })
    expect(pile.magnet().loosened.map((t) => t.id)).toEqual([3])
    expect(pile.isFree(pile.tiles[3]!)).toBe(true)
  })
  it('gives the gull one place until enough sets are made', () => {
    const pile = new Pile({ tiles: flat('aaabcdefg'), gull: 1 })
    expect(pile.places).toBe(SHELF - 1)
    take(pile, 0, 1, 2)
    expect(pile.places).toBe(SHELF)
  })
  it('melts ice with a set from beside it, not with one from further away', () => {
    const tiles = flat('aaaxbbb').map((t) => (t.kind === 'x' ? { ...t, x: 10, wrap: 'ice' as const } : t.kind === 'b' ? { ...t, x: t.x + 4 } : t))
    const pile = new Pile({ tiles })
    take(pile, 0, 1, 2)
    expect(pile.isFree(pile.tiles[3]!)).toBe(false)
    take(pile, 4, 5, 6)
    expect(pile.isFree(pile.tiles[3]!)).toBe(true)
  })
  it('melts ice alone when nothing is left beside it', () => {
    const tiles = flat('abc').map((t) => (t.id === 0 ? { ...t, x: 20, wrap: 'ice' as const } : t))
    const pile = new Pile({ tiles: [...tiles, { id: 3, kind: 'd', x: 18, y: 0, z: 0 }] })
    pile.pick(pile.tiles[3]!)
    expect(pile.isFree(pile.tiles[0]!)).toBe(false)
    pile.makeRoom(1)
    const lone = new Pile({ tiles })
    take(lone, 1)
    expect(lone.isFree(lone.tiles[0]!)).toBe(true)
  })
  it('opens every lock when the key is taken, also by the magnet', () => {
    const locked = (): Pile => new Pile({ tiles: flat('abbbcc').map((t) => (t.id > 3 ? { ...t, wrap: 'lock' as const } : t.id === 1 ? { ...t, wrap: 'key' as const } : t)) })
    const pile = locked()
    expect(pile.pick(pile.tiles[4]!).ok).toBe(false)
    const taken = pile.pick(pile.tiles[1]!)
    expect(taken.ok && taken.loosened.map((t) => t.id)).toEqual([4, 5])
    expect(pile.isFree(pile.tiles[4]!)).toBe(true)
    const pulled = locked()
    take(pulled, 2)
    expect(pulled.magnet().loosened.map((t) => t.id)).toEqual([4, 5])
  })
  it('covers the lowest row at high water, and goes back with undo', () => {
    const tiles: Tile[] = Array.from({ length: 12 }, (_, id) => ({ id, kind: `${id}`, x: id * 2, y: id === 0 ? 8 : 0, z: 0 }))
    tiles.forEach((t) => { t.kind = `${Math.floor(t.id / 3)}` })
    const pile = new Pile({ tiles, tide: 1 })
    const wet = [pile.isWet(pile.tiles[0]!)]
    for (let i = 3; i < 12; i++) { take(pile, i); wet.push(pile.isWet(pile.tiles[0]!)) }
    expect(wet).toEqual([false, false, false, false, false, false, true, true, true, false])
    take(pile, 1)
    const { tide } = pile
    pile.undo()
    expect(pile.tide).toBe(tide - 1)
  })
  it('keeps a move after undoing a shore pick past a cleared set', () => {
    const tiles = flat('dddccabbbaac').map((t) => ({ ...t, y: 'ac'.includes(t.kind) ? 8 : 0 }))
    const pile = new Pile({ tiles, tide: 1 })
    take(pile, 0, 1, 2, 3, 4, 5, 6, 7, 8)
    expect(pile.undo()?.id).toBe(5)
    expect(pile.free()).toHaveLength(4)
    expect(Pile.restore({ ...pile.snapshot(), tide: 9 }).free()).toHaveLength(4)
  })
  it('lets the water fall when nothing else is left to take', () => {
    const pile = new Pile({ tiles: flat('abc'), tide: 7 })
    expect(pile.isHigh).toBe(true)
    const dry = new Pile({ tiles: [...flat('ab').map((t) => ({ ...t, y: 8 })), { id: 2, kind: 'c', x: 0, y: 0, z: 0 }], tide: 7 })
    take(dry, 2)
    expect(dry.isHigh).toBe(false)
  })
})

describe('endless levels', () => {
  it('accepts 17 wins out of 100 at the five-point limit above a 12% target', () => {
    const steps = search({ level: 120, ease: 0, deals: 0 })
    let step = steps.next()
    while (!step.done && step.value[0]!.first < 2000) {
      step = steps.next(step.value.map(() => ({ tiles: flat('aaa'), wins: 2, early: 0 })))
    }
    expect(steps.next([5, 6, 6].map((wins) => ({ tiles: flat('aaa'), wins, early: 0 })))).toMatchObject({ done: true, value: { rate: 0.17 } })
  })
  it.each([1, 2, 5, 9, 10, 16, 26, 47, 100, 512])('level %i is complete and can be won', (n) => {
    const level = makeLevel(n)
    expect(uneven(level.tiles)).toEqual([])
    expect(level.tiles).toHaveLength(planFor(n).layers.reduce((a, b) => a + b, 0))
    expect(Array.from({ length: 60 }, (_, g) => carefulPlay(level, seeded(g + 1))).some(Boolean)).toBe(true)
  })
  it.each([16, 26, 36, 110, 120])('avoids repeated early losses in level %i', (n) => {
    const level = makeLevel(n)
    const study = studyDeal(level)
    const moves = Array.from({ length: 100 }, (_, i) => lossMove(level, seeded(20001 + i), study))
    expect(moves.filter((m) => m > 0 && m <= 10).length).toBeLessThanOrEqual(20)
    expect(moves).toContain(0)
    if (n === 26) expect(moves.filter((m) => !m).length).toBeGreaterThanOrEqual(50)
  })
  it('is always the same for the same level', () => { expect(makeLevel(23)).toEqual(makeLevel(23)) })
  it('gets harder evenly from ten levels to the next ten', () => {
    const mean = (from: number): number => Array.from({ length: 10 }, (_, i) => target(from + i)).reduce((a, b) => a + b, 0) / 10
    const steps = [1, 11, 21, 31, 41, 51].map(mean)
    for (let i = 1; i < steps.length; i++) {
      expect(steps[i]!).toBeLessThan(steps[i - 1]!)
      expect(steps[i - 1]! - steps[i]!).toBeLessThan(0.28)
    }
  })
  it('gives hints later and later, and none from level 15', () => {
    for (let n = 4; n < 15; n++) expect(hintAfter(n)!).toBeGreaterThan(hintAfter(n - 1)!)
    for (const n of [15, 16, 100]) expect(hintAfter(n)).toBeNull()
  })
  it('brings every find, and shows a new one in its first level', () => {
    expect(findsAt(500)).toBe(FINDS.length)
    expect(makeLevel(20).tiles.some((t) => t.kind === newFind(20))).toBe(true)
  })
  it('goes through the seasons without an end', () => {
    for (let c = 1; c < 30; c++) expect(looksOf(c).base).toBe(looksOf(c - 1).fresh)
    expect(animalsAt(1000)).toHaveLength(20)
    expect(new Set(TREATS.map((t) => t.id)).size).toBe(55)
  })
})

describe('wishes', () => {
  it('keeps the new stool when the wish is for a chair', () => {
    const level = makeLevel(110)
    expect(withWanted(level, 'chair').tiles.some((tile) => tile.kind === 'stool')).toBe(true)
  })
  it('puts the wanted find into a pile without changing anything else', () => {
    for (const n of [4, 11, 23, 58]) {
      const level = makeLevel(n)
      const shape = (tiles: readonly Tile[]): object[] => tiles.map(({ id, x, y, z, wrap }) => ({ id, x, y, z, wrap }))
      for (const wanted of FINDS.slice(0, findsAt(n))) {
        const { tiles } = withWanted(level, wanted)
        const kinds = [...new Set(tiles.map((t) => t.kind))]
        expect(shape(tiles)).toEqual(shape(level.tiles))
        expect(uneven(tiles)).toEqual([])
        expect(kinds).toHaveLength(new Set(level.tiles.map((t) => t.kind)).size)
        expect(kinds.some((a) => kinds.some((b) => alike(a, b)))).toBe(false)
        const most = Math.max(...kinds.filter((k) => k !== 'gift' && k !== newFind(n)).map((k) => tiles.filter((t) => t.kind === k).length))
        expect(tiles.filter((t) => t.kind === wanted).length).toBeGreaterThanOrEqual(most)
      }
    }
  })
  it('starts at level 4, tells every story once, one round after the other, and never ends', () => {
    const progress = { ...freshProgress(), level: WISHES_FROM - 1 }
    expect(settleWish(progress)).toBeNull()
    expect(progress.wish).toBeNull()
    const asked: string[] = []
    let coins = 0
    for (let i = 0; i < 60; i++) {
      // The fastest player needs a level for every two sets.
      progress.level += progress.wish ? Math.ceil(progress.wish.sets / 2) : 1
      if (progress.wish) { progress.wish.made = progress.wish.sets; coins += wishReward(progress.wish); asked.push(`${progress.wish.story}`); expect(wordsOf(progress.wish, progress).thanks.length).toBeGreaterThan(10) }
      const thanks = settleWish(progress)
      expect(thanks?.movesIn ?? false).toBe(i > 0 && i <= PEOPLE.length)
      expect(FINDS.slice(0, findsAt(progress.level))).toContain(progress.wish!.find)
    }
    expect(asked.lastIndexOf('true')).toBe(PEOPLE.length * 3 - 1)
    expect(Object.values(progress.told)).toEqual(PEOPLE.map(() => 3))
    expect([progress.granted, progress.coins]).toEqual([59, coins])
  })
  it('stays in the save, and nonsense is forgotten', () => {
    const progress = { ...freshProgress(), level: 9, told: { otto: 1 }, granted: 1 }
    const wish = { ...nextWish(progress), made: 1 }
    expect(clean(JSON.parse(JSON.stringify({ ...progress, wish }))).wish).toEqual(wish)
    for (const bad of [{ ...wish, who: 'nobody' }, { ...wish, find: 'toString' }, { ...wish, sets: 0 }, { ...wish, find: 'sled' }, 7]) expect(clean({ ...progress, wish: bad }).wish).toBeNull()
    expect(clean({ ...progress, told: { otto: 99, nobody: 2 } }).told).toEqual({ otto: 3 })
  })
})

describe('presents', () => {
  it('bring each helper and one surprise, never a thing twice', () => {
    const treats: string[] = [], surprises = new Set<string>()
    for (let level = 5; level <= 1500; level += 5) {
      const goodies = levelPresent(level, treats)
      expect(levelPresent(level, treats)).toEqual(goodies)
      expect(goodies.filter((g) => g.kind === 'helper').map((g) => g.name)).toEqual(['undo', 'magnet', 'shuffle'])
      const more = goodies.find((g) => g.kind !== 'helper' || g.count > 1)!
      surprises.add(more.kind)
      if (more.kind === 'treat') treats.push(more.treat.id)
    }
    expect(surprises.size).toBe(3)
    expect(new Set(treats).size).toBe(treats.length)
    expect(levelPresent(10, []).some((g) => g.kind === 'treat')).toBe(true)
  })
})

describe('places', () => {
  it('locks the destination as soon as the first tile is on the shelf', () => {
    const level = CHOICE_FROM, pile = new Pile(makeLevel(level))
    const game = { level, pile: pile.snapshot(), sets: pile.setsLeft, landed: 0, earned: 0, rescues: 0, helped: false }
    expect(mayChoose({ level, game })).toBe(true)
    pile.pick(pile.free()[0]!)
    expect(mayChoose({ level, game: { ...game, pile: pile.snapshot() } })).toBe(false)
  })
  it('are each mended once in a season, whatever the player chooses', () => {
    const progress = freshProgress(), random = seeded(3)
    for (let season = 0; season < 4; season++) {
      const mended: number[] = []
      for (let i = 0; i < CHAPTER; i++) {
        const choices = placeChoices(progress)
        expect(choices).toContain(progress.place)
        expect(choices).toHaveLength(progress.level < CHOICE_FROM ? 1 : Math.min(2, CHAPTER - i))
        progress.place = choices[Math.floor(random() * choices.length)]!
        mended.push(progress.place)
        progress.level++
        finishPlace(progress)
        expect(clean(progress)).toEqual(progress)
      }
      expect(mended.sort((a, b) => a - b)).toEqual(PLACES.map((_, i) => i))
      expect(progress.done).toEqual([])
    }
  })
  it('keep their order in an older save, and nonsense is forgotten', () => {
    expect(clean({ version: 5, level: 14 })).toMatchObject({ place: 3, done: [0, 1, 2] })
    for (const done of [[1, 1, 2], [0, 1, 44], 'x', [0]]) expect(clean({ level: 14, done, place: 99 })).toMatchObject({ place: 3, done: [0, 1, 2] })
    expect(clean({ level: 14, done: [4, 7, 9], place: 7 })).toMatchObject({ place: 0, done: [4, 7, 9] })
  })
  it('a thing stays where it was put, on dry land only', () => {
    const treats = ['rope-coil']
    expect(clean({ level: 9, treats, spots: { 'rope-coil': [900, 560] } }).spots).toEqual({ 'rope-coil': [900, 560] })
    for (const spots of [{ 'rope-coil': [20, 20] }, { 'rope-coil': [900] }, { 'rope-coil': 'here' }, { bench: [900, 560] }, 4]) expect(clean({ level: 9, treats, spots }).spots).toEqual({})
    for (const treat of TREATS) expect(onLand(treat.at), treat.id).toBe(true)
  })
})

describe('the save', () => {
  it('keeps requests within the unlocked pool and counts rescues as help', () => {
    const wish = { who: 'otto', find: 'rooftile', sets: 4, made: 0, story: false }
    expect(clean({ level: 4, wish }).wish).toBeNull()
    expect(clean({ level: 140, wish }).wish).toEqual(wish)
    const game = { level: 1, pile: new Pile(makeLevel(1)).snapshot(), rescues: 1 }
    expect(clean({ game }).game?.helped).toBe(true)
  })
  it('keeps usable fields when a date, story count or attempt counter is damaged', () => {
    const pile = new Pile(makeLevel(1)).snapshot()
    const game = { level: 1, pile, landed: 1e9, helped: 'false' }
    expect(clean({ day: 'never', days: 3, game })).toMatchObject({ day: '', days: 3, game: { sets: 3, landed: 0, helped: false } })
    const wish = { ...nextWish({ level: 8, told: {}, granted: 0 }), sets: 99 }
    expect(clean({ level: 8, wish, day: '2026-12-24' })).toMatchObject({ wish: null, day: '2026-12-24' })
  })
  it('drops an impossible shelf or layer without losing the island', () => {
    const pile = new Pile(makeLevel(1)).snapshot()
    const triple = pile.tiles.filter((t) => t.kind === pile.tiles[0]!.kind).map((t) => t.id)
    for (const shelf of [triple, pile.lying.slice(0, 7)]) {
      const bad = { ...pile, lying: pile.lying.filter((id) => !shelf.includes(id)), shelf, taken: shelf, gull: 1 }
      expect(clean({ coins: 25, game: { level: 1, pile: bad } })).toMatchObject({ coins: 25, game: null })
    }
    const tile = pile.tiles[0]!
    for (const spot of [{ z: 1e9 }, { x: 500 }, { y: 500 }]) {
      pile.tiles[0] = { ...tile, ...spot }
      expect(clean({ coins: 25, game: { level: 1, pile } })).toMatchObject({ coins: 25, game: null })
    }
  })
  it('rejects a malformed wrap that looks frozen but can be picked', () => {
    const pile = new Pile(makeLevel(1)).snapshot()
    const tile = pile.tiles[0]!
    tile.wrap = 'ice'
    expect(clean({ game: { level: 1, pile } }).game?.pile.tiles[0]?.wrap).toBe('ice')
    Object.assign(tile, { wrap: ['ice'] })
    expect(clean({ coins: 25, game: { level: 1, pile } })).toMatchObject({ coins: 25, game: null })
  })
  it('rejects incomplete sets and a missing or repeated undo entry', () => {
    const tiles = flat('aaabbb').map((tile) => ({ ...tile, kind: tile.kind === 'a' ? 'bottle' : 'chair' }))
    const pile = new Pile({ tiles })
    take(pile, 0, 3)
    const game = { level: 1, pile: pile.snapshot() }
    expect(clean({ game }).game).not.toBeNull()
    for (const change of [{ taken: [0] }, { taken: [0, 0] }, { taken: [0, 3, 3] }, { lying: [1] }]) {
      expect(clean({ game: { ...game, pile: { ...game.pile, ...change } } }).game).toBeNull()
    }
  })
  it('goes on from the same tile', () => {
    const level = makeLevel(30)
    const pile = new Pile(level)
    pile.magnet()
    for (let i = 0; i < 9 && !pile.full; i++) pile.pick(pile.free()[0]!)
    const progress = { ...freshProgress(), level: 30, place: 7, done: [0, 1, 2, 3, 4, 5, 6, 8, 9], game: { level: 30, pile: pile.snapshot(), sets: 29, landed: 29 - pile.setsLeft, earned: 4, rescues: 0, helped: true } }
    const loaded = clean(JSON.parse(JSON.stringify(progress)))
    expect(loaded).toEqual(progress)
    expect(Pile.restore(loaded.game!.pile).snapshot()).toEqual(pile.snapshot())
    const empty = { ...loaded.game!.pile, lying: [], shelf: [0, 1, 2], taken: [0, 1, 2] }
    expect(clean({ ...loaded, game: { ...loaded.game, pile: empty } })).toMatchObject({ game: null, level: 30, done: progress.done })
    loaded.game!.pile.tiles[0]!.kind = 'not-an-item'
    expect(clean(loaded)).toMatchObject({ game: null, level: 30, done: progress.done })
  })
  it('takes over the first trial and survives nonsense', () => {
    expect(clean({ level: 0, coins: 515, wins: 10, helpers: { undo: 2, magnet: 0, shuffle: 4 } })).toMatchObject({ level: 11, coins: 515, helpers: { undo: 2, magnet: 0, shuffle: 4 } })
    for (const bad of [null, 5, 'x', { version: 2, level: -3, helpers: null, finds: 4, game: { level: 1, pile: {} } }]) expect(clean(bad)).toEqual(freshProgress())
  })
  it('fits the difficulty to the player within limits', () => {
    let ease = 0
    for (let i = 0; i < 50; i++) ease = adjust(ease, 'clean')
    expect(ease).toBeCloseTo(-0.25)
    expect(adjust(ease, 'lost')).toBeGreaterThan(ease)
  })
  it('asks a slowly growing price for a rescue', () => {
    expect([1, 10, 16, 30, 200].map((n) => rescuePrice(n, 0))).toEqual([0, 0, 30, 100, 100])
    expect(rescuePrice(1, 1)).toBe(100)
  })
  it('gives more for each day of the week', () => {
    for (let d = 1; d < 7; d++) expect(coinsIn(dayPresent(d))).toBeGreaterThan(coinsIn(dayPresent(d - 1)))
  })
})
