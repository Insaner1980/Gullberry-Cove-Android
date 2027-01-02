import { resolve, sep } from 'node:path'
import { awards } from '../../src/save/records.ts'
import { almostWon, at, enter, expect, freeTiles, goOn, loaded, open, openLevel, playLevel, press, ready, saved, stocked, tapIsland, tapTile, test, toNext } from './driver.ts'
import { SHOP } from '../../src/content/seasons.ts'

test('the second island is fetched one level before the crossing, also in a session that began earlier', async ({ page }) => {
  const fetched: string[] = []
  page.on('request', (request) => { if (request.url().endsWith('/art/pinewood/summer.webp')) fetched.push(request.url()) })
  const { progress, last } = almostWon(99)
  progress.settings.tips = false
  progress.settings.reduceMotion = 'on'
  await openLevel(page, progress)
  await stocked(page)
  expect(fetched).toEqual([])
  await tapTile(page, last)
  await goOn(page)
  await expect(page.locator('.level-title')).toContainText('Level 100')
  await expect.poll(() => fetched.length).toBe(1)
})

test('the ferry keeps one present, both choices and a suspended board across a Cove visit', async ({ page }) => {
  test.setTimeout(180000)
  const { progress, last } = almostWon(100, { treats: [SHOP[0]!.id] })
  progress.settings.tips = false
  progress.settings.reduceMotion = 'on'
  await openLevel(page, progress)
  await stocked(page)
  // Match WebViewAssetLoader: requests to the local game origin still resolve from the package.
  const assets = resolve('dist/android')
  await page.context().route('**/*', request => {
    const url = new URL(request.request().url())
    const file = resolve(assets, url.pathname.slice('/assets/'.length) || 'index.html')
    return url.origin === new URL(page.url()).origin && url.pathname.startsWith('/assets/') && file.startsWith(assets + sep)
      ? request.fulfill({ path: file }) : request.abort()
  })
  await page.context().setOffline(true)
  await tapTile(page, last)
  await expect(page.locator('.win-head h2')).toContainText('Gullberry Cove restored!')
  await expect(page.locator('.win-head .earned')).toContainText('coins this level')
  await toNext(page)
  await expect(page.locator('.where-next')).toContainText('Level 101')
  await expect(page.locator('.level-title')).toBeHidden()
  await expect(page.locator('.where-next')).toContainText('Otto')
  await expect(page.locator('.where-next')).toContainText('Choose what to restore first.')
  await expect(page.locator('.where-next')).toContainText('Both choices lead to the same puzzle.')
  await expect(page.locator('.place-choice')).toHaveText(['Ferry Landing', 'Mill Creek'])
  const won = await saved(page)
  expect(won).toMatchObject({ level: 101, done: [], place: 0, game: null })
  await press(page, 'Next: Mill Creek')
  await ready(page)
  await expect(page.locator('.level-title')).toContainText('Mill Creek')
  await freeTiles(page).first().click()
  const suspended = await saved(page)
  expect(suspended.game?.pile.shelf).toHaveLength(1)
  await press(page, 'To the island')
  await press(page, 'Sea chart')
  await press(page, 'Gullberry Cove')
  await expect(page.locator('.play')).toContainText('on Pinewood')
  await press(page, 'Shop')
  await page.locator('.stock .as-new').first().click()
  await page.keyboard.press('ArrowRight')
  await press(page, 'Done')
  expect((await saved(page)).spots).not.toEqual({})
  await enter(page)
  expect((await saved(page)).game).toEqual(suspended.game)
  await playLevel(page)
  await (await toNext(page)).click()
  await ready(page)
  expect(await saved(page)).toMatchObject({ level: 102, done: [1] })
  const { game, place } = await saved(page)
  await page.reload()
  await loaded(page)
  await enter(page)
  expect((await saved(page)).game).toEqual(game)
  await playLevel(page)
  await toNext(page)
  expect(await saved(page)).toMatchObject({ level: 103, done: [1, place], game: null })
})

test('leaving during the present preserves the puffin, default destination and award', async ({ page }) => {
  const { progress, last } = almostWon(100)
  progress.settings.tips = false
  await openLevel(page, progress)
  await tapTile(page, last)
  await press(page, 'Skip')
  await expect(page.locator('.crate')).toBeVisible()
  const won = await saved(page)
  await page.reload()
  await loaded(page)
  expect(awards(won).find(a => a.id === 'hundred')?.ready).toBe(true)
  await expect(page.locator('.play')).toHaveText(/Play level 101Ferry Landing/)
  await press(page, 'Finds')
  await press(page, 'Animals')
  await press(page, 'Next page')
  await expect(page.locator('.specimens')).toContainText(/puffin/i)
  await press(page, 'Close')
  await press(page, 'Sea chart')
  await press(page, 'Read Otto')
  await expect(page.getByRole('dialog', { name: 'A note from Otto' })).toContainText('mill')
  expect(await saved(page)).toEqual(won)
})

test('restoring the landing and mill leaves the next buildings grey', async ({ page }) => {
  const progress = at(103, { done: [0, 1], place: 5 })
  progress.settings.tips = false
  progress.settings.reduceMotion = 'on'
  await open(page, './', progress)
  await expect(page.locator('.season')).toContainText('Pinewood')
  await expect(page.locator('.season')).toContainText('Restore summer')
  await press(page, 'Sea chart')
  await press(page, 'My island photo')
  await expect(page.locator('.compare')).toBeVisible()
  const changed = await page.locator('.print canvas').evaluateAll(canvases => {
    const [now, before] = canvases.map(c => (c as HTMLCanvasElement).getContext('2d')!)
    return [[919, 753], [315, 475], [912, 501], [455, 625]].map(([x, y]) => {
      const area = (pen: CanvasRenderingContext2D) => pen.getImageData(x!, y!, 12, 12).data
      const old = area(before!)
      return area(now!).some((n, i) => Math.abs(n - old[i]!) > 8)
    })
  })
  expect(changed).toEqual([true, true, false, false])
})

test('Pinewood gallery, shop, Back and a finished Cove keep the route', async ({ page }) => {
  const progress = at(140)
  progress.settings.tips = false
  progress.settings.reduceMotion = 'on'
  await open(page, './', progress)
  const initial = await saved(page)
  await expect(page.locator('.season')).toContainText('Restore northern lights')
  await page.mouse.click(250 * 1280 / 1672, (532 - .07 * 941) * 1280 / 1672)
  await expect(page.locator('.bubble')).toContainText('Mill Creek')
  await press(page, 'Sea chart')
  await press(page, 'Postcards')
  await expect(page.locator('.compare')).toBeVisible()
  await expect(page.locator('.postcards button')).toHaveCount(4)
  await press(page, 'Before')
  await press(page, 'Now')
  const back = () => page.evaluate(() => window.coveBack!())
  await back()
  await back()
  await press(page, 'Shop')
  await press(page, 'Visit Cove shop')
  await expect(page.getByRole('dialog', { name: 'For your island' })).toBeVisible()
  await back()
  await expect(page.locator('#game')).toHaveAttribute('data-island', 'pinewood')
  await press(page, 'Sea chart')
  await press(page, 'Gullberry Cove')
  await expect(page.locator('.season')).toContainText('Visiting')
  await tapIsland(page, [835, 411])
  await expect(page.locator('.bubble')).toContainText('Café')
  await expect(page.locator('.bubble-button')).toHaveCount(0)
  expect(await back()).toBe(true)
  await expect(page.locator('#game')).toHaveAttribute('data-island', 'pinewood')
  expect(await saved(page)).toEqual(initial)
})

test('Islands remains reachable with large text, narrow screens and rotation', async ({ page }) => {
  const progress = at(137)
  progress.settings.largeText = true
  progress.settings.tips = false
  await open(page, './', progress)
  await press(page, 'Sea chart')
  for (const scale of [1, 2]) {
    const zoom = await page.addStyleTag({ content: 'html {font-size:' + scale * 16 + 'px!important}' })
    for (const [width, height] of [[390, 844], [844, 390], [320, 568], [568, 320]] as const) {
      await page.setViewportSize({ width, height })
      for (const target of ['Islands', 'Voyages', 'Pinewood Island', 'Gullberry Cove', 'Read Otto', 'Postcards']) {
        const button = page.getByRole('button', { name: target }).first()
        await button.scrollIntoViewIfNeeded()
        await expect(button).toBeInViewport({ ratio: .98 })
        expect(await button.evaluate(e => e.scrollWidth <= e.clientWidth + 2 && e.getBoundingClientRect().height >= 44), `${target} ${width} at ${scale}x`).toBe(true)
      }
    }
    await zoom.evaluate(e => e.parentNode!.removeChild(e))
  }
})

test('a failed painting can be cancelled or retried without touching the saved deal', async ({ page }) => {
  const p = almostWon(138).progress
  p.settings.tips = false
  p.settings.reduceMotion = 'on'
  await page.route('**/art/now-hd.webp', request => request.fulfill({ contentType: 'image/webp', body: 'broken' }))
  await open(page, './', p)
  const initial = await saved(page)
  for (const action of ['Go back', 'Try again']) {
    await press(page, 'Sea chart')
    await press(page, 'Gullberry Cove')
    await expect(page.getByRole('dialog', { name: 'Island unavailable' })).toBeVisible()
    if (action === 'Try again') await page.unroute('**/art/now-hd.webp')
    await press(page, action)
  }
  await expect(page.locator('.season')).toContainText('Visiting')
  expect(await saved(page)).toEqual(initial)
})

test('locked route preview and a veteran departure do not spend a turn', async ({ page }) => {
  const old = at(103, { version: 9, place: 7 })
  Reflect.deleteProperty(old, 'pinewoodStart')
  await open(page, './', old)
  const initial = await saved(page)
  expect(initial.pinewoodStart).toBe(111)
  await press(page, 'Sea chart')
  await press(page, 'Pinewood Island')
  await expect(page.getByRole('dialog', { name: 'Pinewood Island' })).toContainText('8 more wins')
  expect(await saved(page)).toEqual(initial)
})
