/** Plays the real page with real clicks. Shared by the browser tests and the scripts. */
import type { Locator, Page } from '@playwright/test'
import { shareOf, type Point } from '../src/content/island.ts'
import { PEOPLE } from '../src/content/people.ts'
import { project, wholeIsland, type Spot } from '../src/island/camera.ts'
import { choose } from '../src/puzzle/bot.ts'
import { FINDS, makeLevel } from '../src/puzzle/levels.ts'
import { Pile, seeded, type Tile } from '../src/puzzle/rules.ts'
import { AS_NEW, cleanPlaces, freshProgress, type Progress } from '../src/save/progress.ts'
import { SAVE_KEY } from '../src/save/store.ts'

/** A player who comes to a level with some coins, has had the present of the day and knows that the island answers taps. */
export const at = (level: number, change: Partial<Progress> = {}): Progress => ({ ...freshProgress(), level, ...cleanPlaces(undefined, undefined, level), coins: 200, day: '9999-12-31', seen: ['island'], ...change })
/** Every islander is back, with all they asked for. */
export const ALL_TOLD = Object.fromEntries(PEOPLE.map((p) => [p.id, p.stories.length]))
/** Each find needs one more set to be good as new. */
export const ALMOST_NEW = Object.fromEntries(FINDS.map((id) => [id, AS_NEW - 1]))
/** Read after any pending move has finished writing in this or another window. */
export const saved = (page: Page): Promise<Progress> => page.evaluate((key) => {
  const read = (): Progress => JSON.parse(localStorage.getItem(key)!)
  return navigator.locks ? navigator.locks.request(key, read) : read()
}, SAVE_KEY)

/** Puts the save in place before the first visit only, so that opening the page again goes on from what was played. */
async function seed(page: Page, progress: Progress): Promise<void> {
  await page.addInitScript(([key, text]) => {
    if (sessionStorage.getItem('seeded')) return
    sessionStorage.setItem('seeded', '1')
    localStorage.setItem(key!, text!)
  }, [SAVE_KEY, JSON.stringify(progress)])
}
export async function open(page: Page, address = './', progress?: Progress): Promise<void> {
  if (progress) await seed(page, progress)
  await page.goto(address)
  await loaded(page)
}
/** Waits until the game is there. */
export const loaded = (page: Page): Promise<void> => page.locator('#loading').waitFor({ state: 'detached', timeout: 30_000 })
/** From the island into the level, until the first tile can be taken. */
export async function enter(page: Page): Promise<void> {
  await loaded(page)
  const play = page.locator('.home .play')
  if (await play.count() > 0) await play.click()
  await ready(page)
}
export const ready = (page: Page): Promise<void> => page.locator('.board[aria-busy="false"]').waitFor({ timeout: 30_000 })

/** Clicks the middle of a tile, like a finger would. Fails when something else is there. */
export async function tapTile(page: Page, id: number): Promise<void> {
  // The moment of a mended find lies over the pile until it is tapped.
  const mended = page.locator('.mended')
  if (await mended.count() > 0) { await mended.click({ timeout: 3000 }).catch(() => undefined); await mended.waitFor({ state: 'detached' }) }
  const spot = await page.evaluate((n) => {
    const node = document.querySelector(`.tile[data-id="${n}"]`)
    if (!node) return null
    const r = node.getBoundingClientRect(), x = r.x + r.width / 2, y = r.y + r.height / 2
    return { x, y, reached: document.elementFromPoint(x, y)?.closest('.tile') === node }
  }, id)
  if (!spot?.reached) throw new Error(`Tile ${id} cannot be reached`)
  await page.mouse.click(spot.x, spot.y)
}

/** Where a point of the painting is on the home screen, before anyone has dragged it. */
export function islandPoint(page: Page, at: Point): Spot {
  const size = page.viewportSize()!, { x, y } = shareOf(at)
  return project(wholeIsland(size), size, x, y)
}
export async function tapIsland(page: Page, at: Point): Promise<void> { const { x, y } = islandPoint(page, at); await page.mouse.click(x, y) }

/** Reports everything that goes wrong in the page. */
export function watchFaults(page: Page, report: (text: string) => void): void {
  page.on('pageerror', (e) => report(e.message))
  page.on('console', (m) => { if (m.type() === 'error') report(m.text()) })
}

export async function settleTiles(page: Page): Promise<void> {
  await page.locator('.table').evaluate(async (table) => {
    const moves = table.getAnimations({ subtree: true }).filter((a) => a instanceof CSSTransition)
    await Promise.allSettled(moves.map((a) => a.finished))
  })
  if (await page.locator('.board[aria-busy="true"]').count()) await page.locator('.end-card').waitFor()
}

type Hooks = { tap?: (page: Page, id: number) => Promise<void>; tapped?: (taps: number) => Promise<unknown>; full?: () => Promise<void> }
/** Plays the open level to its end, or until `tapped` gives true. A full shelf is emptied or the level tried again, as a player would. */
export async function playLevel(page: Page, { tap = tapTile, tapped, full }: Hooks = {}): Promise<{ taps: number; losses: number }> {
  const random = seeded(5)
  const card = page.locator('.end-card')
  await ready(page)
  const before = (await saved(page)).level
  for (let taps = 0, losses = 0; ;) {
    const { game, level } = await saved(page)
    if (level > before || !game) { await card.waitFor({ timeout: 15_000 }); return { taps, losses } }
    const pile = Pile.restore(game.pile)
    if (pile.full) {
      await card.waitFor({ timeout: 15_000 })
      await full?.()
      if (++losses > 8) throw new Error(`Level ${before} was lost ${losses} times`)
      await card.locator('.plank.primary:visible').click()
      await card.waitFor({ state: 'detached' })
      await ready(page)
      await settleTiles(page)
      continue
    }
    await tap(page, choose(pile, random).id)
    taps++
    if (await tapped?.(taps) === true) return { taps, losses }
  }
}

/** After a win: takes the thanks and opens the present, until the next level is offered. */
export async function toNext(page: Page): Promise<Locator> {
  const card = page.locator('.end-card'), next = card.getByRole('button', { name: /^Next:/ }).first()
  const welcome = card.getByRole('button', { name: 'You’re welcome' }), present = card.getByRole('button', { name: 'Open the present' })
  const proceed = card.getByRole('button', { name: 'Continue', exact: true })
  await next.or(welcome).or(present).or(proceed).waitFor({ timeout: 15_000 })
  if (await welcome.count() > 0) { await welcome.click(); await next.or(present).or(proceed).waitFor({ timeout: 15_000 }) }
  // After a present the two places come at once, except where a chapter ends.
  if (await present.count() > 0) { await present.click(); await next.or(proceed).waitFor({ timeout: 15_000 }) }
  if (!await next.count()) { await proceed.click(); await next.waitFor({ timeout: 15_000 }) }
  // Where there are two places to choose from, this is the first one.
  return next
}

/** Goes on from the card after a win until the first tile of the next level can be taken. */
export async function goOn(page: Page): Promise<void> {
  await (await toNext(page)).click()
  await page.locator('.end-card').waitFor({ state: 'detached' })
  await ready(page)
}
/** Goes from the island into the level, takes the last tile and does what comes then. */
export const endWith = (last: number, then: (page: Page) => Promise<unknown>) => async (page: Page): Promise<void> => { await enter(page); await tapTile(page, last); await then(page) }

/** A level in which one more tap, on the tile `last`, makes the last set. */
export function almostWon(level: number, change: Partial<Progress> = {}): { progress: Progress; last: number } {
  const made = makeLevel(level)
  for (let seed = 1; ; seed++) {
    const pile = new Pile(made), random = seeded(seed)
    const sets = pile.setsLeft
    while (!pile.full && pile.lying.size > 1) pile.pick(choose(pile, random))
    const last = pile.rest()[0]
    if (!pile.full && last && pile.isFree(last)) return { progress: at(level, { ...change, game: { level, pile: pile.snapshot(), sets, landed: sets - 1, earned: 46, rescues: 0, helped: false } }), last: last.id }
  }
}
/** The next tile that makes no set. */
const useless = (pile: Pile): Tile | undefined => pile.free().find((t) => pile.shelf.filter((o) => o.kind === t.kind).length < 2)
/** A level in which one more tap, on the tile `last`, fills the shelf. */
export function almostLost(level: number, change: Partial<Progress> & { rescues?: number } = {}): { progress: Progress; last: number } {
  const { rescues = 0, ...rest } = change
  const made = makeLevel(level)
  const pile = new Pile(made)
  const sets = pile.setsLeft
  while (pile.shelf.length < pile.places - 1) pile.pick(useless(pile)!)
  return { progress: at(level, { ...rest, game: { level, pile: pile.snapshot(), sets, landed: 0, earned: 0, rescues, helped: false } }), last: useless(pile)!.id }
}
