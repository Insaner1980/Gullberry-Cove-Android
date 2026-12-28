import { expect, it } from 'vitest'
import { Maker } from '../../src/puzzle/maker.ts'
import { clean, freshProgress } from '../../src/save/progress.ts'
import { awards, claimAward, DAILY_PRIZE, finishDaily, recordWin } from '../../src/save/records.ts'

it('uses the date alone for the challenge and leaves the island deal and cache alone', async () => {
  let cache = ''
  const maker = new Maker({ get: () => cache, set: (_, value) => { cache = value } }, 9)
  const island = await maker.get(9, -0.25, 0)
  const original = cache
  const shared = await maker.daily('2026-12-26')
  const other = new Maker({ get: () => null, set: () => undefined }, 56)
  expect(await other.daily('2026-12-26')).toEqual(shared)
  expect((await maker.daily('2026-12-27')).tiles).not.toEqual(shared.tiles)
  expect(shared.tiles.some((tile) => tile.kind === 'gift')).toBe(false)
  expect(cache).toEqual(original)
  expect(await maker.repeat(9)).toEqual(island)
})

it('keeps the best ten levels and tracks clean wins separately from overall wins', () => {
  const p = freshProgress()
  for (let i = 1; i <= 12; i++) recordWin(p.records, i, 5 * i, i === 11)
  p.level = 13
  const again = clean(p)
  expect(again.records).toMatchObject({ streak: 12, bestStreak: 12, unassisted: 11, bestClean: 10, cleanStreak: 1 })
  expect(again.records.levels.map((l) => l.level)).toEqual([12, 11, 10, 9, 8, 7, 6, 5, 4, 3])
  expect(claimAward(again, 'clean')).toBe(true)
  expect(claimAward(clean(again), 'clean')).toBe(false)
  expect(again.coins).toBe(150)
})

it('remembers one score and one reward per date, including days below the top ten', () => {
  const p = freshProgress()
  for (let day = 10; day <= 20; day++) {
    p.daily = { day: '2026-12-' + day, best: 0, game: null }
    expect(finishDaily(p, 1100 - day * 10)).toBe(DAILY_PRIZE)
  }
  expect(p.records.challenges).toHaveLength(10)
  expect(p.records.challenges.some((c) => c.day === p.daily.day)).toBe(false)
  const next = clean(p)
  expect(finishDaily(next, 1200)).toBe(0)
  expect(finishDaily(next, 800)).toBe(0)
  expect(next.daily.best).toBe(1200)
  expect(next.records.challenges[0]).toEqual({ day: next.daily.day, points: 1200 })
  expect(next.records.challenges).toHaveLength(10)
  expect(next.records.dailyWins).toBe(11)
})

it('honours older islands without inventing old streaks or paying twice', () => {
  const p = clean({ version: 7, level: 101, voyages: ['rose', 'falls', 'star'], coins: 5 })
  expect(awards(p).filter((a) => a.ready).map((a) => a.id)).toEqual(['ten', 'hundred', 'wild'])
  expect(claimAward(p, 'week')).toBe(false)
  expect(claimAward(p, 'wild')).toBe(true)
  expect(claimAward(clean(p), 'wild')).toBe(false)
  expect(clean(p).treats).toEqual(['star'])
  expect(p.records.bestStreak).toBe(0)
  expect(p.coins).toBe(5)
})
