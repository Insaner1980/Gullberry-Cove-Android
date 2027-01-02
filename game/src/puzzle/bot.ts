import { beside, Pile, SET, type Deal, type Random, type Tile, type Wrap } from './rules.ts'

/** How often the player overlooks the best plan. */
const SLIP = 0.1
/** How far off the player's guess of the cost of a plan may be, in tenths of a tile. */
const BLUR = 14
/** What it costs, in tenths of a tile, that something holds a tile of the plan. The way to a key is counted tile by tile. */
const HELD: Partial<Record<Wrap, number>> = { rope: 12, ice: 16 }
const WET = 8
/** What it is worth that a set melts a tile, or that the key is on the way. */
const MELTS = 5
const OPENS = 8

/** Plays like a person who thinks ahead: sees what sticks out of the pile, plans a whole set and counts how much shelf it needs. Tells whether it wins. */
export function carefulPlay(deal: Deal, random: Random, study = studyDeal(deal)): boolean {
  return lossMove(deal, random, study) === 0
}

/** Zero means a win. Count picks, including the ones that cleared a set. */
export function lossMove(deal: Deal, random: Random, study = studyDeal(deal)): number {
  const pile = new Pile(deal)
  let moves = 0
  while (!pile.won && !pile.full) {
    pile.pick(choose(pile, random, study))
    moves++
  }
  return pile.won ? 0 : moves
}

/** At least a quarter of the tile can be seen. Bits 1 and 2 are its upper quarters, 4 and 8 the lower ones. */
function cover(tile: Tile, { x, y }: Tile): number {
  let across = 3
  if (x < tile.x) across = 1
  else if (x > tile.x) across = 2
  return (y <= tile.y ? across : 0) | (y >= tile.y ? across << 2 : 0)
}
function countBits(word: number): number {
  let n = word - ((word >>> 1) & 0x55555555)
  n = (n & 0x33333333) + ((n >>> 2) & 0x33333333)
  return Math.imul((n + (n >>> 4)) & 0x0f0f0f0f, 0x01010101) >>> 24
}
/** Tiles as bits, one for each id. Paths are joined and compared thousands of times for every level, and with sets of objects that is slow on a phone.
 * Browsers keep numbers of 30 bits in a plain list as they are, and such a short list is made faster than a typed one. */
type Bits = number[]
const WORD = 30
function noBits(pile: Deal | Pile): Bits {
  const bits: Bits = []
  for (let i = 0; i < pile.tiles.length; i += WORD) bits.push(0)
  return bits
}
const has = (bits: Bits, id: number): boolean => (bits[Math.trunc(id / WORD)]! & (1 << id % WORD)) !== 0
const add = (bits: Bits, id: number): void => { bits[Math.trunc(id / WORD)]! |= 1 << id % WORD }
const join = (bits: Bits, more: Bits): void => { for (let w = 0; w < bits.length; w++) bits[w]! |= more[w]! }

/** All that lies there of one kind, and those of them that the player can see. */
type Kind = { all: Bits; seen: Tile[]; index: number }

/** Every trial has the same kinds and overlaps. Only the tiles still present count on a move. */
export function studyDeal(deal: Deal | Pile) {
  const pile = deal instanceof Pile ? deal : new Pile(deal)
  const kinds = new Map<string, Kind>()
  const byId = pile.tiles.map((t) => {
    let kind = kinds.get(t.kind)
    if (!kind) {
      kind = { all: noBits(pile), seen: [], index: kinds.size }
      kinds.set(t.kind, kind)
    }
    add(kind.all, t.id)
    return kind
  })
  const above = pile.tiles.map((t) => pile.blockers(t).map((b) => ({ id: b.id, mask: cover(t, b) })))
  return { byId, above, kinds: [...kinds.values()] }
}

type Study = ReturnType<typeof studyDeal>
type Turn = ReturnType<typeof studyTurn>

function covered(tile: Tile, above: Study['above'], present: Bits): boolean {
  let hidden = 0
  for (const b of above[tile.id]!) if (has(present, b.id)) hidden |= b.mask
  return hidden === 15
}

function studyTurn(pile: Pile, { byId, above, kinds }: Study, held: number[]) {
  const rest = pile.rest()
  let key: Tile | undefined
  const frozen: Tile[] = []
  const present = noBits(pile)
  for (const t of rest) {
    add(present, t.id)
    if (t.wrap === 'key') key = t
    if (t.wrap === 'ice') frozen.push(t)
  }
  /** What has to be taken first to get a tile, and the tile itself. */
  const paths: (Bits | undefined)[] = []
  const pathTo = (tile: Tile): Bits => {
    let path = paths[tile.id]
    if (path) return path
    path = noBits(pile)
    paths[tile.id] = path
    add(path, tile.id)
    for (const b of above[tile.id]!) if (has(present, b.id)) join(path, pathTo(pile.tiles[b.id]!))
    // No lock ever lies on the way to the key.
    if (tile.wrap === 'lock' && key) join(path, pathTo(key))
    return path
  }
  // Everything the player can see.
  for (const kind of kinds) kind.seen.length = 0
  const visible: Kind[] = []
  const known = noBits(pile)
  for (const t of rest) {
    if (pile.isSecret(t) || covered(t, above, present)) continue
    const kind = byId[t.id]!
    if (!kind.seen.length) visible.push(kind)
    add(known, t.id)
    kind.seen.push(t)
  }
  return { pile, byId, held, frozen, known, visible, pathTo }
}

/** Add the tile with the fewest others in the way until the set is complete. */
function pathFor({ pile, pathTo, held }: Turn, { all, seen, index }: Kind): Bits {
  const path = noBits(pile)
  const left = [...seen]
  for (let need = SET - held[index]!; need > 0; need--) {
    let best = 0, fewest = Infinity
    for (let i = 0; i < left.length; i++) {
      const way = pathTo(left[i]!)
      let extra = 0
      for (let w = 0; w < path.length; w++) extra += countBits(way[w]! & ~all[w]! & ~path[w]!)
      if (extra < fewest) { best = i; fewest = extra }
    }
    join(path, pathTo(left.splice(best, 1)[0]!))
  }
  return path
}

function obstacleCost(pile: Pile, tile: Tile): number {
  return (tile.wrap && HELD[tile.wrap] || 0) + (pile.isWet(tile) ? WET : 0) - (tile.wrap === 'key' ? OPENS : 0)
}

function shelfChange(count: number[], index: number): number {
  const n = count[index]! + 1
  count[index] = n % SET
  return n === SET ? 1 - SET : 1
}

/** What stays on the shelf when the set has gone, and what it costs to get there. */
function pathCost({ pile, held, byId, known, frozen }: Turn, kind: Kind, path: Bits, random: Random): number {
  const have = held[kind.index]!
  const count = held.slice()
  const own: Tile[] = []
  let size = 0, other = 0, toll = 0
  // Visit just the bits on the path, in the same increasing order as the pile.
  for (let w = 0; w < path.length; w++) for (let bits = path[w]!; bits; bits &= bits - 1) {
    const p = pile.tiles[w * WORD + 31 - Math.clz32(bits & -bits)]!
    size++
    toll += obstacleCost(pile, p)
    const otherKind = byId[p.id]!
    if (otherKind === kind) own.push(p)
    else if (!has(known, p.id)) other++
    else other += shelfChange(count, otherKind.index)
  }
  for (const f of frozen) if (!has(path, f.id) && own.some((p) => beside(p, f))) toll -= MELTS
  const peak = pile.shelf.length + other + SET - 1 - have
  return other * 10 + toll - have * 4 + size * 0.5 + random() * BLUR + (peak >= pile.places ? 60 : 0)
}

export function choose(pile: Pile, random: Random, study = studyDeal(pile)): Tile {
  const { byId, kinds } = study
  const free = pile.free()
  const held = new Array<number>(kinds.length).fill(0)
  for (const t of pile.shelf) held[byId[t.id]!.index]!++
  const ready = free.find((t) => held[byId[t.id]!.index] === SET - 1)
  if (ready) return ready

  const turn = studyTurn(pile, study, held)
  const plans: { cost: number; path: Bits }[] = []
  // In the order in which the first of each kind is seen.
  for (const kind of turn.visible) {
    if (kind.seen.length + held[kind.index]! < SET) continue
    const path = pathFor(turn, kind)
    plans.push({ cost: pathCost(turn, kind, path, random), path })
  }
  plans.sort((a, b) => a.cost - b.cost)
  const plan = plans[plans.length > 1 && random() < SLIP ? 1 : 0]
  const steps = plan ? free.filter((t) => has(plan.path, t.id)) : []
  const pool = steps.length > 0 ? steps : free
  const worth = (t: Tile): number => held[byId[t.id]!.index]! * 10 + byId[t.id]!.seen.length + random()
  let best = pool[0]!, top = worth(best)
  for (let i = 1; i < pool.length; i++) {
    const tile = pool[i]!, score = worth(tile)
    if (score > top) { best = tile; top = score }
  }
  return best
}
