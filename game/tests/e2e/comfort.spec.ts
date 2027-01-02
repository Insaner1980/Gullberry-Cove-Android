import { almostLost, at, blankPictures, enter, expect, fiveSets, freeTiles, goOn, open, openLevel, playLevel, press, ready, saved, stocked, tapTile, test } from './driver.ts'
import { FINDS } from '../../src/puzzle/levels.ts'
import { BACKUP_KEY, SAVE_KEY } from '../../src/save/store.ts'

test('the keyboard alone plays the first level', async ({ page }) => {
  test.setTimeout(Math.max(120_000, test.info().timeout))
  await open(page)
  await playLevel(page, {
    tap: async (p, id) => {
      for (let i = 0; i < 60; i++) {
        if (await p.evaluate(() => (document.activeElement as HTMLElement | null)?.dataset['id']) === String(id)) { await p.keyboard.press('Enter'); return }
        await p.keyboard.press('Tab')
      }
      throw new Error(`Tab never reached tile ${id}`)
    },
  })
  // The card takes the focus, so Enter goes on. The ring shows where it is.
  await expect(page.locator('.end-card .plank.primary:focus-visible')).toBeVisible()
  await page.keyboard.press('Enter')
  await expect(page.locator('.level-title')).toContainText('Level 2')
})

test('a slow deal finishes before the board accepts picks', async ({ page }) => {
  await open(page, './', at(9))
  const table = page.locator('.table')
  await table.evaluate(element => {
    const observer = new MutationObserver(() => {
      const drops = element.getAnimations({ subtree: true })
      if (!drops.length) return
      observer.disconnect()
      for (const drop of drops) drop.updatePlaybackRate(0.25)
      element.setAttribute('data-slow-deal', String(drops.length))
    })
    observer.observe(element, { childList: true })
  })
  await enter(page)
  await expect(table).toHaveAttribute('data-slow-deal', /^[1-9]/)
  expect(await table.evaluate(element => element.getAnimations({ subtree: true }).filter(a => a.playState === 'running').length)).toBe(0)
})

test('a large pile falls back to the same buttons if its drawing surface is lost', async ({ page }) => {
  await openLevel(page, at(120))
  const pile = page.locator('.covered-pile')
  const blocked = page.locator('.tile.covered').first()
  await expect(pile).toBeVisible()
  await expect(blocked).toBeDisabled()
  await expect(blocked).toHaveCSS('opacity', '0')
  const before = (await saved(page)).game
  await pile.dispatchEvent('contextlost')
  await expect(pile).toHaveCount(0)
  await expect(blocked).toHaveCSS('opacity', '1')
  await expect(blocked).toBeDisabled()
  expect((await saved(page)).game).toEqual(before)
  await freeTiles(page).first().click()
  await expect(page.locator('.tile.shelved')).toHaveCount(1)
})

test.describe('with a finger', () => {
  test.use({ hasTouch: true })
  test('covered tiles give a hint without taking a tile or becoming keyboard targets', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    await openLevel(page, at(9))
    const covered = page.locator('.tile.covered')
    await expect(covered.first()).toBeDisabled()
    const before = (await saved(page)).game
    const spot = await covered.evaluateAll((tiles) => {
      for (const tile of tiles) {
        const box = tile.getBoundingClientRect()
        for (let x = Math.ceil(box.x + 3); x < box.right; x += 6) {
          for (let y = Math.ceil(box.y + 3); y < box.bottom; y += 6) {
            if (document.elementFromPoint(x, y)?.closest('.tile') === tile) return { x, y }
          }
        }
      }
      throw new Error('No partially covered tile')
    })
    await page.touchscreen.tap(spot.x, spot.y)
    await expect(page.locator('.notice')).toContainText('Take the top tiles')
    expect((await saved(page)).game).toEqual(before)
    await expect(freeTiles(page).first()).toBeEnabled()
  })

  test('the focus ring is never drawn on a card', async ({ page }) => {
    await open(page)
    await playLevel(page, { tap: (p, id) => p.locator(`.tile[data-id="${id}"]`).tap() })
    await expect(page.locator('.end-card .plank.primary')).toBeFocused()
    await expect(page.locator('.end-card :focus-visible')).toHaveCount(0)
  })
})

test('the guide follows a resized board and stops moving when the preference changes', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await open(page)
  const glove = page.locator('.guide-glove')
  await expect(glove).toBeVisible()
  await expect.poll(() => glove.evaluate((e) => e.getAnimations().length)).toBe(1)
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await expect.poll(() => glove.evaluate((e) => e.getAnimations().length)).toBe(0)
  await page.setViewportSize({ width: 390, height: 844 })
  await expect.poll(() => page.evaluate(() => {
    const tip = document.querySelector('.guide')?.getBoundingClientRect()
    return !!tip && !!document.elementFromPoint(tip.x, tip.y)?.closest('.tile')
  })).toBe(true)
  await expect.poll(() => glove.evaluate((e) => e.getAnimations().length)).toBe(0)
})

test('only the primary touch picks a tile and the shelf reports its position', async ({ page }) => {
  await open(page)
  await ready(page)
  const tile = page.locator('.tile').first()
  await tile.dispatchEvent('pointerdown', { pointerType: 'touch', button: 0, isPrimary: false })
  await expect(page.locator('.shelved')).toHaveCount(0)
  await tile.click()
  await expect(tile).toBeDisabled()
  await expect(tile).toHaveAccessibleName(/on the shelf, position 1$/)
})

test('panels keep focus inside and give it back', async ({ page }) => {
  await open(page, './', at(9))
  await page.getByRole('button', { name: 'Finds' }).focus()
  await page.keyboard.press('Enter')
  await expect(page.getByRole('dialog')).toBeVisible()
  for (let i = 0; i < 40; i++) await page.keyboard.press('Tab')
  expect(await page.evaluate(() => document.activeElement === document.body || document.activeElement!.closest('dialog') !== null)).toBe(true)
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Finds' })).toBeFocused()
})

test('settings are applied and remembered', async ({ page }) => {
  await open(page, './', at(9))
  await press(page, 'Settings')
  await page.getByRole('switch', { name: 'High contrast' }).check()
  await page.getByRole('switch', { name: 'Larger text' }).check()
  await page.getByRole('switch', { name: 'Sound', exact: true }).uncheck()
  await page.getByLabel('Animation').selectOption('on')
  await page.reload()
  for (const look of [/high-contrast/, /large-text/, /reduce-motion/]) await expect(page.locator('html')).toHaveClass(look)
  await enter(page)
  await expect(page.getByRole('button', { name: 'Turn sound on' })).toBeVisible()
})

test('less motion disables transitions on tiles and their static faces', async ({ page }) => {
  const progress = at(9)
  progress.settings.reduceMotion = 'on'
  await openLevel(page, progress)
  const tile = page.locator('.tile').first()
  await expect(tile).toHaveCSS('transition-property', 'none')
  await expect(tile.locator('.face')).toHaveCSS('transition-property', 'none')
})

test('the guide respects reduced motion and an explicit full motion choice', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await open(page, './', at(9))
  const skipper = page.locator('.guide-page .pip-intro .pip')
  await press(page, 'Island Guide')
  await expect(skipper).toHaveCSS('animation-name', 'none')
  await page.keyboard.press('Escape')
  await press(page, 'Settings')
  await page.getByLabel('Animation').selectOption('off')
  await page.keyboard.press('Escape')
  await press(page, 'Island Guide')
  await expect(skipper).toHaveCSS('animation-name', 'pip-head')
})

test('starting over asks first and keeps the settings', async ({ page }) => {
  await open(page, './', at(9))
  await press(page, 'Settings')
  await page.getByRole('switch', { name: 'Larger text' }).check()
  await press(page, 'Start over')
  await press(page, 'Keep my island')
  expect((await saved(page)).level).toBe(9)
  await press(page, 'Settings')
  await press(page, 'Start over')
  await press(page, 'Erase and start over')
  await expect(page.locator('.level-title')).toContainText('Level 1')
  expect(await saved(page)).toMatchObject({ level: 1, coins: 0, settings: { largeText: true } })
})

test('with less motion nothing moves by itself', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await open(page, './', at(61, { treats: ['rope-coil', 'log-seat'] }))
  await stocked(page)
  await page.evaluate(() => document.fonts.ready)
  await page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== 'running'))
  const first = await page.screenshot()
  const repaints = await page.evaluate(async () => {
    const pen = document.querySelector<HTMLCanvasElement>('canvas.life')!.getContext('2d')!
    const clear = pen.clearRect.bind(pen)
    let count = 0
    pen.clearRect = (...args) => { count++; clear(...args) }
    await new Promise<void>((done) => { setTimeout(done, 1200) })
    pen.clearRect = clear
    return count
  })
  expect(repaints).toBe(0)
  expect((await page.screenshot()).equals(first)).toBe(true)
  expect(await page.evaluate(() => document.getAnimations().filter((a) => a.playState === 'running').length)).toBe(0)
})

test('a later gesture resumes the same audio device after a failed start', async ({ page }) => {
  // The recovery path requires a real AudioContext, which Windows WebKit lacks.
  test.skip(await page.evaluate(() => !('AudioContext' in window)), 'WebKit for Windows has no Web Audio')
  await page.addInitScript(() => {
    const resume = AudioContext.prototype.resume
    AudioContext.prototype.resume = async function () {
      AudioContext.prototype.resume = resume
      Object.assign(window, { device: this })
      await this.suspend()
      throw new Error('First resume denied')
    }
  })
  await open(page)
  await ready(page)
  const state = () => page.evaluate(() => (window as unknown as { device?: AudioContext }).device?.state)
  await page.keyboard.press('Tab')
  await expect.poll(state).toBe('suspended')
  await freeTiles(page).first().click()
  await expect.poll(state).toBe('running')
  await expect(page.locator('.shelved')).toHaveCount(1)
})

test('the game is complete without Web Audio', async ({ page }) => {
  await page.addInitScript(() => { delete (window as { AudioContext?: unknown }).AudioContext })
  await open(page)
  await playLevel(page)
  await expect(page.locator('.end-card')).toContainText('Next: level 2')
})

test('levels are made without a worker too', async ({ page }) => {
  await page.addInitScript(() => { Object.assign(window, { Worker: class { constructor() { throw new Error('no workers') } } }) })
  await openLevel(page, at(12))
  await expect(page.locator('.tile').first()).toBeVisible()
})

test('blocked storage still gives a playable game', async ({ page }) => {
  await page.addInitScript(() => { Object.defineProperty(window, 'localStorage', { get() { throw new DOMException('denied', 'SecurityError') } }) })
  await open(page)
  await expect(page.getByRole('dialog')).toContainText('only be saved for this visit')
  await press(page, 'All right')
  await ready(page)
  await freeTiles(page).first().click()
  await expect(page.locator('.tile.shelved')).toHaveCount(1)
})

test('a rejected save lock does not block the next move or write without a lock', async ({ page }) => {
  await openLevel(page, at(12))
  const before = await saved(page)
  await page.evaluate(() => {
    const locks = navigator.locks
    Object.defineProperty(locks, 'request', { configurable: true, value: () => {
      Reflect.deleteProperty(locks, 'request')
      return Promise.reject(new DOMException('denied', 'SecurityError'))
    } })
  })
  await freeTiles(page).first().click()
  await expect(page.getByRole('dialog')).toContainText('Could not save')
  expect(await saved(page)).toEqual(before)
  await press(page, 'All right')
  await freeTiles(page).first().click()
  expect((await saved(page)).game?.pile.shelf).toHaveLength(2)
})

test('a failed reset keeps the current island and explains the storage failure', async ({ page }) => {
  await open(page, './', at(12))
  await page.evaluate(() => { Storage.prototype.setItem = () => { throw new DOMException('full', 'QuotaExceededError') } })
  await press(page, 'Settings')
  await press(page, 'Start over')
  await press(page, 'Erase and start over')
  await expect(page.getByRole('dialog')).toContainText('only be saved for this visit')
  await press(page, 'All right')
  await enter(page)
  await expect(page.locator('.level-title')).toContainText('Level 12')
  expect((await saved(page)).level).toBe(12)
})

test('a full disk is reported and play goes on', async ({ page }) => {
  await openLevel(page, at(12))
  await page.evaluate(() => { Storage.prototype.setItem = () => { throw new DOMException('full', 'QuotaExceededError') } })
  await freeTiles(page).first().click()
  await expect(page.getByRole('dialog')).toContainText('only be saved for this visit')
  await press(page, 'All right')
  await press(page, /^Undo/)
  await expect(page.locator('.tile.shelved')).toHaveCount(0)
})

test('a damaged save falls back to the backup, a newer one is left alone', async ({ page }) => {
  await open(page)
  await stocked(page)
  await page.evaluate(([key, backup, good]) => { localStorage.setItem(key!, '{broken'); localStorage.setItem(backup!, good!) }, [SAVE_KEY, BACKUP_KEY, JSON.stringify(at(8))])
  await page.reload()
  await expect(page.getByRole('dialog')).toContainText('Your island was restored')
  await press(page, 'All right')
  await expect(page.locator('.play')).toHaveText('Play level 8Workshop')
  await stocked(page)
  const future = JSON.stringify({ ...at(8), version: 99 })
  await page.evaluate(([key, text]) => localStorage.setItem(key!, text!), [SAVE_KEY, future])
  await page.reload()
  await expect(page.getByRole('dialog')).toContainText('Saved by a newer version')
  await press(page, 'All right')
  await ready(page)
  await freeTiles(page).first().click()
  expect(await page.evaluate((key) => localStorage.getItem(key), SAVE_KEY)).toBe(future)
})

test('Gullberry Cove resumes the same move after the rename', async ({ page }) => {
  const { progress } = almostLost(12, { coins: 515 })
  await page.addInitScript((text) => localStorage.setItem('finnvek.patchworkIsland.save.v2', text), JSON.stringify(progress))
  await open(page)
  await expect(page).toHaveTitle('Gullberry Cove')
  await enter(page)
  expect(await saved(page)).toMatchObject({ level: 12, coins: 515, game: progress.game })
  await press(page, /^Undo/)
  const latest = await saved(page)
  expect(latest.game!.pile.lying).toHaveLength(progress.game!.pile.lying.length + 1)
  await page.reload()
  await enter(page)
  expect((await saved(page)).game).toEqual(latest.game)
})

test('progress from the trial of this game is taken over', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('patchwork-island-trial', JSON.stringify({ version: 2, level: 14, coins: 515, helpers: { undo: 2, magnet: 5, shuffle: 0 }, treats: ['rope-coil'], muted: true, day: '9999-12-31', days: 3 })))
  await open(page)
  await expect(page.locator('.play')).toHaveText('Play level 14Café')
  await expect(page.locator('.purse')).toHaveText('515')
  await enter(page)
  expect(await saved(page)).toMatchObject({ level: 14, coins: 515, helpers: { undo: 2, magnet: 5, shuffle: 0 }, treats: ['rope-coil'], settings: { muted: true } })
})

test('closing a page while another save owns the lock cannot replace that save', async ({ page }) => {
  await openLevel(page, at(12))
  const before = await saved(page)
  const during = await freeTiles(page).first().evaluate((tile: HTMLElement, key) =>
    navigator.locks.request(key, () => {
      tile.click()
      window.dispatchEvent(new PageTransitionEvent('pagehide'))
      const current = JSON.parse(localStorage.getItem(key)!)
      localStorage.setItem(key, JSON.stringify({ ...current, revision: current.revision + 1, coins: 515 }))
      return current
    }), SAVE_KEY)
  expect(during).toEqual(before)
  await expect(page.getByRole('dialog')).toContainText('Continued in another window')
  await stocked(page)
  await page.reload()
  await expect(page.locator('.home .purse')).toHaveText('515')
})

test('two windows never overwrite newer progress', async ({ page, context }) => {
  await openLevel(page, at(12))
  const second = await context.newPage()
  await open(second)
  await enter(second)
  await freeTiles(second).first().click()
  await expect(second.locator('.tile.shelved')).toHaveCount(1)
  const newest = await saved(second)
  await freeTiles(page).last().click()
  await expect(page.getByRole('dialog')).toContainText('Continued in another window')
  expect(await saved(page)).toEqual(newest)
  await press(page, 'Go on from it here')
  await expect(page.locator('.play')).toContainText('level 12')
})

test('a slow connection shows the logo and loading text and then the game', async ({ page }) => {
  await page.route('**/art/**', async (route) => { await new Promise((r) => setTimeout(r, 400)); await route.continue() })
  await page.goto('./', { waitUntil: 'commit' })
  await expect(page.locator('#loading')).toBeVisible()
  await expect(page.getByRole('img', { name: 'Gullberry Cove' })).toBeVisible()
  await expect(page.locator('#loading')).toHaveText('Rowing to the island')
  await ready(page)
  await expect(page.locator('#loading')).toHaveCount(0)
})

test('the map and shop show their sprites while the neighbour sheet is pending', async ({ page }) => {
  await page.route('**/art/neighbours.webp', () => { /* Keep this sheet pending until teardown. */ })
  await open(page)
  await ready(page)
  await press(page, 'To the island')
  await expect(page.locator('.chart-button .painted')).toHaveCSS('background-image', /tools\.webp/)
  await press(page, /^Shop/)
  await expect(page.getByRole('button', { name: /^Rope coil/ }).locator('.sprite')).toHaveCSS('background-image', /blob:/)
})

test('the map and the guide reuse the island pictures without another download', async ({ page }) => {
  const requests: string[] = []
  page.on('request', (r) => { if (/\/(neighbours|voyage|island-sprites)\.webp$/.test(r.url())) requests.push(r.url().split('/').pop()!) })
  await open(page, './', at(11))
  await stocked(page)
  await press(page, 'Sea chart')
  await expect(page.locator('.sea .sprite').first()).toHaveCSS('background-image', /blob:/)
  expect(requests.sort()).toEqual(['island-sprites.webp', 'neighbours.webp', 'voyage.webp'])
})

test('rotating on the island leaves the hidden tiles alone and returning lays them out', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await openLevel(page, at(21))
  await press(page, 'To the island')
  const tiles = page.locator('.tile')
  const positions = () => tiles.evaluateAll((items) => items.map((item) => (item as HTMLElement).style.transform))
  const before = await positions()
  expect(before.length).toBeGreaterThan(0)
  await page.setViewportSize({ width: 390, height: 844 })
  await page.evaluate(() => new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))))
  expect(await positions()).toEqual(before)
  await enter(page)
  expect(await positions()).not.toEqual(before)
  await freeTiles(page).first().click()
  await expect(page.locator('.shelved')).toHaveCount(1)
})

test('a new album page starts at the top in landscape', async ({ page }) => {
  await page.setViewportSize({ width: 568, height: 320 })
  const progress = at(120)
  progress.settings.largeText = true
  await open(page, './', progress)
  await press(page, 'Finds')
  await press(page, 'Animals')
  const album = page.locator('.specimens')
  await album.evaluate((e) => { e.scrollTop = e.scrollHeight })
  expect(await album.evaluate((e) => e.scrollTop)).toBeGreaterThan(0)
  await press(page, 'Next page')
  await expect(album).toHaveJSProperty('scrollTop', 0)
})

test.describe('when the connection breaks', () => {
  test.use({ breaks: true })
  test('a failed sound request retries only the missing clip', async ({ page }) => {
    let wood = 0, shore = 0
    await page.route('**/sound/wood.mp3', route => ++wood === 1 ? route.abort() : route.continue())
    await page.route('**/sound/shore.mp3', route => { shore++; return route.continue() })
    await open(page, './', at(11))
    await enter(page)
    await expect.poll(() => wood).toBe(2)
    expect(shore).toBe(1)
  })

  test('island music retries a failed load without another gesture', async ({ page }) => {
    let attempts = 0
    await page.route('**/sound/harbour.mp3', route => ++attempts === 1 ? route.abort() : route.continue())
    await open(page, './', at(17))
    await press(page, 'Settings')
    await expect.poll(() => attempts).toBe(2)
  })

  test('a closed album stops retrying its missing pictures', async ({ page }) => {
    await page.clock.install()
    // Keep the background queue away from the album faces.
    await page.route('**/art/rose.webp', () => { /* Pending until the page closes. */ })
    let attempts = 0
    await page.route('**/art/finds/spade.webp', (route) => ++attempts <= 2 ? route.abort() : route.continue())
    // The island gets the faces of the next pile ready. This saved pile has no spade.
    await open(page, './', { ...at(4), game: fiveSets(4) })
    await press(page, 'Finds')
    await press(page, 'Next page')
    await expect.poll(() => attempts).toBe(1)
    await press(page, 'Close')
    await page.clock.fastForward(1400)
    expect(attempts).toBe(1)
    await press(page, 'Finds')
    await press(page, 'Next page')
    await expect.poll(() => attempts).toBe(3)
    await expect.poll(() => blankPictures(page)).toEqual([])
  })

  test('one missing island does not block the rest and is retried after the other pictures', async ({ page }) => {
    let attempts = 0
    const pictures = new Set<string>()
    page.on('request', (r) => { if (r.url().includes('/art/finds/')) pictures.add(r.url()) })
    await page.route('**/art/rose.webp', (route) => {
      attempts++
      return pictures.size < FINDS.length * 2 ? route.abort() : route.continue()
    })
    await open(page, './', at(11))
    await stocked(page)
    expect(pictures.size).toBe(FINDS.length * 2)
    expect(attempts).toBe(2)
    await page.route(/^https?:/, (route) => route.abort())
    await press(page, 'Sea chart')
    await press(page, /Wild Rose Rock/)
    await expect(page.locator('.waters')).toHaveAttribute('src', /^blob:/)
  })

  test('a broken face is fetched again before the first pick', async ({ page }) => {
    let first = '', requests = 0
    await page.route('**/art/finds/*.webp', (route) => {
      const url = route.request().url()
      if (!first) first = url
      if (url === first && ++requests === 1) return route.fulfill({ contentType: 'image/webp', body: 'broken' })
      return route.continue()
    })
    await open(page)
    await ready(page)
    expect(requests).toBe(2)
    expect(await blankPictures(page)).toEqual([])
  })

  test('play goes on with every picture, into the next season too', async ({ page }) => {
    await open(page, './', at(10))
    await stocked(page)
    // Only the connection breaks, not the copies in memory (blob:).
    await page.route(/^https?:/, (route) => route.abort())
    await enter(page)
    expect(await blankPictures(page)).toEqual([])
    await playLevel(page, { tapped: async () => expect(await blankPictures(page)).toEqual([]) })
    await goOn(page)
    expect(await blankPictures(page)).toEqual([])
  })

  test('shuffle keeps all the pictures in memory without a connection', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await openLevel(page, at(12))
    await page.route(/^https?:/, (route) => route.abort())
    await press(page, /^Shuffle/)
    expect((await saved(page)).helpers.shuffle).toBe(0)
    const pictures = page.locator('.tile .face > img:first-child')
    await expect(pictures).toHaveCount(60)
    await expect.poll(() => pictures.evaluateAll((images) =>
      images.every((image) => image instanceof HTMLImageElement && image.src.startsWith('blob:') && image.naturalWidth > 0))).toBe(true)
  })

  test('a level waits for its pictures and says so', async ({ page }) => {
    await page.route('**/art/finds/**', (route) => route.abort())
    await open(page, './', at(16))
    await page.locator('.home .play').click()
    await expect(page.locator('.waiting')).toBeVisible()
    await expect(page.locator('.home-screen')).toHaveJSProperty('inert', true)
    await expect(page.locator('.tile')).toHaveCount(0)
    await page.unroute('**/art/finds/**')
    await ready(page)
    await expect(page.locator('.waiting')).toHaveCount(0)
    expect(await blankPictures(page)).toEqual([])
  })
})

test('a level that is still being made says so', async ({ page }) => {
  // The worker never answers, as on a very slow phone.
  await page.addInitScript(() => { Worker.prototype.postMessage = () => undefined })
  await open(page, './', at(24))
  await page.locator('.home .play').click()
  await expect(page.locator('.waiting')).toHaveText('Packing the next box of finds')
})

test('going home clears the packing sign even while a retry is still being made', async ({ page }) => {
  await page.addInitScript(() => { Worker.prototype.postMessage = () => undefined })
  const { progress, last } = almostLost(9)
  await openLevel(page, progress)
  await tapTile(page, last)
  await press(page, 'Try again')
  await expect(page.locator('.waiting')).toBeVisible()
  await press(page, 'To the island')
  await expect(page.locator('.home .play')).toBeVisible()
  await expect(page.locator('.waiting')).toHaveCount(0)
})

test('turning the screen keeps the level', async ({ page }) => {
  const { progress, last } = almostLost(12)
  await openLevel(page, progress)
  await page.setViewportSize({ width: 390, height: 844 })
  await expect(page.locator('.table')).toHaveCSS('width', '390px')
  // The table follows the viewport before ResizeObserver repositions the tiles.
  const tile = page.locator(`.tile[data-id="${last}"]`)
  await expect.poll(() => tile.evaluate((e) => e.getBoundingClientRect().right)).toBeLessThanOrEqual(390)
  await tapTile(page, last)
  await expect(page.locator('.end-card')).toBeVisible()
})

test('a muted start fetches no audio until unmuted and loads each clip only once', async ({ page }) => {
  // Without Web Audio the game intentionally never requests recordings.
  test.skip(await page.evaluate(() => !('AudioContext' in window)), 'WebKit for Windows has no Web Audio')
  const progress = at(11)
  progress.settings.muted = true
  const clips: string[] = []
  page.on('request', (r) => { if (r.url().endsWith('.mp3')) clips.push(r.url().split('/').pop()!) })
  await open(page, './', progress)
  await press(page, /^Logbook/)
  await press(page, 'Close')
  await stocked(page)
  await enter(page)
  expect(clips).toEqual([])
  await press(page, 'Turn sound on')
  await expect.poll(() => clips.length).toBe(12)
  expect(clips).toEqual(expect.arrayContaining(['shore.mp3', 'cove.mp3', 'wood.mp3']))
  await press(page, 'Turn sound off')
  await press(page, 'Turn sound on')
  await page.waitForLoadState('networkidle')
  expect(new Set(clips).size).toBe(12)
  expect(clips).toHaveLength(12)
})

async function soundMeter(page: import('@playwright/test').Page) {
  // The clipping test needs an actual Web Audio output node.
  test.skip(await page.evaluate(() => !('AudioContext' in window)), 'WebKit for Windows has no Web Audio')
  await page.addInitScript(() => {
    const connect = AudioNode.prototype.connect as (this: AudioNode, ...a: unknown[]) => unknown
    AudioNode.prototype.connect = function (this: AudioNode, ...a: unknown[]) {
      if (a[0] instanceof AudioDestinationNode) {
        const meter = new AnalyserNode(this.context, { fftSize: 8192 })
        connect.call(this, meter)
        Object.assign(window, { meter })
      }
      return connect.call(this, ...a)
    } as never
  })
  const peak = (duration = 0): Promise<number> => page.evaluate(async (ms) => {
    const end = performance.now() + ms
    const data = new Float32Array(8192)
    let loudest = 0
    for (;;) {
      const { meter } = window as unknown as { meter?: AnalyserNode }
      if (meter?.context.state === 'running') {
        meter.getFloatTimeDomainData(data)
        for (const sample of data) loudest = Math.max(loudest, Math.abs(sample))
      }
      if (performance.now() >= end) return loudest
      await new Promise(requestAnimationFrame)
    }
  }, duration)
  return peak
}

test.describe('Pinewood touch controls', () => {
  test.use({ hasTouch: true, viewport: { width: 856, height: 384 } })

  test('the first mill tap plays its recording without pressing the new button', async ({ page }) => {
    const peak = await soundMeter(page)
    const progress = at(141)
    Object.assign(progress.settings, { music: 0, ambience: 0, effects: 1, muted: false, tips: false, reduceMotion: 'on' })
    let release!: () => void
    const hold = new Promise<void>(resolve => { release = resolve })
    await page.route('**/sound/waterwheel.mp3', async route => { await hold; await route.continue() })
    await open(page, './', progress)
    const before = await saved(page)
    await page.touchscreen.tap(163, 202)
    release()
    await expect(page.locator('.bubble-button')).toHaveText('Next level here')
    expect(await peak(1500)).toBeGreaterThan(0.01)
    expect((await saved(page)).place).toBe(before.place)
    await page.locator('.bubble-button').tap()
    expect((await saved(page)).place).toBe(1)
  })
})

test('the effects slider previews sound inside settings and respects mute', async ({ page }) => {
  const peak = await soundMeter(page)
  const progress = at(74)
  Object.assign(progress.settings, { music: 0, ambience: 0, effects: 0.6, muted: false })
  await open(page, './', progress)
  await press(page, 'Settings')
  const slider = page.getByRole('slider', { name: 'Effects' })
  await slider.press('ArrowRight')
  expect(await peak(650)).toBeGreaterThan(0.01)
  await expect.poll(peak).toBeLessThan(0.0002)
  await slider.press('Home')
  await expect(slider).toHaveValue('0')
  expect(await peak(650)).toBeLessThan(0.0002)
  await slider.press('End')
  expect(await peak(650)).toBeGreaterThan(0.01)
  await page.getByRole('switch', { name: 'Sound', exact: true }).uncheck()
  await expect.poll(peak).toBeLessThan(0.0002)
  await slider.press('ArrowLeft')
  expect(await peak(650)).toBeLessThan(0.0002)
})

test('sound starts with the first tap, stays below clipping, and mute silences it', async ({ page }) => {
  const peak = await soundMeter(page)
  await open(page)
  expect(await peak()).toBe(0)
  await ready(page)
  await freeTiles(page).first().click()
  const loudest = await peak(1200)
  expect(loudest).toBeGreaterThan(0.01)
  expect(loudest).toBeLessThan(0.98)
  await expect.poll(peak).toBeGreaterThan(0.0005)
  await press(page, 'Turn sound off')
  await expect.poll(peak, { timeout: 8000 }).toBeLessThan(0.0002)
})
