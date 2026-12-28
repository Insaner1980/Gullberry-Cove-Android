import { WILDLIFE } from '../content/island.ts'
import { animalsAt, ISLES, MINIATURES } from '../content/seasons.ts'
import type { Progress } from './progress.ts'

export type Records = {
  streak: number; bestStreak: number; cleanStreak: number; bestClean: number; unassisted: number
  chain: number; chests: number; dailyWins: number
  levels: { level: number; coins: number }[]
  challenges: { day: string; points: number }[]
  claimed: string[]
}
export const freshRecords = (): Records => ({
  streak: 0, bestStreak: 0, cleanStreak: 0, bestClean: 0, unassisted: 0,
  chain: 0, chests: 0, dailyWins: 0, levels: [], challenges: [], claimed: [],
})

export const TOP_SCORES = 10

export function recordWin(r: Records, level: number, coins: number, helped: boolean): void {
  r.streak++
  r.bestStreak = Math.max(r.streak, r.bestStreak)
  r.cleanStreak = helped ? 0 : r.cleanStreak + 1
  r.bestClean = Math.max(r.cleanStreak, r.bestClean)
  if (!helped) r.unassisted++
  r.levels = [...r.levels, { level, coins }].sort((a, b) => b.coins - a.coins).slice(0, TOP_SCORES)
}

/** Moving the clock back must not reopen an earlier prize. */
export function challengeDay({ daily }: Progress): string {
  const today = new Date().toISOString().slice(0, 10)
  return daily.day > today ? daily.day : today
}
export const DAILY_PRIZE = 50
/** Count a date at most once. A replay can still improve its place in the top ten. */
export function finishDaily({ daily, records }: Progress, points: number): number {
  daily.game = null
  const first = daily.best === 0
  if (first) records.dailyWins++
  if (points > daily.best) {
    daily.best = points
    records.challenges = [...records.challenges.filter((c) => c.day !== daily.day), { day: daily.day, points }]
      .sort((a, b) => b.points - a.points).slice(0, TOP_SCORES)
  }
  return first ? DAILY_PRIZE : 0
}

export const animalCount = (p: Progress): number => animalsAt(p.level).length + p.voyages.length
export const animalTotal = WILDLIFE.length + ISLES.length

/** Level and animal milestones also recognise a returning player's existing island. */
export function awards(p: Progress) {
  const r = p.records
  const goals = [
    { id: 'ten', name: 'Home waters', goal: 'Win 10 levels', count: p.level - 1, total: 10, prize: 'rose' },
    { id: 'combo', name: 'Quick hands', goal: 'Chain 5 sets', count: r.chain, total: 5, prize: 30 },
    { id: 'week', name: 'Seven sunrises', goal: 'Win 7 daily challenges', count: r.dailyWins, total: 7, prize: 'falls' },
    { id: 'clean', name: 'Plain sailing', goal: 'Win 10 in a row without help', count: r.bestClean, total: 10, prize: 150 },
    { id: 'hundred', name: 'Cove keeper', goal: 'Win 100 levels', count: p.level - 1, total: 100, prize: 300 },
    { id: 'wild', name: 'A full house', goal: 'Welcome every animal', count: animalCount(p), total: animalTotal, prize: 'star' },
  ]
  return goals.map((a) => {
    const claimed = r.claimed.includes(a.id)
    return { ...a, claimed, ready: a.count >= a.total && !claimed }
  })
}
export function claimAward(p: Progress, id: string): boolean {
  const award = awards(p).find((a) => a.id === id && a.ready)
  if (!award) return false
  if (typeof award.prize === 'number') p.coins += award.prize
  else if (MINIATURES.some((t) => t.id === award.prize) && !p.treats.includes(award.prize)) p.treats.push(award.prize)
  p.records.claimed.push(id)
  return true
}
