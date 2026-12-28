import { FAVOURS, PEOPLE, type PersonDef, type StoryDef } from '../content/people.ts'
import { FINDS, findsAt } from '../puzzle/levels.ts'
import { pickOne, seeded } from '../puzzle/rules.ts'
import type { Progress } from './progress.ts'

/** What an islander asks for now. A story is one of their own, anything else a small favour. */
export type Wish = { who: string; find: string; sets: number; made: number; story: boolean }
/** The level before which the first islander asks for something. */
export const WISHES_FROM = 4

export const personOf = (id: string): PersonDef => PEOPLE.find((p) => p.id === id)!
export const isGranted = (wish: Wish | null): boolean => wish !== null && wish.made >= wish.sets
export const wishReward = (wish: Wish): number => 20 + wish.sets * 10

type Told = Pick<Progress, 'level' | 'told' | 'granted'>
/** Stories come in rounds, one for each islander. One that asks for an unknown find waits. After the stories there is always one more favour. */
export function nextWish({ level, told, granted }: Told): Wish {
  const known = FINDS.slice(0, findsAt(level))
  for (let round = 0; round < 3; round++) {
    for (const { id, stories } of PEOPLE) {
      const story = stories[round]!
      if ((told[id] ?? 0) === round && known.includes(story.find)) return { who: id, find: story.find, sets: story.sets, made: 0, story: true }
    }
  }
  const random = seeded(granted * 71 + 5)
  return { who: pickOne(PEOPLE, random).id, find: pickOne(known, random), sets: 4 + 2 * Math.floor(random() * 2), made: 0, story: false }
}
export function wordsOf(wish: Wish, { told, granted }: Told): { ask: string; thanks: string } {
  return wish.story ? personOf(wish.who).stories[told[wish.who] ?? 0]! : FAVOURS[granted % FAVOURS.length]!
}
/** The stories of an islander that have been told so far. */
export const toldBy = ({ id, stories }: PersonDef, told: Progress['told']): readonly StoryDef[] => stories.slice(0, told[id] ?? 0)

export type Thanks = { who: PersonDef; words: string; coins: number; movesIn: boolean }
/** Hands over what was asked for, and lets the next one ask. Changes the progress. */
export function settleWish(progress: Progress): Thanks | null {
  const { wish } = progress
  let thanks: Thanks | null = null
  if (wish && isGranted(wish)) {
    const who = personOf(wish.who)
    thanks = { who, words: wordsOf(wish, progress).thanks, coins: wishReward(wish), movesIn: wish.story && !progress.told[who.id] }
    if (wish.story) progress.told[who.id] = (progress.told[who.id] ?? 0) + 1
    progress.granted++
    progress.coins += thanks.coins
    progress.wish = null
  }
  if (!progress.wish && progress.level >= WISHES_FROM) progress.wish = nextWish(progress)
  return thanks
}
