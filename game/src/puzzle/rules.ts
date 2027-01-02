/** Three of a kind: take free tiles from a pile to a shelf with seven places. Three alike leave, a full shelf ends the try. */
export const SHELF = 7
export const SET = 3
export const GIFT = 'gift'

/** A tile is two units wide and high, so a tile may lie half over its neighbours. A higher `z` lies on top. */
export type Spot = { readonly x: number; readonly y: number; readonly z: number }
/** `parcel` hides what it holds until nothing lies on it. The others hold a tile: `rope` until a set is made while it lies open,
 * `ice` until a set is made with a tile from beside it, and `lock` until the tile with the `key` is taken. */
export type Wrap = 'parcel' | 'rope' | 'ice' | 'lock' | 'key'
const HOLDS: ReadonlySet<Wrap | undefined> = new Set<Wrap>(['rope', 'ice', 'lock'])
export type Tile = Spot & { readonly id: number; kind: string; wrap?: Wrap }
export type Random = () => number
/** What a level starts with. `gull` and `tide` are zero when the level has none. */
export type Deal = { tiles: Tile[]; gull: number; tide: number }
/** A pile in the middle of a game, as it is saved. */
export type Snapshot = Deal & { lying: number[]; shelf: number[]; taken: number[] }

export function seeded(seed: number): Random {
  let a = seed
  return () => {
    // Wrap the seed to the low 32 bits on every draw.
    a = (a + 0x6d2b79f5) & 0xffffffff
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
export function shuffled<T>(list: readonly T[], random: Random): T[] {
  const out = [...list]
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j]!, out[i]!]
  }
  return out
}

export const pickOne = <T>(list: readonly T[], random: Random): T => list[Math.floor(random() * list.length)]!
/** How many tiles there are of each kind, in the order in which the kinds turn up. */
export function countKinds(tiles: readonly Tile[]): Map<string, number> {
  const count = new Map<string, number>()
  for (const { kind } of tiles) count.set(kind, (count.get(kind) ?? 0) + 1)
  return count
}

export const over = (top: Spot, below: Spot): boolean => top.z > below.z && Math.abs(top.x - below.x) < 2 && Math.abs(top.y - below.y) < 2

/** Two tiles touch or lie partly on each other. */
export const beside = (a: Spot, b: Spot): boolean => Math.abs(a.x - b.x) <= 2 && Math.abs(a.y - b.y) <= 2

/** The water stays low for a few moves and then covers the lowest row for a few. */
const LOW_WATER = 6
const HIGH_WATER = 3
const TIDE = LOW_WATER + HIGH_WATER

function unwrap(tiles: Tile[]): Tile[] {
  for (const t of tiles) t.wrap = undefined
  return tiles
}

/** Which tiles lie on each tile and under it, as positions in the deal. */
type Layout = { readonly above: readonly (readonly number[])[]; readonly below: readonly (readonly number[])[] }
const layouts = new WeakMap<readonly Tile[], Layout>()
/** A deal is played hundreds of times to measure it, and how it lies never changes, so this is worked out once. */
function layoutOf(tiles: readonly Tile[]): Layout {
  let layout = layouts.get(tiles)
  if (!layout) {
    const those = (match: (other: Tile, tile: Tile) => boolean): number[][] => tiles.map((t) => tiles.filter((o) => match(o, t)).map((o) => o.id))
    layout = { above: those(over), below: those((o, t) => over(t, o)) }
    layouts.set(tiles, layout)
  }
  return layout
}
const NONE: readonly Tile[] = []

/** `loosened` are the tiles that nothing holds any more after this move. */
type Pick = { ok: false; blockers: readonly Tile[] } | { ok: true; matched: Tile[]; loosened: Tile[] }

export class Pile {
  /** The index of a tile in this list is its id. */
  readonly tiles: readonly Tile[]
  readonly lying: ReadonlySet<number>
  /** Tiles on the shelf, alike ones side by side. */
  readonly shelf: Tile[] = []
  /** The number of sets after which the gull leaves its place on the shelf. */
  gull: number
  /** Counts the moves of the tide from 1. Zero in a level without a tide. */
  tide: number
  /** Tiles from here down stand in the water when it is high. */
  readonly shore: number
  /** Tiles on the shelf in the order they were taken. */
  private taken: Tile[] = []
  private readonly layout: Layout
  /** The same as `lying`, for changes. */
  private readonly there = new Set<number>()
  /** How many tiles lie on each tile. */
  private readonly load: Uint8Array
  /** What `rest` gave last, until something moves. */
  private left: readonly Tile[] | null = null

  constructor({ tiles, gull = 0, tide = 0 }: { tiles: readonly Tile[]; gull?: number; tide?: number }, lying: readonly number[] = tiles.map((t) => t.id)) {
    this.tiles = tiles.map((t) => ({ ...t }))
    this.layout = layoutOf(tiles)
    this.load = new Uint8Array(tiles.length)
    this.lying = this.there
    for (const id of lying) this.lay(id)
    this.gull = gull
    this.tide = tide
    this.shore = Math.max(...tiles.map((t) => t.y)) - 1
  }
  static restore(s: Snapshot): Pile {
    const pile = new Pile(s, s.lying)
    pile.shelf.push(...s.shelf.map((id) => pile.tiles[id]!))
    pile.taken = s.taken.map((id) => pile.tiles[id]!)
    if (!pile.full && !pile.free().length) pile.freeStuck()
    return pile
  }
  snapshot(): Snapshot {
    return { tiles: this.tiles.map((t) => ({ ...t })), lying: [...this.lying], shelf: this.shelf.map((t) => t.id), taken: this.taken.map((t) => t.id), gull: this.gull, tide: this.tide }
  }

  get places(): number { return this.gull > 0 ? SHELF - 1 : SHELF }
  get won(): boolean { return this.lying.size === 0 && this.shelf.length === 0 }
  get full(): boolean { return this.shelf.length >= this.places }
  get setsLeft(): number { return (this.lying.size + this.shelf.length) / SET }
  get canUndo(): boolean { return this.taken.length > 0 }
  private lay(id: number): void {
    this.there.add(id)
    this.left = null
    for (const under of this.layout.below[id]!) this.load[under]!++
  }
  private lift(id: number): void {
    if (!this.there.delete(id)) return
    // Keep id order without scanning the whole deal again. Older views stay intact.
    if (this.left) {
      const next = this.left.slice()
      next.splice(next.indexOf(this.tiles[id]!), 1)
      this.left = next
    }
    for (const under of this.layout.below[id]!) this.load[under]!--
  }
  rest(): readonly Tile[] {
    this.left ??= this.tiles.filter((t) => this.lying.has(t.id))
    return this.left
  }
  blockers(tile: Tile): readonly Tile[] { return this.load[tile.id] === 0 ? NONE : this.layout.above[tile.id]!.filter((id) => this.lying.has(id)).map((id) => this.tiles[id]!) }
  /** Nothing lies on it. Something may still hold it. */
  isOpen(tile: Tile): boolean { return this.load[tile.id] === 0 && this.lying.has(tile.id) }
  isFree(tile: Tile): boolean { return this.isOpen(tile) && !HOLDS.has(tile.wrap) && !this.isWet(tile) }
  free(): Tile[] { return this.rest().filter((t) => this.isFree(t)) }
  /** The tide matters as long as something lies on the shore. */
  get hasTide(): boolean { return this.tide > 0 && this.rest().some((t) => t.y >= this.shore) }
  get isHigh(): boolean { return this.tide > 0 && (this.tide - 1) % TIDE >= LOW_WATER }
  /** Moves until the water rises or falls. */
  get turnsIn(): number { const at = (this.tide - 1) % TIDE; return (at < LOW_WATER ? LOW_WATER : TIDE) - at }
  isWet(tile: Tile): boolean { return this.isHigh && tile.y >= this.shore && this.lying.has(tile.id) }
  /** A closed parcel does not show what it holds. */
  isSecret(tile: Tile): boolean { return tile.wrap === 'parcel' && this.lying.has(tile.id) && !this.isOpen(tile) }

  pick(tile: Tile): Pick {
    if (!this.isFree(tile) || this.full) return { ok: false, blockers: this.blockers(tile) }
    this.lift(tile.id)
    this.taken.push(tile)
    const last = this.shelf.findLastIndex((t) => t.kind === tile.kind)
    this.shelf.splice(last < 0 ? this.shelf.length : last + 1, 0, tile)
    if (this.tide > 0) this.tide++
    const unlocked = this.unlock([tile])
    const alike = this.shelf.filter((t) => t.kind === tile.kind)
    const matched = alike.length < SET ? [] : alike
    return { ok: true, matched, loosened: [...unlocked, ...(matched.length > 0 ? this.finish(matched) : this.freeStuck())] }
  }
  /** A finished set leaves, loosens the ropes that lie open, melts the ice beside it and brings the gull closer to leaving. */
  private finish(set: readonly Tile[]): Tile[] {
    const unlocked = this.unlock(set)
    this.leave(set)
    const loose = this.rest().filter((t) => (t.wrap === 'rope' && this.isOpen(t)) || (t.wrap === 'ice' && set.some((s) => beside(s, t))))
    this.gull = Math.max(0, this.gull - 1)
    return [...unwrap(loose), ...unlocked, ...this.freeStuck()]
  }
  private unlock(taken: readonly Tile[]): Tile[] {
    const keys = taken.filter((t) => t.wrap === 'key')
    if (keys.length === 0) return []
    unwrap(keys)
    return unwrap(this.rest().filter((t) => t.wrap === 'lock'))
  }
  /** Nothing ever holds the whole pile, and ice melts alone when nothing is left beside it. */
  private freeStuck(): Tile[] {
    const rest = this.rest()
    const alone = unwrap(rest.filter((t) => t.wrap === 'ice' && !rest.some((o) => o !== t && beside(o, t)) && !this.shelf.some((o) => beside(o, t))))
    if (rest.some((t) => this.isFree(t))) return alone
    const open = rest.filter((t) => this.isOpen(t))
    if (open.length === 0) return alone
    if (this.isHigh) this.tide += this.turnsIn
    return open.some((t) => this.isFree(t)) ? alone : [...alone, ...unwrap(open)]
  }
  private leave(tiles: readonly Tile[]): void {
    for (const t of tiles) {
      const at = this.shelf.indexOf(t)
      if (at >= 0) this.shelf.splice(at, 1)
      this.lift(t.id)
    }
    this.taken = this.taken.filter((t) => !tiles.includes(t))
  }

  /** Puts the last taken tile back where it was. */
  undo(): Tile | undefined {
    const tile = this.taken.at(-1)
    if (!tile) return undefined
    if (this.tide > 1) this.tide--
    this.putBack([tile])
    return tile
  }
  putBack(tiles: readonly Tile[]): void {
    this.leave(tiles)
    for (const t of tiles) this.lay(t.id)
    if (this.isHigh) this.freeStuck()
  }
  /** Frees places after a full shelf: the tiles that are furthest from a set go back. */
  makeRoom(count: number): Tile[] {
    const alike = (t: Tile): number => this.shelf.filter((o) => o.kind === t.kind).length
    const back = [...this.taken].reverse().sort((a, b) => alike(a) - alike(b)).slice(0, count)
    this.putBack(back)
    return back
  }
  /** Try the usual return first, then the other triples. Never change the live board while offering a rescue. */
  rescuePlan(): { back: Tile[]; picks: number[] } | null {
    if (!this.full) return null
    const saved = this.snapshot()
    const first = Pile.restore(saved)
    const preferred = first.makeRoom(SET).map((t) => this.tiles[t.id]!)
    const path = first.pathToSet()
    if (path) return { back: preferred, picks: path }
    const order = [...preferred, ...this.taken.filter((t) => !preferred.includes(t))]
    for (let i = 0; i < order.length - 2; i++) {
      for (let j = i + 1; j < order.length - 1; j++) {
        for (let k = Math.max(j + 1, SET); k < order.length; k++) {
          const back = [order[i]!, order[j]!, order[k]!]
          const test = Pile.restore(saved)
          test.putBack(back.map((t) => test.tiles[t.id]!))
          const picks = test.pathToSet()
          if (picks) return { back, picks }
        }
      }
    }
    return null
  }
  private pathToSet(): number[] | null {
    const held = countKinds(this.shelf)
    const free = this.free()
    const match = free.find((t) => held.get(t.kind) === SET - 1)
    if (match) return [match.id]
    if (this.places - this.shelf.length <= 1) return null
    const saved = this.snapshot()
    // Only the wrapping changes on a pick. Reuse the board geometry across branches.
    layouts.set(saved.tiles, this.layout)
    for (const tile of free) {
      const next = Pile.restore(saved)
      next.pick(next.tiles[tile.id]!)
      const picks = next.pathToSet()
      if (picks) return [tile.id, ...picks]
    }
    return null
  }
  /** Finishes the set that is closest to ready, also from under other tiles. */
  magnet(): { taken: Tile[]; loosened: Tile[] } {
    const best = [...countKinds(this.shelf)].sort((a, b) => b[1] - a[1])[0]?.[0] ?? this.free()[0]?.kind
    if (best === undefined) return { taken: [], loosened: [] }
    const here = this.shelf.filter((t) => t.kind === best)
    const more = this.rest().filter((t) => t.kind === best).sort((a, b) => Number(this.isFree(b)) - Number(this.isFree(a)) || b.z - a.z)
    const taken = [...here, ...more.slice(0, SET - here.length)]
    return { taken, loosened: this.finish(taken) }
  }
  shuffle(random: Random): void {
    const rest = this.rest()
    const kinds = shuffled(rest.map((t) => t.kind), random)
    rest.forEach((t, i) => { t.kind = kinds[i]! })
  }
}
