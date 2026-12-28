import type { SpeciesDef } from '../content/island.ts'
import { PRESENT_EVERY, SHOP, type Treat } from '../content/seasons.ts'
import { pickOne, seeded } from '../puzzle/rules.ts'
import { HELPER_NAMES, WEEK, type Helper, type Progress } from './progress.ts'

export type Goody =
  | { kind: 'coins'; amount: number }
  | { kind: 'helper'; name: Helper; count: number }
  | { kind: 'treat'; treat: Treat }
  | { kind: 'animal'; animal: SpeciesDef }

const RARE = 0.25
const HELPERS_TILL = 0.6
const MORE_HELPERS = 2
/** Out of so many of the cheapest things, one may come for nothing. */
const TREAT_CHOICE = 12

/** One of each helper and a surprise: coins, more helpers, or now and then a thing for the island. The first thing comes with the second present. */
export function levelPresent(level: number, treats: readonly string[]): Goody[] {
  const random = seeded(level * 37 + 11)
  const roll = random()
  const left = SHOP.filter((t) => !treats.includes(t.id)).slice(0, TREAT_CHOICE)
  const rare = left.length > 0 && (roll < RARE || level === 2 * PRESENT_EVERY)
  const favourite = !rare && roll >= RARE && roll < HELPERS_TILL ? pickOne(HELPER_NAMES, random) : null
  const helpers = HELPER_NAMES.map((name): Goody => ({ kind: 'helper', name, count: name === favourite ? 1 + MORE_HELPERS : 1 }))
  if (rare) return [...helpers, { kind: 'treat', treat: pickOne(left, random) }]
  if (favourite) return helpers
  return [...helpers, { kind: 'coins', amount: 30 + 20 * Math.floor(random() * 4) }]
}
/** The present of a day. A missed day costs nothing: the week goes on where it was. */
export function dayPresent(days: number): Goody[] {
  const day = days % WEEK, last = day === WEEK - 1
  let helpers: readonly Helper[] = []
  if (last) helpers = HELPER_NAMES
  else if (day % 2 === 1) helpers = [HELPER_NAMES[(day >> 1) % HELPER_NAMES.length]!]
  return [{ kind: 'coins', amount: 40 + day * 20 + (last ? 140 : 0) }, ...helpers.map((name): Goody => ({ kind: 'helper', name, count: 1 }))]
}

export const coinsIn = (goodies: readonly Goody[]): number => goodies.reduce((sum, g) => sum + (g.kind === 'coins' ? g.amount : 0), 0)
/** Puts everything where it belongs. Animals come by themselves with the levels. */
export function unpack(progress: Progress, goodies: readonly Goody[]): void {
  progress.coins += coinsIn(goodies)
  for (const g of goodies) {
    if (g.kind === 'helper') progress.helpers[g.name] += g.count
    else if (g.kind === 'treat') progress.treats.push(g.treat.id)
  }
}
