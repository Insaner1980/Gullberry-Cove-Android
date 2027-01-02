import type { Page } from '@playwright/test'
import { choose } from '../../src/puzzle/bot.ts'
import { Pile, seeded, type Snapshot } from '../../src/puzzle/rules.ts'
import { almostLost, almostWon, at, enter, expect, freeTiles, loaded, open, press, ready, saved, tapTile, test } from './driver.ts'

async function daily(page: Page, action: string): Promise<void> {
  await press(page, /^Logbook/)
  await press(page, /^Daily$/)
  await press(page, action)
  await ready(page)
  await expect(page.locator('.daily-score')).toBeVisible()
}

/** Play a real deal to completion with the same clicks as a keyboard user. */
function solution(snapshot: Snapshot) {
  for (let seed = 1; seed <= 30; seed++) {
    const pile = Pile.restore(snapshot), random = seeded(seed)
    const taps: number[] = []
    let points = 0
    while (!pile.full && !pile.won) {
      const tile = choose(pile, random)
      taps.push(tile.id)
      const move = pile.pick(tile)
      if (move.ok && move.matched.length) points += (7 - pile.shelf.length) * 10
    }
    if (pile.won) return { taps, points }
  }
  throw new Error('No winning path found')
}

test('the daily challenge resumes independently, pays once and keeps the original game intact', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-12-26T14:00:00Z'))
  const { progress } = almostWon(17, { ease: -0.2, pearls: 2, losses: 1 })
  progress.settings.reduceMotion = 'on'
  await open(page, './', progress)
  await daily(page, 'Play daily challenge')
  await expect(page.locator('.helper')).toHaveCount(0)
  await expect(page.locator('.level > .wish-chip')).toBeHidden()
  await freeTiles(page).first().click()
  const original = await saved(page)
  const snapshot = original.daily.game!.pile
  const { taps, points } = solution(snapshot)
  await page.reload()
  await loaded(page)
  await daily(page, 'Continue challenge')
  expect((await saved(page)).daily.game).toEqual(original.daily.game)
  const finish = async (): Promise<void> => {
    await page.evaluate((ids) => { for (const id of ids) document.querySelector<HTMLButtonElement>(`.tile[data-id="${id}"]`)!.click() }, taps)
    await expect(page.locator('.end-card')).toContainText(points + ' points')
  }
  await finish()
  await expect(page.locator('.end-card')).toContainText('+50')
  await press(page, 'Play again')
  await ready(page)
  await tapTile(page, snapshot.shelf[0]!)
  expect((await saved(page)).daily.game!.pile).toEqual(snapshot)
  await finish()
  await press(page, 'To my island')
  const result = await saved(page)
  expect(result).toMatchObject({
    level: 17, ease: -0.2, losses: 1, coins: original.coins + 50, pearls: 2, game: original.game,
    helpers: original.helpers, finds: original.finds, wish: original.wish, daily: { best: points, game: null },
    records: { dailyWins: 1, levels: [], challenges: [{ day: '2026-12-26', points }] },
  })
  await enter(page)
  expect((await saved(page)).game).toEqual(original.game)
})

test('turning the clock back keeps the same challenge, score and prize status', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-12-26T14:00:00Z'))
  const progress = at(12, { daily: { day: '2026-12-27', game: null, best: 870 } })
  await open(page, './', progress)
  await press(page, /^Logbook/)
  await press(page, /^Daily$/)
  await expect(page.getByText('27 Dec 2026')).toBeVisible()
  await expect(page.getByText('Best today: 870 points')).toBeVisible()
  await press(page, 'Beat my score')
  await ready(page)
  await expect(page.locator('.level-title')).toContainText('27 Dec')
  expect((await saved(page)).daily).toMatchObject({ day: '2026-12-27', best: 870 })
})

test('a full daily shelf offers a free retry without resetting the island streak', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-12-26T14:00:00Z'))
  const { progress, last } = almostLost(9)
  const p = at(12, { daily: { day: '2026-12-26', game: progress.game, best: 0 } })
  p.settings.reduceMotion = 'on'
  p.records.streak = p.records.bestStreak = 4
  await open(page, './', p)
  await daily(page, 'Continue challenge')
  await tapTile(page, last)
  await expect(page.locator('.end-card')).toContainText('The shelf is full')
  await expect(page.locator('.end-card button')).toHaveCount(2)
  await expect(page.locator('.notice')).toBeEmpty()
  await press(page, 'Try again')
  await ready(page)
  await expect(page.locator('.daily-score')).toHaveText('0 pts')
  expect(await saved(page)).toMatchObject({ records: p.records, level: 12, ease: 0, losses: 0, coins: p.coins })
  await freeTiles(page).first().click()
  await press(page, 'To the island')
  await page.clock.setFixedTime(new Date('2026-12-27T00:01:00Z'))
  await daily(page, 'Play daily challenge')
  await expect(page.locator('.shelved')).toHaveCount(0)
  expect((await saved(page)).daily.day).toBe('2026-12-27')
})

test('enlarged logbook text leaves room for the daily title and coin rewards', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 })
  await open(page, './', at(71))
  await press(page, /^Logbook/)
  await page.addStyleTag({ content: 'html { font-size: 200% !important }' })
  await page.evaluate(() => document.fonts.ready)
  for (const [width, height] of [[320, 568], [568, 320]] as const) {
    await page.setViewportSize({ width, height })
    await press(page, /^Daily$/)
    const lines = await page.locator('.daily-art h3').evaluate(e => e.getBoundingClientRect().height / parseFloat(getComputedStyle(e).lineHeight))
    expect(Math.round(lines)).toBeLessThanOrEqual(2)
    await press(page, /^Awards/)
    const coins = page.locator('.award-info .coins')
    await expect(coins.first()).toBeVisible()
    expect(await coins.evaluateAll(items => items.every(item => {
      const prize = item.getBoundingClientRect()
      const bar = item.parentElement!.querySelector('progress')!.getBoundingClientRect()
      return prize.top >= bar.bottom || prize.left >= bar.right
    }))).toBe(true)
  }
})

test('a level win unlocks a movable award once and shows the record after reopening', async ({ page }) => {
  const { progress, last } = almostWon(10)
  progress.settings.reduceMotion = 'on'
  await open(page, './', progress)
  await enter(page)
  await tapTile(page, last)
  await page.locator('.end-card').waitFor()
  await press(page, 'To the island')
  await press(page, /^Logbook/)
  await expect(page.getByRole('button', { name: /^Awards/ })).toHaveAttribute('aria-pressed', 'true')
  await expect(page.locator('.book-award.featured .goal')).toBeVisible()
  await expect(page.locator('.book-award.featured .prize-name')).toHaveText('Miniature rose cottage')
  await press(page, 'Collect Miniature rose cottage')
  await expect(page.locator('.book-award').first()).toContainText('Placed on your island')
  await page.reload()
  await loaded(page)
  await press(page, /^Logbook/)
  await press(page, /^Awards/)
  await expect(page.getByRole('button', { name: 'Collect Miniature rose cottage' })).toHaveCount(0)
  await press(page, /^Records$/)
  await expect(page.locator('.scores')).toContainText('Level 10')
  const p = await saved(page)
  expect(p.treats.filter((t) => t === 'rose')).toHaveLength(1)
  expect(p.records).toMatchObject({ streak: 1, unassisted: 1, bestClean: 1, levels: [{ level: 10, coins: 49 }] })
})
