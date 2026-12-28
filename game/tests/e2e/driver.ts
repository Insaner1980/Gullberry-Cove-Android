import { expect, test as base, type Locator, type Page } from '@playwright/test'
import { writeFileSync } from 'node:fs'
import { enter, open } from '../../scripts/player.ts'
import { FINDS } from '../../src/puzzle/levels.ts'
import type { Game, Progress } from '../../src/save/progress.ts'
export { almostLost, ALMOST_NEW, almostWon, at, endWith, enter, goOn, islandPoint, loaded, open, playLevel, ready, saved, tapIsland, tapTile, toNext } from '../../scripts/player.ts'

/** Every test also fails on console errors, failed files and any request that leaves the game. */
export const test = base.extend<{ allowed: string; breaks: boolean; quiet: void }>({
  /** One outside address a test may ask for. */
  allowed: ['', { option: true }],
  /** The test breaks the connection, so files that fail are expected. */
  breaks: [false, { option: true }],
  page: async ({ page }, use, info) => {
    if (process.env.COVE_COVERAGE !== '1') return use(page)
    await page.coverage.startJSCoverage({ resetOnNavigation: false })
    await use(page)
    const scripts = await page.coverage.stopJSCoverage()
    const profile = 'android'
    const bundles = scripts.filter(({ url }) => url.includes('/assets/') && url.endsWith('.js'))
      .map(({ url, scriptId, functions }) => ({ url: 'dist/' + profile + '/assets/' + new URL(url).pathname.split('/').at(-1), scriptId, functions }))
    writeFileSync(info.outputPath('coverage.json'), JSON.stringify(bundles))
  },
  quiet: [async ({ context, baseURL, allowed, breaks }, use) => {
    const problems: string[] = []
    context.on('page', (page) => watchPage(page, problems, baseURL!, allowed, breaks))
    await use()
    expect(problems).toEqual([])
  }, { auto: true }],
})
export { expect }

export function watchPage(page: Page, problems: string[], baseURL: string, allowed = '', breaks = false): void {
  page.on('pageerror', (e) => problems.push(e.message))
  page.on('console', (m) => { if (m.type() === 'error' && !(breaks && m.text().startsWith('Failed to load resource'))) problems.push(m.text()) })
  page.on('request', (r) => { if (/^https?:/.test(r.url()) && !r.url().startsWith(baseURL) && r.url() !== allowed) problems.push(`Outside request: ${r.url()}`) })
  page.on('response', (r) => { if (r.status() >= 400) problems.push(`${r.status()} ${r.url()}`) })
  page.on('requestfailed', (r) => {
    const error = r.failure()?.errorText
    if (!breaks && error !== 'net::ERR_ABORTED') problems.push(`${error} ${r.url()}`)
  })
}

/** Wait for the whole queue, including retries, before reloading or going offline. */
export async function stocked(page: Page): Promise<void> {
  await page.waitForFunction(() => performance.getEntriesByName('pictures-ready').length > 0)
}

export function fiveSets(level: number): Game {
  const tiles = Array.from({ length: 15 }, (_, id) => ({ id, kind: FINDS[Math.floor(id / 3)]!, x: (id % 5) * 2, y: Math.floor(id / 5) * 2, z: 0 }))
  return { level, sets: 5, landed: 0, earned: 0, helped: false, rescues: 0,
    pile: { tiles, lying: tiles.map((t) => t.id), taken: [], shelf: [], gull: 0, tide: 0 } }
}

/** Names of the finds and pictures on the screen that have nothing to show. */
export const blankPictures = (page: Page): Promise<string[]> => page.locator('img:visible').evaluateAll((all) => (all as HTMLImageElement[]).filter((i) => i.naturalWidth === 0).map((i) => i.closest<HTMLElement>('[data-kind]')?.dataset.kind ?? i.className))

/** Tiles that can be taken now. */
export const freeTiles = (page: Page): Locator => page.locator('.tile:not(.covered, .shelved, [data-wrap])')
export const press = (page: Page, name: string | RegExp): Promise<void> => page.getByRole('button', { name }).first().click()
/** Opens the page and goes straight into the level. */
export async function openLevel(page: Page, progress: Progress): Promise<void> {
  await open(page, './', progress)
  await enter(page)
}
