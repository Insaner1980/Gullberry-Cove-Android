import type { Point } from '../content/island.ts'
import { CHAPTER, PLACES } from '../puzzle/levels.ts'
import { seeded } from '../puzzle/rules.ts'
import type { Treat } from '../content/seasons.ts'
import type { Progress } from './progress.ts'

/** The first level whose place the player chooses. Before that the game shows how it is played. */
export const CHOICE_FROM = 3
const CHOICES = 2

/** Places that still have the old look, in the order of the painting. */
export const placesLeft = (done: readonly number[]): number[] => PLACES.map((_, i) => i).filter((i) => !done.includes(i))
/** What a win offers for the next level. The same level always offers the same places. */
export function placeChoices({ level, done, pinewoodStart }: Pick<Progress, 'level' | 'done' | 'pinewoodStart'>): number[] {
  if (level === pinewoodStart) return [0, 1]
  const left = placesLeft(done)
  if (level < CHOICE_FROM) return left.slice(0, 1)
  const random = seeded(level * 53 + 7)
  while (left.length > CHOICES) left.splice(Math.floor(random() * left.length), 1)
  return left
}
/** After a win: this place has the new look, and one of the others comes next. Call it when `level` has risen. */
export function finishPlace(progress: Progress): void {
  progress.done = progress.done.length + 1 >= CHAPTER ? [] : [...progress.done, progress.place]
  progress.place = placeChoices(progress)[0]!
}
/** A level that has begun belongs to its place. */
export const mayChoose = ({ level, game }: Pick<Progress, 'level' | 'game'>): boolean =>
  level >= CHOICE_FROM && (game === null || (game.landed === 0 && game.pile.shelf.length === 0))

export const spotOf = (treat: Treat, spots: Progress['spots']): Point => spots[treat.id] ?? treat.at
