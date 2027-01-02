import type { Page } from '@playwright/test'
import { settleTiles } from '../../scripts/player.ts'
import { ISLES } from '../../src/content/seasons.ts'
import { AS_NEW } from '../../src/save/progress.ts'
import { almostLost, ALMOST_NEW, almostWon, at, enter, expect, freeTiles, islandPoint, loaded, open, openLevel, playLevel, fiveSets, press, stocked, ready, saved, tapIsland, tapTile, test, toNext } from './driver.ts'

test('the last free slot is marked before the visiting gull', async ({ page }) => {
  const { progress } = almostLost(74)
  await openLevel(page, progress)
  const slots = page.locator('.tray-shelf .slot')
  await expect(slots.last().locator('.gull')).toBeVisible()
  await expect(slots.last().locator('.gull b')).toHaveText('Gull flies in 10 sets')
  await expect(slots.last().locator('.gull')).toHaveAccessibleName('The gull leaves after 10 more sets')
  // The mark is a layer of its own over the slot, so that it can fade in without painting the shelf again.
  const mark = (slot: number) => slots.nth(slot).evaluate(e => {
    const { content, opacity, outlineColor, outlineStyle, outlineWidth } = getComputedStyle(e, '::after')
    return content === 'none' || opacity === '0' ? null : { opacity, outlineColor, outlineStyle, outlineWidth, sign: getComputedStyle(e, '::before').content }
  })
  await expect.poll(() => mark(5)).toEqual({ opacity: '1', outlineColor: 'rgb(255, 119, 82)', outlineStyle: 'solid', outlineWidth: '3px', sign: '"!"' })
  for (const other of [0, 1, 2, 3, 4, 6]) {
    expect(await mark(other)).toBeNull()
    await expect(slots.nth(other)).toHaveCSS('outline-style', 'none')
  }
})

test('the tide counter clears the last lighthouse tile and the shelf after rotation', async ({ page }) => {
  const { progress } = almostWon(100)
  progress.settings.tips = false
  progress.settings.reduceMotion = 'on'
  await openLevel(page, progress)
  await page.evaluate(() => document.documentElement.style.setProperty('--safe-t', '24px'))
  for (const [width, height] of [[856, 384], [320, 713], [713, 320]] as const) {
    await page.setViewportSize({ width, height })
    const counter = page.locator('.tide-count')
    await expect(counter).toBeInViewport({ ratio: 1 })
    await expect.poll(() => counter.evaluate(e => {
      const box = e.getBoundingClientRect()
      return [...document.querySelectorAll('.tile:not(.shelved), .tray-shelf')].every(item => {
        const r = item.getBoundingClientRect()
        return box.right <= r.left || box.left >= r.right || box.bottom <= r.top || box.top >= r.bottom
      })
    })).toBe(true)
  }
})

test('a new player starts at once, and the hand shows the first tap', async ({ page }) => {
  await open(page)
  await expect(page.locator('.level-title')).toContainText('Level 1')
  await expect(page.locator('.notice')).toHaveText('Tap three matching tiles!')
  await expect(page.locator('.guide-glove')).toBeVisible()
  expect((await playLevel(page)).taps).toBe(9)
  await expect(page.locator('.end-card')).toContainText('Boathouse: alive again!')
  await press(page, 'To the island')
  await expect(page.locator('.play')).toHaveText('Play level 2Sauna beach')
})

test.describe('touch feedback', () => {
  test.use({ hasTouch: true })
  test('two quick matches leave one score and keep the next tile on the shelf', async ({ page }) => {
    const progress = at(12, { game: fiveSets(12) })
    progress.settings.reduceMotion = 'off'
    progress.settings.tips = false
    await page.addInitScript(() => {
      Object.defineProperty(navigator, 'vibrate', { value: () => {
        document.body.dataset['buzz'] = String(Number(document.body.dataset['buzz'] ?? 0) + 1)
        return true
      } })
    })
    await openLevel(page, progress)
    await page.locator('.tile').evaluateAll((buttons) => {
      for (const tile of buttons.slice(0, 7)) (tile as HTMLButtonElement).click()
    })
    await expect(page.locator('body')).toHaveAttribute('data-buzz', '2')
    await expect(page.locator('.tile.shelved')).toHaveCount(1)
    await expect(page.locator('.tile.shelved')).toHaveAccessibleName(/position 1$/)
    expect(await page.locator('.flights .pop').count()).toBeLessThanOrEqual(1)
    await expect(page.locator('.match-flash')).toHaveCount(0)
    expect((await saved(page)).game?.pile.shelf).toEqual([6])
  })
})

for (const level of [2, 3]) test(`level ${level} and its rewards survive a reload on the last tap`, async ({ page }) => {
  const { progress, last } = almostWon(level)
  const gift = level === 3
  if (gift) {
    expect(progress.game!.pile.tiles[last]!.kind).toBe('gift')
    progress.settings.reduceMotion = 'on'
  }
  await openLevel(page, progress)
  await tapTile(page, last)
  const result = await saved(page)
  expect(result).toMatchObject({ level: level + 1, game: null, done: [...progress.done, progress.place] })
  expect(Object.values(result.helpers).reduce((a, b) => a + b)).toBe(gift ? 6 : 5)
  await page.reload()
  await loaded(page)
  expect(await saved(page)).toEqual(result)
})

// The first levels, the change of season, each new obstacle and a level far on.
for (const [from, to] of [[2, 4], [10, 11], [16, 16], [26, 26], [45, 45], [123, 123]] as const) {
  test(`levels ${from} to ${to} can be played with real clicks`, async ({ page }) => {
    test.setTimeout(Math.max(180_000, test.info().timeout))
    // The player of the tests uses no helpers, so it gets the piles of someone who has lost a few times.
    await openLevel(page, at(from, { coins: 3000, ease: 0.35 }))
    for (let level = from; level <= to; level++) {
      await expect(page.locator('.level-title')).toContainText(`Level ${level}`)
      await playLevel(page)
      const next = await toNext(page)
      expect((await saved(page)).level).toBe(level + 1)
      if (level === to) break
      await next.click()
      await expect(page.locator('.end-card')).toHaveCount(0)
      await ready(page)
    }
  })
}

test('a reload in the same turn as a tap keeps the tile', async ({ page }) => {
  await openLevel(page, at(12))
  // Let background picture requests finish before deliberately cancelling the page.
  await stocked(page)
  await Promise.all([
    page.waitForEvent('domcontentloaded'),
    freeTiles(page).first().evaluate((tile: HTMLElement) => { tile.click(); location.reload() }),
  ])
  await enter(page)
  await expect(page.locator('.tile.shelved')).toHaveCount(1)
  await stocked(page)
})

test('a level goes on from the same tile after the page was closed', async ({ page }) => {
  await openLevel(page, at(12))
  for (let i = 0; i < 4; i++) {
    await freeTiles(page).nth(i % 2).click()
    await settleTiles(page)
  }
  const { game } = await saved(page)
  await open(page)
  await enter(page)
  expect((await saved(page)).game).toEqual(game)
  await expect(page.locator('.tile.shelved')).toHaveCount(game!.pile.shelf.length)
})

/** The worst choice on purpose: a kind that is not on the shelf yet, or as few as possible. */
async function tapWorst(page: Page): Promise<void> {
  const id = await page.evaluate(() => {
    const kinds = [...document.querySelectorAll<HTMLElement>('.tile.shelved')].map((n) => n.dataset['kind'])
    const free = [...document.querySelectorAll<HTMLElement>('.tile:not(.covered, .shelved, [data-wrap])')]
    const count = (n: HTMLElement): number => kinds.filter((k) => k === n.dataset['kind']).length
    return Number(free.sort((a, b) => count(a) - count(b))[0]!.dataset['id'])
  })
  await tapTile(page, id)
  await settleTiles(page)
}

test('matching with the last shelf space announces one coin', async ({ page }) => {
  const progress = at(5, { game: fiveSets(5) })
  progress.settings.reduceMotion = 'off'
  await openLevel(page, progress)
  for (const id of [0, 1, 3, 6, 9, 12, 2]) await tapTile(page, id)
  await expect(page.locator('[aria-live="polite"].unseen')).toHaveText('Just in time! 1 coin.')
  expect((await saved(page)).coins).toBe(progress.coins + 1)
})

test('a clipped rescue price must be revealed before spending coins', async ({ page }) => {
  const { progress, last } = almostLost(70, { coins: 200 })
  await openLevel(page, progress)
  await tapTile(page, last)
  const price = page.locator('.rescue-price')
  await expect(price).toHaveText('100 coins')
  const card = page.locator('.end-card')
  await card.evaluate((node) => {
    node.style.maxHeight = '80px'
    node.scrollTop = 0
  })
  await expect(price).not.toBeInViewport()
  await price.dispatchEvent('click')
  expect((await saved(page)).coins).toBe(200)
  await expect(price).toBeInViewport()
  await card.evaluate((node) => node.style.removeProperty('max-height'))
  await price.click()
  await expect(card).toHaveCount(0)
  expect((await saved(page)).coins).toBe(100)
})

test('a full shelf offers one free rescue, then costs coins or a new try', async ({ page }) => {
  const { progress, last } = almostLost(9, { coins: 0 })
  progress.records.streak = progress.records.bestStreak = 3
  progress.records.cleanStreak = progress.records.bestClean = 2
  await openLevel(page, progress)
  await expect(page.locator('.tray-shelf')).toHaveClass(/last/)
  await tapTile(page, last)
  await press(page, 'Put three back for free')
  await expect(page.locator('.end-card')).toHaveCount(0)
  expect((await saved(page)).game).toMatchObject({ rescues: 1 })
  await expect(page.locator('.tile.shelved')).toHaveCount(4)
  await settleTiles(page)
  for (let guard = 0; guard < 40 && await page.locator('.end-card').count() === 0; guard++) await tapWorst(page)
  await expect(page.locator('.end-card')).toBeVisible()
  await expect(page.getByRole('button', { name: /Put three back/ })).toHaveCount(0)
  await expect(page.locator('.rescue-shortage')).toContainText('more coins')
  await press(page, 'Try again')
  await ready(page)
  await expect(page.locator('.tile.shelved')).toHaveCount(0)
  expect((await saved(page)).losses).toBe(1)
  expect((await saved(page)).records).toMatchObject({ streak: 0, cleanStreak: 0, bestStreak: 3, bestClean: 2 })
})

test('the first new try is the same pile', async ({ page }) => {
  await openLevel(page, at(16, { coins: 0 }))
  const kinds = (): Promise<(string | undefined)[]> => page.locator('.tile').evaluateAll((all) => (all as HTMLElement[]).map((n) => n.dataset['kind']))
  const before = await kinds()
  for (let guard = 0; guard < 40 && await page.locator('.end-card').count() === 0; guard++) await tapWorst(page)
  await press(page, 'Try again')
  await ready(page)
  expect(await kinds()).toEqual(before)
})

for (const [level, wiggles] of [[13, true], [15, false]] as const) test(`level ${level} ${wiggles ? 'still' : 'no longer'} hints at a set after a long wait`, async ({ page }) => {
  await page.clock.install()
  await page.addInitScript(() => {
    const animate = Element.prototype.animate
    Object.assign(window, { hints: 0 })
    Element.prototype.animate = function (frames, options) {
      if (this.matches('.face') && typeof options === 'object' && options?.iterations === 2) (window as unknown as { hints: number }).hints++
      return animate.call(this, frames, options)
    }
  })
  await openLevel(page, at(level))
  await page.clock.fastForward(20_000)
  expect(await page.evaluate(() => (window as unknown as { hints: number }).hints) > 0).toBe(wiggles)
})

test('Shuffle preserves a free use and a clean win on the last tile', async ({ page }) => {
  const { progress, last } = almostWon(12)
  progress.helpers.shuffle = 1
  progress.records.cleanStreak = progress.records.bestClean = 2
  progress.settings.tips = false
  await openLevel(page, progress)
  const shuffle = page.locator('.helper.shuffle')
  await expect(shuffle).toBeDisabled()
  await expect(shuffle).toHaveCSS('filter', 'grayscale(1)')
  const before = await saved(page)
  // Even an event delivered past the disabled button must not spend a helper.
  await shuffle.dispatchEvent('click')
  expect(await saved(page)).toEqual(before)
  await tapTile(page, last)
  await expect.poll(async () => (await saved(page)).records.cleanStreak).toBe(3)
})

test('Shuffle stops charging coins when only identical tiles remain', async ({ page }) => {
  const game = fiveSets(12)
  game.pile.lying = [9, 10, 11, 12, 13, 14]
  game.landed = 3
  const progress = at(12, { game, coins: 100 })
  progress.helpers.shuffle = 0
  progress.settings.tips = false
  progress.settings.reduceMotion = 'on'
  await openLevel(page, progress)
  const shuffle = page.locator('.helper.shuffle')
  await expect(shuffle).toBeEnabled()
  for (const id of [9, 10, 11]) await tapTile(page, id)
  await expect(shuffle).toBeDisabled()
  const before = await saved(page)
  await shuffle.dispatchEvent('click')
  expect(await saved(page)).toEqual(before)
})

test('a double tap cannot turn the last free Shuffle into a paid one', async ({ page }) => {
  await openLevel(page, at(12, { game: fiveSets(12), coins: 100 }))
  const shuffle = page.locator('.helper.shuffle')
  await shuffle.dblclick({ delay: 50 })
  expect(await saved(page)).toMatchObject({ coins: 100, helpers: { shuffle: 0 } })
  await expect(shuffle).toHaveAccessibleName('Shuffle, costs 50 coins')
  await page.waitForTimeout(600)
  await shuffle.click()
  expect((await saved(page)).coins).toBe(50)
})

test('Shuffle still costs 50 coins on a mixed board and keeps the shelf', async ({ page }) => {
  const progress = at(12, { game: fiveSets(12), coins: 50 })
  progress.helpers.shuffle = 0
  await openLevel(page, progress)
  await tapTile(page, 0)
  await press(page, /^Shuffle/)
  expect(await saved(page)).toMatchObject({ coins: 0, game: { helped: true, pile: { shelf: [0] } } })
  await expect(page.locator('.helper.shuffle')).toBeDisabled()
})

test('helpers do what they say and are used up', async ({ page }) => {
  await openLevel(page, at(12, { coins: 0, helpers: { undo: 1, magnet: 1, shuffle: 1 } }))
  await freeTiles(page).first().click()
  await expect(page.locator('.tile.shelved')).toHaveCount(1)
  await press(page, /^Undo/)
  await expect(page.locator('.tile.shelved')).toHaveCount(0)
  await expect(page.getByRole('button', { name: /^Undo/ })).toBeDisabled()
  const lying = (await saved(page)).game!.pile.lying.length
  await press(page, /^Magnet/)
  await expect.poll(async () => (await saved(page)).game!.pile.lying.length).toBe(lying - 3)
  await press(page, /^Shuffle/)
  await expect(page.getByRole('button', { name: /^Shuffle/ })).toBeDisabled()
  expect((await saved(page)).helpers).toEqual({ undo: 0, magnet: 0, shuffle: 0 })
})

for (const reducedMotion of ['reduce', 'no-preference'] as const) test(`the present of the day comes once (motion: ${reducedMotion})`, async ({ page }) => {
  await page.emulateMedia({ reducedMotion })
  await open(page, './', at(8, { day: '', coins: 0 }))
  await press(page, 'Open the present')
  await press(page, 'To my island')
  expect((await saved(page)).coins).toBe(40)
  await expect(page.locator('.purse')).toHaveText('40')
  await open(page)
  await expect(page.locator('.home .play')).toBeVisible()
  await expect(page.locator('.end-card')).toHaveCount(0)
})

test('a present left open past midnight counts on the day it is claimed', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.clock.setFixedTime(new Date(2026, 11, 20, 23, 59))
  await open(page, './', at(4, { day: '', coins: 0 }))
  await page.clock.setFixedTime(new Date(2026, 11, 21, 0, 1))
  await press(page, 'Open the present')
  await press(page, 'To my island')
  expect(await saved(page)).toMatchObject({ day: '2026-12-21', days: 1, coins: 40 })
  await open(page)
  await expect(page.locator('.crate')).toHaveCount(0)
})

const helped = { coins: 3000, ease: 0.35, seen: ['parcel', 'rope', 'gull'] }
const bell = { who: 'otto', find: 'bell', sets: 2, made: 2, story: true }

test('going home during the thank-you flight keeps the coins from the unopened crate visible', async ({ page }) => {
  const { progress, last } = almostWon(5, { wish: bell })
  await openLevel(page, progress)
  await tapTile(page, last)
  await page.getByText('You’re welcome').click({ timeout: 15_000 })
  await press(page, 'To the island')
  await expect(page.locator('.flying-coin')).toHaveCount(0)
  await expect(page.locator('.purse')).toHaveText(String((await saved(page)).coins))
})

test('an islander comes home when their wish is granted, and the next one asks', async ({ page }) => {
  const { progress, last } = almostWon(9, { wish: bell })
  await openLevel(page, progress)
  await expect(page.getByRole('button', { name: 'Otto asks for Brass bell: all found' })).toBeVisible()
  await tapTile(page, last)
  await expect(page.locator('.level > .wish-chip')).toBeDisabled()
  const card = page.locator('.end-card')
  // The finale of the level and the way to the jetty come first.
  await expect(card).toContainText('Otto is back!', { timeout: 10_000 })
  expect(await saved(page)).toMatchObject({ level: 10, told: { otto: 1 }, granted: 1, wish: { who: 'saga', find: 'basket', made: 0 } })
  const next = await toNext(page)
  await expect(card).toContainText('Do you have a basket')
  await expect(page.locator('.purse')).toHaveText(String((await saved(page)).coins))
  await next.click()
  await ready(page)
  expect(await page.locator('.tile[data-kind="basket"]').count()).toBeGreaterThanOrEqual(3)
  await press(page, 'To the island')
  await press(page, 'Finds')
  await press(page, 'Islanders')
  await press(page, /^Otto/)
  await expect(page.getByRole('dialog', { name: 'Otto' })).toContainText('rowed straight home')
})

test('every set of the wanted find counts, and stays counted after a reload', async ({ page }) => {
  await openLevel(page, at(12, { ...helped, wish: { ...bell, made: 0 } }))
  await playLevel(page, { tapped: async () => ((await saved(page)).wish?.made ?? 0) > 0 })
  await expect(page.locator('.level > .wish-chip .chip-need')).toHaveText('1/2 sets')
  await page.reload()
  await expect(page.locator('.home-screen .wish-chip')).toHaveAccessibleName('Otto asks for Brass bell: 1 of 2 sets')
  await page.locator('.home-screen .wish-chip').click()
  await expect(page.getByRole('dialog')).toContainText('in the fog')
})

test('the tenth set of a find mends it, and play goes on after a tap or a key', async ({ page }) => {
  const progress = at(12, helped)
  await page.clock.install()
  await openLevel(page, { ...progress, finds: ALMOST_NEW })
  const { coins } = await saved(page)
  await playLevel(page, { tapped: async () => Object.values((await saved(page)).finds).includes(AS_NEW) })
  await expect(page.locator('.mended')).toContainText('1 of 84 finds mended')
  // Ignore the first 450 ms, when the game guards against accidental dismissal.
  await page.clock.fastForward(500)
  // The key closes the moment and does not take the find that has the focus.
  const taken = (await saved(page)).game!.pile.shelf.length
  await freeTiles(page).first().focus()
  await page.keyboard.press('Enter')
  await expect(page.locator('.mended')).toHaveCount(0)
  expect((await saved(page)).game!.pile.shelf).toHaveLength(taken)
  expect((await saved(page)).coins).toBeGreaterThanOrEqual(coins + 50)
  await expect(page.locator('.board')).toHaveAttribute('aria-busy', 'false')
})

test('the trading boat offers its hammock first even with a miniature and a voyage gift', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await open(page, './', at(11, { treats: ['rose-arch', 'rose'], voyages: ['rose'] }))
  await tapIsland(page, [598, 472])
  await expect(page.locator('.bubble')).toContainText('Voyage reward')
  await press(page, /^Shop/)
  const first = page.locator('.album-find').first()
  await expect(first).toContainText('Sailcloth hammock')
  await first.click()
  await press(page, /^Buy for/)
  expect(await saved(page)).toMatchObject({ coins: 40, treats: ['rose-arch', 'rose', 'hammock'] })
  await press(page, 'Done')
  await press(page, /^Shop/)
  await press(page, /^Sailcloth hammock/)
  expect((await saved(page)).coins).toBe(40)
})

test('a thing from the shop is paid once and stands where it is put, on dry land only', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await open(page, './', at(12, { coins: 130 }))
  await press(page, /^Shop/)
  await press(page, /^Rope coil/)
  expect((await saved(page)).coins).toBe(130)
  await press(page, 'Buy for 120 coins')
  await expect(page.locator('.purse')).toHaveText('10')
  expect((await saved(page)).treats).toEqual(['rope-coil'])
  const spot = async (): Promise<readonly number[]> => (await saved(page)).spots['rope-coil'] ?? []
  const sign = page.locator('.moving .sign')
  await expect(sign).toContainText('Rope coil: drag it')
  // A tap puts it there, a finger takes it along, and the sea gives it back.
  const { width, height } = page.viewportSize()!, x = width / 2, y = height / 2
  await page.mouse.click(x, y)
  const first = await spot()
  expect(first).toHaveLength(2)
  await page.mouse.move(x, y - 12)
  await page.mouse.down()
  await page.mouse.move(x + 30, y - 12, { steps: 4 })
  // A second finger leaving the screen must not cancel the active drag.
  await page.evaluate(() => window.dispatchEvent(new PointerEvent('pointercancel', { pointerId: 999, pointerType: 'touch' })))
  await page.mouse.move(x + 60, y - 12, { steps: 4 })
  await page.mouse.up()
  const second = await spot()
  expect(second[0]! - first[0]!).toBeGreaterThan(30)
  await page.mouse.click(8, height - 8)
  await expect(sign).toContainText('float away')
  expect(await spot()).toEqual(second)
  await page.getByRole('button', { name: 'Done' }).press('ArrowRight')
  const third = await spot()
  expect(third).toEqual([second[0]! + 8, second[1]!])
  await page.mouse.move(x + 70, y - 12)
  await page.mouse.down()
  await page.mouse.move(x + 220, y - 12, { steps: 4 })
  await page.evaluate(() => window.coveBack!())
  await page.mouse.up()
  await expect(sign).toHaveCount(0)
  await page.evaluate(() => new Promise(requestAnimationFrame))
  await tapIsland(page, [third[0]!, third[1]! - 8])
  await expect(page.locator('.bubble')).toContainText('Rope coil')
  await page.reload()
  await loaded(page)
  await tapIsland(page, [third[0]!, third[1]! - 8])
  await expect(page.locator('.bubble')).toContainText('Rope coil')
  await press(page, 'Move')
  await expect(sign).toBeVisible()
  await press(page, 'Done')
  await press(page, /^Shop/)
  await expect(page.getByRole('button', { name: /^Rope coil/ })).toContainText('Move it')
  await press(page, /^Rope coil/)
  await expect(sign).toBeVisible()
  await expect(page.locator('.purse')).toHaveText('10')
})

test('the island answers taps, and a house can be chosen for the next level', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await open(page, './', at(5, { seen: [] }))
  const bubble = page.locator('.bubble')
  await expect(bubble).toContainText('Tap the island!')
  await expect(page.locator('.guide-glove')).toBeVisible()
  await tapIsland(page, [842, 440])
  await expect(bubble).toContainText('Café')
  await expect(page.locator('.guide')).toHaveCount(0)
  // Dragging looks around and is no tap.
  const from = islandPoint(page, [720, 330])
  await page.mouse.move(from.x, from.y)
  await page.mouse.down()
  await page.mouse.move(from.x + 90, from.y, { steps: 5 })
  await page.mouse.move(from.x, from.y, { steps: 5 })
  await page.mouse.up()
  await expect(bubble).toHaveCount(0)
  await tapIsland(page, [720, 330])
  await expect(bubble).toContainText('Red cottage')
  await press(page, 'Next level here')
  await expect(page.locator('.home .play')).toContainText('Red cottage')
  expect((await saved(page)).place).toBe(5)
  await enter(page)
  await expect(bubble).toHaveCount(0)
  await expect(page.locator('.level-title')).toContainText('Red cottage')
  await press(page, 'To the island')
  await tapIsland(page, [817, 140])
  await expect(bubble).toContainText('Windmill')
})

test('a win offers two places, and the chosen one comes next', async ({ page }) => {
  const { progress, last } = almostWon(6)
  await openLevel(page, progress)
  await tapTile(page, last)
  await toNext(page)
  const choices = page.locator('.place-choice')
  await expect(choices).toHaveCount(2)
  const name = await choices.nth(1).innerText()
  await choices.nth(1).click()
  await ready(page)
  await expect(page.locator('.level-title')).toContainText(name)
  const { done, place } = await saved(page)
  expect(done).toEqual([0, 1, 2, 3, 4, 5])
  expect(done).not.toContain(place)
})

test('Rosa gives her thanks and only the radio changes stations', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await open(page, './', at(12, { told: { rosa: 1 } }))
  await stocked(page)
  await tapIsland(page, [1198, 496])
  await expect(page.locator('.bubble b')).toHaveText('Rosa')
  await expect(page.locator('.bubble')).toContainText('The workshop is open!')
  await tapIsland(page, [1338, 471])
  await expect(page.locator('.bubble b')).toHaveText('Rosa’s radio')
})

test('new collections explain how to fill them and use the full animal count', async ({ page }) => {
  await open(page, './', at(2))
  await press(page, 'Finds')
  await press(page, 'Islanders')
  await expect(page.locator('.album-hint')).toContainText('Complete wishes')
  await press(page, 'Animals')
  await expect(page.locator('.collection-progress')).toHaveText('0 of 23 found')
  await expect(page.locator('.album-hint')).toContainText('Win five levels')
  await expect(page.locator('.album-pages')).toBeHidden()
})

test('finds and animals tell their story', async ({ page }) => {
  await open(page, './', at(12, { finds: { bottle: 10 } }))
  await press(page, 'Finds')
  await expect(page.getByRole('button', { name: /^Glass bottle/ })).toContainText('Restored')
  await expect(page.locator('.collection-progress')).toContainText('1 restored')
  await press(page, /^Glass bottle/)
  await expect(page.getByRole('dialog', { name: 'Glass bottle' })).toContainText('Restored! You earned 50 coins.')
  await page.keyboard.press('Escape')
  await press(page, 'Animals')
  await press(page, /^Herring gull/)
  await expect(page.getByRole('dialog', { name: 'Herring gull' })).toContainText('Good to know: Herring gulls stamp')
})

const held = (wrap: string): string => `.tile:not(.covered, .shelved)[data-wrap="${wrap}"]`

test('ice stays shut until a set is made beside it', async ({ page }) => {
  await openLevel(page, at(36, helped))
  await expect(page.locator('.notice')).toContainText('Ice melts')
  const ice = page.locator(held('ice')).first()
  await expect(ice).toHaveAccessibleName(/, frozen$/)
  const all = await page.locator('.tile[data-wrap="ice"]').count()
  await ice.click()
  await expect(page.locator('.tile.shelved')).toHaveCount(0)
  await playLevel(page, { tapped: async () => (await page.locator('.tile[data-wrap="ice"]').count()) < all })
  expect(await page.locator('.tile[data-wrap="ice"]').count()).toBeLessThan(all)
})

test('the golden key opens the locks', async ({ page }) => {
  await openLevel(page, at(50, helped))
  await expect(page.locator('.notice')).toContainText('golden key')
  const lock = page.locator(held('lock')).first()
  await expect(lock).toHaveAccessibleName(/, locked$/)
  await lock.click()
  await expect(page.locator('.tile.shelved')).toHaveCount(0)
  await playLevel(page, { tapped: async () => await page.locator('.tile[data-wrap="key"]').count() === 0 })
  await expect(page.locator('.tile[data-wrap="lock"]')).toHaveCount(0)
})

test('high water covers the lowest row, counts its moves and falls again', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await openLevel(page, at(65, helped))
  await expect(page.locator('.notice')).toContainText('tide')
  await expect(page.locator('.tide-count')).toHaveText('High water in 6 moves')
  const wave = await page.locator('.tide-count svg').elementHandle()
  await playLevel(page, { tapped: () => page.locator('.tide.high').count().then((n) => n > 0) })
  expect(await wave.evaluate((node) => node.isConnected)).toBe(true)
  await expect(page.locator('.tide-count')).toHaveText('Water falls in 3 moves')
  expect(await page.locator('.tide i').first().evaluate(e => getComputedStyle(e, '::before').animationIterationCount)).toBe('1')
  const wet = page.getByRole('button', { name: /under water$/ })
  expect(await wet.count()).toBeGreaterThan(0)
  // The water comes back as it was after a reload.
  await page.reload()
  await enter(page)
  await expect(page.locator('.tide-count')).toHaveText('Water falls in 3 moves')
  await playLevel(page, { tapped: () => page.locator('.tide.high').count().then((n) => n === 0) })
  await expect(page.locator('.tide-count')).toHaveText('High water in 6 moves')
})

test('the chart unlocks by wins and a voyage gives its treasures only once', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 })
  await open(page, './', at(11))
  await press(page, 'Sea chart')
  await expect(page.getByRole('button', { name: /Rainbow Falls/ })).toBeDisabled()
  await press(page, /Wild Rose Rock/)
  await press(page, /^Map$/)
  await expect(page.getByRole('dialog', { name: 'Wild Rose Rock' })).toContainText('0 of 3')
  for (const name of ['Bottle', 'Map', 'Pearl']) await page.getByRole('button', { name, exact: true }).click()
  await expect(page.getByText('Otter family at home')).toBeVisible()
  await expect(page.getByText(ISLES[0].note)).toBeVisible()
  expect(await saved(page)).toMatchObject({ voyages: ['rose'], treats: ['rose-arch'], level: 11 })
  await page.reload()
  await loaded(page)
  await press(page, 'Sea chart')
  await expect(page.locator('.route.completed')).toHaveCount(1)
  await expect(page.locator('.route.completed')).toContainText('Wild Rose Rock')
  await press(page, /Wild Rose Rock/)
  await expect(page.getByText('Otter family at home')).toBeVisible()
  await expect(page.getByText(ISLES[0].note)).toBeVisible()
  await expect(page.locator('.hidden-find')).toHaveCount(0)
  expect((await saved(page)).treats).toEqual(['rose-arch'])
})

test('all earned postcards show the island story without repeating the hunt', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 })
  const p = at(61, { voyages: ISLES.map((i) => i.id), treats: ISLES.map((i) => i.gift) })
  p.settings.largeText = true
  await open(page, './', p)
  await press(page, 'Sea chart')
  for (const isle of ISLES) {
    await press(page, isle.name)
    await expect(page.getByText(isle.note)).toBeInViewport({ ratio: 1 })
    await expect(page.locator('.hidden-find')).toHaveCount(0)
    await expect(page.getByRole('button', { name: 'Done' })).toBeInViewport({ ratio: 1 })
    await press(page, 'Done')
  }
  expect(await saved(page)).toMatchObject({ voyages: p.voyages, treats: p.treats, coins: p.coins })
})

test('custom paint and the one beach treasure per level survive a reload', async ({ page }) => {
  await open(page, './', at(12))
  await tapIsland(page, [895, 740])
  await expect(page.locator('.purse')).toHaveText('205')
  await press(page, /^Shop/)
  await press(page, 'Cottage colours')
  await press(page, 'Sea blue')
  await press(page, 'Slate')
  await press(page, 'Roses')
  await page.reload()
  await loaded(page)
  await tapIsland(page, [895, 740])
  expect(await saved(page)).toMatchObject({ cottage: { walls: 1, roof: 1, flowers: true }, beachLevel: 12, coins: 205 })
})

test('gold and the fifth combo pay out once with reduced motion', async ({ page }) => {
  const progress = at(7, { pearls: 2, coins: 0, game: fiveSets(7) })
  progress.settings.reduceMotion = 'on'
  await openLevel(page, progress)
  await expect(page.locator('.gilded')).toHaveCount(1)
  await page.locator('.tile').evaluateAll((buttons) => {
    const random = Math.random
    Math.random = () => 0.5
    try { for (const button of buttons) (button as HTMLButtonElement).click() }
    finally { Math.random = random }
  })
  const result = await saved(page)
  expect(result).toMatchObject({ level: 8, pearls: 0, records: { chain: 5, chests: 1 } })
  expect(result.coins).toBe(15 + 15 + 12) // Five sets, one golden tile and one treasure.
  await page.reload()
  await loaded(page)
  expect((await saved(page)).coins).toEqual(result.coins)
})
