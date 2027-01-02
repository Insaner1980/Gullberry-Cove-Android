import { lossMove, studyDeal } from './bot.ts'
import { countKinds, GIFT, over, pickOne, seeded, SET, shuffled, type Deal, type Random, type Spot, type Tile } from './rules.ts'

/** Places on the island in the order they change. Position and size are shares of the painting's width and height. */
export type Place = { name: string; x: number; y: number; size: number }
export const PLACES: readonly Place[] = [
  { name: 'Boathouse', x: 0.275, y: 0.7, size: 0.15 },
  { name: 'Sauna beach', x: 0.665, y: 0.7, size: 0.15 },
  { name: 'Greenhouse', x: 0.18, y: 0.45, size: 0.14 },
  { name: 'Café', x: 0.53, y: 0.48, size: 0.12 },
  { name: 'Pine camp', x: 0.27, y: 0.25, size: 0.15 },
  { name: 'Red cottage', x: 0.42, y: 0.35, size: 0.12 },
  { name: 'Market', x: 0.62, y: 0.33, size: 0.12 },
  { name: 'Workshop', x: 0.79, y: 0.45, size: 0.15 },
  { name: 'Windmill', x: 0.5, y: 0.13, size: 0.13 },
  { name: 'Lighthouse', x: 0.77, y: 0.17, size: 0.16 },
]
/** Levels in one season. Each level changes one place. */
export const CHAPTER = PLACES.length

/** Finds in the order they turn up. The first ones are the easiest to tell apart. */
export const FINDS: readonly string[] = [
  'bottle', 'chair', 'can', 'clock', 'jar', 'bell', 'radio', 'basket', 'birdhouse', 'biscuit', 'camera', 'barrel', 'hat', 'vase',
  'battery', 'spade', 'toyboat', 'float', 'scarf', 'pot', 'pail', 'sweater', 'kettle', 'teddy', 'umbrella', 'tile', 'lifebuoy', 'postcard', 'drum', 'comb',
  'telephone', 'mittens', 'pinwheel', 'lamp', 'anchor', 'teacup', 'sled', 'shutter', 'accordion', 'crate', 'boots', 'oar', 'binoculars', 'plate', 'suitcase', 'fan',
  'gramophone', 'blanket', 'violin', 'jug', 'top', 'newspaper', 'skates', 'torch', 'cuckoo', 'mirror', 'compass', 'rake', 'typewriter', 'bowl', 'rockinghorse',
  'sail', 'scales', 'globe', 'grinder', 'generator', 'sewingmachine',
  'frame', 'stool', 'drawer', 'bicycle', 'saucepan', 'hinge', 'pane', 'bag', 'curtain', 'box', 'map', 'notebook', 'tube', 'paperbag', 'tub', 'claypot', 'rooftile',
]

export function validTiles(tiles: unknown): tiles is Tile[] {
  return Array.isArray(tiles) && tiles.length > 0 && tiles.length % SET === 0
    && tiles.every((t, i) => t?.id === i && [t.x, t.y, t.z].every(Number.isInteger)
      && t.x >= 0 && t.x + 2 <= COLUMNS * 2 && t.y >= 0 && t.y + 2 <= ROWS * 2
      && t.z >= 0 && t.z < tiles.length && (t.kind === GIFT || FINDS.includes(t.kind))
      && (t.wrap === undefined || ['parcel', 'rope', 'ice', 'lock', 'key'].includes(t.wrap)))
    && new Set(tiles.map((t) => `${t.x},${t.y},${t.z}`)).size === tiles.length
}
const START_FINDS = 14
/** Finds that would be mixed up at a small size never share a pile. */
const LOOKALIKES = [['pot', 'claypot'], ['crate', 'drawer', 'box'], ['chair', 'stool'], ['paperbag', 'box'], ['frame', 'mirror'], ['jug', 'teacup'], ['pail', 'saucepan'], ['spade', 'oar', 'rake'], ['globe', 'float'], ['bowl', 'teacup'], ['notebook', 'bag'], ['postcard', 'map'], ['tub', 'basket'], ['cuckoo', 'birdhouse', 'grinder'], ['suitcase', 'drawer', 'bag'], ['sled', 'crate']]
export const alike = (a: string, b: string): boolean => a !== b && LOOKALIKES.some((group) => group.includes(a) && group.includes(b))

export const findsAt = (level: number): number => Math.min(FINDS.length, START_FINDS + Math.floor(level / 2))
/** The level in which the find at this position of `FINDS` turns up. */
export const levelOfFind = (index: number): number => (index + 1 - START_FINDS) * 2
export const newFind = (level: number): string | undefined => (findsAt(level) > findsAt(level - 1) ? FINDS[findsAt(level) - 1] : undefined)

/** Every fifth level is hard, every tenth very hard, and the level after it is a rest. */
export type Mood = 'normal' | 'hard' | 'storm'
export function moodOf(level: number): Mood {
  if (level < 10) return 'normal'
  if (level % 10 === 0) return 'storm'
  return level % 5 === 0 ? 'hard' : 'normal'
}
/** One find in every seventh pile is gilded. */
export const GILDED_EVERY = 7
const PARCELS_FROM = 8
const ROPES_FROM = 16
const GULL_FROM = 26
const ICE_FROM = 36
const LOCKS_FROM = 50
const TIDE_FROM = 65

/** The hand shows every tap in the first levels. */
export const COACHED = 2
const LAST_HINT = 14
/** How long to wait before three alike wiggle, in milliseconds. Longer in each level, and later on the player searches alone. */
export const hintAfter = (level: number): number | null => (level <= LAST_HINT ? 7000 + Math.max(0, level - 3) * 1000 : null)

/** The share of tries that the careful player should win, without helpers. It falls evenly and never below what a good player can do. */
export function target(level: number, ease = 0): number {
  const steady = 0.18 + 0.82 * Math.exp(-Math.max(0, level - 3) / 20)
  const wave = { normal: 0, hard: -0.08, storm: -0.15 }[moodOf(level)] + (level > 10 && level % 10 === 1 ? 0.08 : 0)
  // Give players time to learn the six-space shelf on the gull's first visit.
  const lesson = level === GULL_FROM ? 0.1 : 0
  return Math.min(1, Math.max(0.12, steady + wave + lesson + (level > 3 ? ease : 0)))
}

type Shape = 'hill' | 'ring' | 'twins' | 'bands' | 'cross' | 'wells'
type Plan = { level: number; columns: number; rows: number; layers: number[]; kinds: number; gifts: number; parcels: number; ropes: number; gull: number; ice: number; locks: number; tide: boolean; shape: Shape }
export type Level = Deal & { level: number; rate: number }

const COLUMNS = 6
const FIRST_LAYERS = [[9], [12, 6], [15, 9, 3], [16, 10, 7], [18, 12, 9], [18, 14, 10, 3], [20, 14, 10, 4], [20, 14, 11, 6], [20, 16, 12, 6]]
const ROWS = 5
const SHAPES: readonly Shape[] = ['hill', 'twins', 'ring', 'hill', 'bands', 'cross', 'wells']

function boardFor(level: number, mood: Mood) {
  let columns = COLUMNS
  if (level === 1) columns = 3
  else if (level === 2) columns = 4
  else if (level < 5) columns = 5
  if (level < 3) return { columns, rows: 3, gifts: 0 }
  return { columns, rows: level < 5 ? 4 : ROWS, gifts: mood === 'normal' ? 1 : 2 }
}

/** What a level is made of. It grows for more than a hundred levels, a little at a time. One who wins easily gets more kinds. */
export function planFor(level: number, ease = 0): Plan {
  const mood = moodOf(level)
  const first = FIRST_LAYERS[level - 1]?.reduce((a, b) => a + b, 0)
  const grown = 57 + 48 * (1 - Math.exp(-(level - 10) / 45))
  const tiles = first ?? SET * Math.round((grown + { normal: 0, hard: 6, storm: 12 }[mood] - (level % 10 === 1 ? 12 : 0)) / SET)
  const { columns, rows, gifts } = boardFor(level, mood)
  const sets = tiles / SET - gifts
  const share = (from: number, most: number, slow: number): number => (level < from ? 0 : most * (0.35 + 0.65 * (1 - Math.exp(-(level - from) / slow))))
  const hard = mood !== 'normal', storm = mood === 'storm'
  // The later obstacles need room to be understood, so only parcels are there when one of them is new.
  const debut = [ICE_FROM, LOCKS_FROM, TIDE_FROM].includes(level)
  const turn = (from: number, comes: boolean): boolean => level === from || (level > from && !debut && comes)
  return {
    level, columns, rows, gifts, layers: FIRST_LAYERS[level - 1] ?? layersFor(tiles, columns, rows),
    kinds: Math.min(findsAt(level), level === 1 ? 3 : Math.round(sets * Math.min(1, 0.62 + 0.2 * (1 - Math.exp(-level / 30)) + Math.max(0, -ease) * 0.7))),
    // A new obstacle comes alone at first, then they take turns, and the hard levels have them all.
    parcels: Math.round(tiles * (level % 3 !== 0 || hard || level < ROPES_FROM ? share(PARCELS_FROM, 0.4, 50) : 0)),
    ropes: turn(ROPES_FROM, level % 3 !== 1 || hard) ? Math.round(share(ROPES_FROM, 9, 40)) : 0,
    gull: turn(GULL_FROM, level % 4 === 2 || storm) ? Math.round(share(GULL_FROM, 14, 60)) : 0,
    ice: turn(ICE_FROM, level % 4 === 0 || hard) ? Math.round(share(ICE_FROM, 9, 50)) : 0,
    locks: turn(LOCKS_FROM, level % 3 === 2 || storm) ? Math.round(share(LOCKS_FROM, 7, 50)) : 0,
    tide: turn(TIDE_FROM, level % 5 === 3 || hard),
    shape: level < 6 ? 'hill' : SHAPES[level % SHAPES.length]!,
  }
}
function layersFor(tiles: number, columns: number, rows: number): number[] {
  const room = (z: number): number => (columns - (z % 2)) * (rows - (z % 2))
  const layers: number[] = []
  let left = tiles
  while (left > 0) {
    const z = layers.length
    // Each layer takes most of its room at the bottom and less higher up.
    const count = Math.min(left, Math.max(3, Math.round(room(z) * Math.max(0.2, 0.74 - z * 0.05))))
    layers.push(count)
    left -= count
  }
  return layers
}

/** Mirrored layers. Each second layer lies half a tile off, so it covers up to four below, except in wells, where tiles lie straight on each other. */
function layOut(plan: Plan, random: Random): Spot[] {
  const spots: Spot[] = []
  plan.layers.forEach((count, z) => {
    const shift = z % 2
    const columns = plan.columns - shift, rows = plan.rows - shift
    const middle = (columns - 1) / 2, centre = (rows - 1) / 2
    const far = (row: number, column: number): number => {
      const x = Math.abs(column - middle), y = Math.abs(row - centre)
      switch (plan.shape) {
        case 'hill': return Math.hypot(x * 0.8, y)
        case 'ring': return -Math.hypot(x * 0.8, y)
        case 'twins': return Math.hypot((x - middle * 0.7) * 1.4, y * 0.7)
        case 'bands': return (row % 2) * 3 + x * 0.3
        case 'cross': return Math.min(x, y) * 2
        case 'wells': return (row + column) % 2 === z % 2 ? 0 : 2
      }
    }
    const pairs: { row: number; column: number; far: number }[] = []
    for (let row = 0; row < rows; row++) for (let column = 0; column <= middle; column++) pairs.push({ row, column, far: far(row, column) + random() * 1.5 })
    pairs.sort((a, b) => a.far - b.far)
    let left = count
    const used = new Set<string>()
    const add = (row: number, column: number): void => {
      if (left <= 0 || used.has(`${row},${column}`)) return
      used.add(`${row},${column}`)
      spots.push({ x: column * 2 + shift, y: row * 2 + shift, z })
      left--
    }
    for (const p of pairs) if (left >= 2 || p.column === columns - 1 - p.column) { add(p.row, p.column); add(p.row, columns - 1 - p.column) }
    // An odd one out has no twin.
    for (const p of pairs) { add(p.row, p.column); add(p.row, columns - 1 - p.column) }
  })
  return spots
}

function chooseKinds(plan: Plan, random: Random): string[] {
  const fresh = newFind(plan.level)
  const kinds: string[] = fresh ? [fresh] : []
  for (const id of shuffled(FINDS.slice(0, findsAt(plan.level)), random)) {
    if (kinds.length >= plan.kinds) break
    if (!kinds.includes(id) && !kinds.some((k) => alike(k, id))) kinds.push(id)
  }
  return kinds
}

/** With this many finds on top, one of them may be held. */
const ROOMY = 5
/** Deals along one possible order of taking the pile apart. `spread` is how far apart three alike may lie in that order. */
function deal(plan: Plan, spread: number, random: Random): Tile[] {
  const spots = layOut(plan, random)
  const kinds = chooseKinds(plan, random)
  const sets = shuffled(Array.from({ length: spots.length / SET - plan.gifts }, (_, i) => kinds[i % kinds.length]!)
    .concat(Array.from({ length: plan.gifts }, () => GIFT)), random)
  const cards = sets.flatMap((k) => [k, k, k]).map((kind, i) => ({ kind, at: i + random() * spread })).sort((a, b) => a.at - b.at)
  const pile = new Set(spots)
  const order: Spot[] = []
  while (pile.size > 0) {
    const all = [...pile]
    const free = all.filter((s) => !all.some((t) => over(t, s)))
    const next = pickOne(free, random)
    pile.delete(next)
    order.push(next)
  }
  const tiles: Tile[] = order.map((s, id) => ({ ...s, id, kind: cards[id]!.kind }))
  const [covered, open] = [true, false].map((hidden) => shuffled(tiles.filter((t) => tiles.some((o) => over(o, t)) === hidden), random)) as [Tile[], Tile[]]
  for (const [wrap, count] of [['parcel', plan.parcels], ['rope', plan.ropes], ['ice', plan.ice], ['lock', plan.locks]] as const) {
    // One of each lies on top, where the player sees it from the start. A parcel there would only be open.
    const seen = wrap !== 'parcel' && count > 0 && open.length > ROOMY ? open.splice(0, 1) : []
    for (const t of [...seen, ...covered.splice(0, count - seen.length)]) t.wrap = wrap
  }
  if (plan.locks > 0) hideKey(tiles, random)
  return tiles
}
/** Ties the key to a tile that no lock covers. Without such a tile nothing is locked. */
function hideKey(tiles: readonly Tile[], random: Random): void {
  const shut = new Set(tiles.filter((t) => t.wrap === 'lock'))
  // What lies under a lock cannot be reached before the key.
  for (const t of [...tiles].sort((a, b) => b.z - a.z)) if (tiles.some((o) => shut.has(o) && over(o, t))) shut.add(t)
  const open = tiles.filter((t) => !t.wrap && !shut.has(t))
  const deep = open.filter((t) => tiles.some((o) => over(o, t)))
  const spot = shuffled(deep.length > 0 ? deep : open, random)[0]
  if (spot) spot.wrap = 'key'
  else for (const t of tiles) if (t.wrap === 'lock') t.wrap = undefined
}

/** The search: a few piles, each made easier or harder step by step, then new piles around the points where those turned from easy to hard, then the best ones tried again with more care. */
const PILES = 3
const MORE_PILES = 21
const STEPS = 6
const QUICK = 14
const LIKELY = 9
const CLOSER = 40
const FINALISTS = 4
const CAREFUL = 100
/** Minimum for a finalist. If none qualify, use the best quick estimate. */
const FAIR = 0.06
/** A hard level can take a long time to solve, but should rarely end in the first ten picks. */
const EARLY_LIMIT = 0.2
const LOOSEST = 220
/** Close enough to stop, and how many rounds to try for it. */
const NEAR = 0.05
const ENOUGH = 2
export type Order = { level: number; ease: number; deals: number }
type Candidate = { tiles: Tile[]; rate: number }
type Trial = ({ pile: number; spread: number } | { tiles: Tile[] }) & { first: number; games: number }
export type Work = { order: Order; trial: Trial }
export type Score = { tiles: Tile[]; wins: number; early: number }

/** Count whole wins so splitting a run cannot change rounding. */
function results(deal: Deal, games: number, first: number) {
  let wins = 0, early = 0
  const study = studyDeal(deal)
  for (let g = first; g < first + games; g++) {
    const loss = lossMove(deal, seeded(g), study)
    if (!loss) wins++
    else if (loss <= 10) early++
  }
  return { wins, early }
}
export function winRate(deal: Deal, games: number, first: number): number {
  return results(deal, games, first).wins / games
}
export function score({ order: { level, ease, deals }, trial }: Work): Score {
  const plan = planFor(level, ease)
  const tiles = 'tiles' in trial ? trial.tiles : deal(plan, trial.spread, seeded(level * 1009 + deals * 131 + trial.pile * 17))
  return { tiles, ...results({ tiles, gull: plan.gull, tide: plan.tide ? 1 : 0 }, trial.games, trial.first) }
}

function* quickSearch(wanted: number): Generator<Trial[], Candidate[], Score[]> {
  const quick = (pile: number, spread: number): Trial => ({ pile, spread, first: 1, games: QUICK })
  const turns = Array.from({ length: PILES }, () => ({ tight: 1, loose: LOOSEST, tried: [] as Candidate[] }))
  const middle = ({ tight, loose }: typeof turns[number]): number => Math.sqrt(tight * loose)
  for (let step = 0; step < STEPS; step++) {
    const results = yield turns.map((turn, pile) => quick(pile, middle(turn)))
    results.forEach(({ tiles, wins }, i) => {
      const turn = turns[i]!, rate = wins / QUICK
      turn.tried.push({ tiles, rate })
      if (rate > wanted) turn.tight = middle(turn)
      else turn.loose = middle(turn)
    })
  }
  // The original search visits all steps of one pile before the next pile.
  const found = turns.flatMap((turn) => turn.tried)
  const extra = yield Array.from({ length: MORE_PILES }, (_, i) => quick(PILES + i, middle(turns[i % PILES]!)))
  for (const { tiles, wins } of extra) found.push({ tiles, rate: wins / QUICK })
  return found
}

/** Each yield is a group of independent trials. Results come back in request order, including ties. */
export function* search(order: Order): Generator<Trial[], Level, Score[]> {
  const { level, ease, deals } = order
  const plan = planFor(level, ease)
  const fixed = { level, gull: plan.gull, tide: plan.tide ? 1 : 0 }
  const wanted = target(level, ease)
  if (level <= 3) return { ...fixed, tiles: deal(plan, 6, seeded(level * 1009 + deals * 131)), rate: 1 }
  const nearestFirst = (a: Candidate, b: Candidate): number => Math.abs(a.rate - wanted) - Math.abs(b.rate - wanted)
  const found = yield* quickSearch(wanted)
  found.sort(nearestFirst)
  const good: Candidate[] = []
  const fallback: Candidate[] = []
  // Stop at the same finalist as the serial search, never at the first worker to finish.
  hunt: for (let from = 0; from < found.length && (good.every((c) => Math.abs(c.rate - wanted) > 0.2) || from < ENOUGH * LIKELY); from += LIKELY) {
    const closer = yield found.slice(from, from + LIKELY).map(({ tiles }) => ({ tiles, games: CLOSER, first: 1000 }))
    const candidates = closer.filter(({ early }) => early <= CLOSER * EARLY_LIMIT).map(({ tiles, wins }) => ({ tiles, rate: wins / CLOSER }))
    candidates.sort((a, b) => Number(a.rate === 0) - Number(b.rate === 0) || nearestFirst(a, b))
    for (const { tiles } of candidates.slice(0, FINALISTS)) {
      const trials = yield Array.from({ length: PILES }, (_, i) => {
        const start = Math.floor(i * CAREFUL / PILES)
        return { tiles, first: 2000 + start, games: Math.floor((i + 1) * CAREFUL / PILES) - start }
      })
      const rate = trials.reduce((sum, t) => sum + t.wins, 0) / CAREFUL
      if (rate < FAIR) continue
      if (trials.reduce((sum, t) => sum + t.early, 0) > CAREFUL * EARLY_LIMIT) {
        fallback.push({ tiles, rate })
        continue
      }
      good.push({ tiles, rate })
      // Subtracting 0.12 from 0.17 rounds just above the inclusive five-point limit.
      if (Math.abs(rate - wanted) <= NEAR + Number.EPSILON) break hunt
    }
  }
  good.sort(nearestFirst)
  const best = good[0] ?? fallback.sort(nearestFirst)[0] ?? found.reduce((a, b) => (b.rate > a.rate ? b : a), found[0]!)
  return { ...fixed, ...best }
}

/** Runs the same search synchronously for scripts and tests. */
export function makeLevel(level: number, ease = 0): Level {
  const order = { level, ease, deals: 0 }
  const steps = search(order)
  let step = steps.next()
  while (!step.done) step = steps.next(step.value.map((trial) => score({ order, trial })))
  return step.value
}

/** The same pile with other pictures: the wanted find changes places with one that has the most sets. Nothing else changes, so it is exactly as hard as before. */
export function withWanted(level: Level, wanted: string): Level {
  const count = countKinds(level.tiles.filter((t) => t.kind !== GIFT))
  const fresh = newFind(level.level)
  // The find that is new in this level stays.
  const most = [...count].filter(([kind]) => kind !== fresh || kind === wanted).sort((a, b) => b[1] - a[1] || Number(b[0] === wanted) - Number(a[0] === wanted))[0]?.[0]
  if (!most || most === wanted) return level
  const swap = new Map([[most, wanted], [wanted, most]])
  if (!count.has(wanted)) {
    // What looks like the wanted one makes room for the one it replaced, or for something else.
    const left = [...count.keys()].filter((k) => k !== most && !alike(k, wanted))
    const spare = [most, ...FINDS.slice(0, findsAt(level.level))].filter((k) => k !== wanted && !count.has(k) || k === most)
    for (const twin of [...count.keys()].filter((k) => k !== most && alike(k, wanted))) {
      if (twin === fresh) return level
      const other = spare.find((k) => !alike(k, wanted) && !left.some((l) => l === k || alike(l, k)))
      if (!other) return level
      swap.set(twin, other)
      left.push(other)
    }
  }
  return { ...level, tiles: level.tiles.map((t) => ({ ...t, kind: swap.get(t.kind) ?? t.kind })) }
}
