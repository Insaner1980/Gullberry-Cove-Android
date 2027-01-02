import type { Page } from '@playwright/test'
import { almostLost, almostWon, at, enter, expect, open, openLevel, press, ready, saved, stocked, tapTile, test } from './driver.ts'

async function connect(page: Page, status = 'free', reward = 'granted'): Promise<void> {
  await page.addInitScript(({ status, reward }) => {
    window.Cove = { postMessage(data) {
      const { action, id } = JSON.parse(data)
      const reply = (msg: object) => this.onmessage?.({ data: JSON.stringify(msg) })
      if (action === 'ready') reply({ status, price: '4,99 €', privacy: true, ready: true })
      if (action === 'show') {
        if (reward === 'late') return
        reply({ id, reward: 'started' })
        reply({ id, reward })
        reply({ id, reward: 'granted' })
      }
    } }
  }, { status, reward })
}
const send = (page: Page, msg: object) => page.evaluate((data) => window.Cove!.onmessage!({ data }), JSON.stringify(msg))
async function fill(page: Page, level: number, rescues = 0, coins = 0) {
  const { progress, last } = almostLost(level, { coins, rescues })
  await openLevel(page, progress)
  await tapTile(page, last)
  await expect(page.locator('.end-card')).toBeVisible()
}
const ad = 'Watch an ad to put three back'

test('all three rescue choices fit above the shelf when the board rotates', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.setViewportSize({ width: 320, height: 568 })
  await connect(page)
  await fill(page, 11, 0, 200)
  const card = page.locator('.end-card')
  await expect(card.getByRole('button')).toHaveCount(3)
  for (const [width, height] of [[320, 568], [568, 320]] as const) {
    await page.setViewportSize({ width, height })
    await expect.poll(() => card.evaluate(e => {
      const rect = e.getBoundingClientRect()
      const board = document.querySelector('.board')!.getBoundingClientRect()
      const shelf = document.querySelector('.tray-shelf')!.getBoundingClientRect()
      return rect.left >= board.left && rect.right <= board.right && rect.top >= 0 && rect.bottom < shelf.top &&
        e.scrollHeight <= e.clientHeight + 1 && e.scrollWidth <= e.clientWidth + 1
    })).toBe(true)
  }
})

test.describe('on a phone', () => {
  test.use({ isMobile: true, hasTouch: true })

  for (const [what, zoomed, largeText] of [['normal', false, false], ['larger', false, true], ['doubled', true, false]] as const) {
    test(`no rescue choice is cut off between the safe edges of Android with ${what} text`, async ({ page }) => {
      await page.emulateMedia({ reducedMotion: 'reduce' })
      await connect(page)
      const { progress, last } = almostLost(11, { coins: 200 })
      progress.settings.largeText = largeText
      await openLevel(page, progress)
      if (zoomed) await page.addStyleTag({ content: ':root { -webkit-text-size-adjust: 200% !important; }' })
      await tapTile(page, last)
      const card = page.locator('.end-card')
      // Only a mobile browser follows the text zoom of the system.
      await expect(page.locator('html')).toHaveCSS('font-size', { normal: '16px', larger: '19px', doubled: '32px' }[what])
      for (const [width, height, edges] of [[384, 785, '--safe-t: 23px; --safe-b: 48px'], [713, 320, '--safe-t: 24px; --safe-l: 23px; --safe-r: 48px'], [320, 713, '--safe-t: 35px; --safe-b: 48px'], [320, 568, '--safe-t: 35px; --safe-b: 48px']] as const) {
        await page.addStyleTag({ content: `:root { --safe-t: 0px; --safe-r: 0px; --safe-b: 0px; --safe-l: 0px; ${edges}; }` })
        await page.setViewportSize({ width, height })
        // The ad can go and come back while the card is open.
        for (const [ready, choices] of [[true, 3], [false, 2], [true, 3]] as const) {
          await send(page, { status: 'free', ready })
          await expect(card.getByRole('button')).toHaveCount(choices)
          await expect.poll(() => card.evaluate((e) => e.scrollHeight - e.clientHeight), `${width}x${height}, ${choices} choices`).toBeLessThanOrEqual(1)
          for (const button of await card.getByRole('button').all()) await expect(button).toBeInViewport({ ratio: 1 })
          // The heading stays on the paper, below its edge.
          expect(await card.evaluate((e) => {
            const words = document.createRange(); words.selectNodeContents(e.querySelector('h2')!)
            return words.getBoundingClientRect().top - e.getBoundingClientRect().top - parseFloat(getComputedStyle(e, '::before').top)
          })).toBeGreaterThan(5)
        }
      }
    })
  }
})

test('level 10 keeps its free rescue', async ({ page }) => {
  await connect(page)
  await fill(page, 10)
  await expect(page.getByText(ad)).toBeHidden()
  await press(page, 'Put three back for free')
  expect((await saved(page)).game!.rescues).toBe(1)
})

test('the shop opens Premium before checkout and reflects the welcome balance', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 })
  await connect(page)
  await open(page, './', at(11, { coins: 15 }))
  await press(page, /^Shop/)
  await press(page, 'Golden Sail Included with Premium')
  await expect(page.getByText('Get Premium for 4,99 €')).toBeEnabled()
  await send(page, { status: 'owned' })
  await expect(page.getByText(/Premium active/)).toBeVisible()
  await page.evaluate(() => window.coveBack!())
  await expect(page.locator('.wallet')).toHaveText('515')
})

test('an open shop preview uses the new balance when ownership arrives', async ({ page }) => {
  await connect(page, 'checking')
  await open(page, './', at(13, { coins: 0 }))
  await press(page, /^Shop/)
  await press(page, /^Rope coil/)
  const buy = page.getByRole('button', { name: 'Buy for 120 coins' })
  await expect(buy).toBeDisabled()
  await send(page, { status: 'owned' })
  await expect(page.locator('.wallet')).toHaveText('500')
  await expect(buy).toBeEnabled()
  await buy.click()
  expect(await saved(page)).toMatchObject({ coins: 380, treats: ['rope-coil'] })
})

test('first ten levels never offer an ad, even after the free rescue', async ({ page }) => {
  await connect(page)
  await fill(page, 10, 1, 100)
  await expect(page.getByText(ad)).toBeHidden()
  await press(page, 'Put three back')
  await expect(page.locator('.tile.shelved')).toHaveCount(4)
  expect(await saved(page)).toMatchObject({ coins: 0, game: { rescues: 2, helped: true } })
})

test('level 11 reward survives reload', async ({ page }) => {
  await connect(page)
  await fill(page, 11)
  await press(page, ad)
  await expect(page.locator('.tile.shelved')).toHaveCount(4)
  await stocked(page)
  await page.reload()
  await enter(page)
  expect((await saved(page)).game!.rescues).toBe(1)
})

test('later rescues cost coins, even for owners', async ({ page }) => {
  await connect(page)
  await fill(page, 11, 1, 200)
  await send(page, { status: 'owned' })
  await expect.poll(async () => (await saved(page)).coins).toBe(700)
  await expect(page.getByText(ad)).toBeHidden()
  await press(page, 'Put three back')
  expect(await saved(page)).toMatchObject({ coins: 595, game: { rescues: 2 } })
})

test('a late welcome gift enables paid helpers before the next pick', async ({ page }) => {
  await connect(page, 'checking')
  await openLevel(page, at(11, { coins: 0, helpers: { undo: 0, magnet: 0, shuffle: 0 } }))
  const shuffle = page.getByRole('button', { name: 'Shuffle, costs 50 coins' })
  await expect(shuffle).toBeDisabled()
  await send(page, { status: 'owned' })
  await expect(shuffle).toBeEnabled()
  await shuffle.click()
  expect((await saved(page)).coins).toBe(450)
})

test('a late welcome gift can pay for a second rescue on the open shelf', async ({ page }) => {
  await connect(page, 'checking')
  await fill(page, 11, 1)
  await expect(page.getByText('Put three back', { exact: true })).toBeHidden()
  await send(page, { status: 'owned' })
  await expect(page.getByText('Put three back', { exact: true })).toBeVisible()
  await press(page, 'Put three back')
  expect(await saved(page)).toMatchObject({ coins: 395, game: { rescues: 2 } })
})

test('a skip cannot spend coins or grant a late reward', async ({ page }) => {
  await connect(page, 'free', 'declined')
  await fill(page, 11, 0, 5)
  await press(page, ad)
  await expect(page.getByText('Try again for free')).toBeEnabled()
  expect(await saved(page)).toMatchObject({ coins: 5, game: { rescues: 0 } })
  await press(page, 'Put three back')
  expect(await saved(page)).toMatchObject({ coins: 0, game: { rescues: 1 } })
})

test('retry resets the count', async ({ page }) => {
  await connect(page)
  await fill(page, 11, 1)
  await press(page, 'Try again')
  await ready(page)
  expect((await saved(page)).game!.rescues).toBe(0)
})

test('owner changes update only the choices, leaving focus on retry', async ({ page }) => {
  await connect(page, 'checking')
  await fill(page, 11, 0, 10)
  const retry = page.getByRole('button', { name: 'Try again for free' })
  await retry.focus()
  await send(page, { status: 'free', ready: true })
  await expect(page.getByText(ad)).toBeVisible()
  await send(page, { status: 'owned', ready: true })
  await expect(retry).toBeFocused()
  await expect(page.getByText(ad)).toBeHidden()
  await expect(page.locator('.end-card .goods')).toBeHidden()
  await expect.poll(async () => (await saved(page)).coins).toBe(510)
  await press(page, 'Put three back for free')
  expect(await saved(page)).toMatchObject({ coins: 510, game: { rescues: 1, helped: true } })
})

test('returning to the same full board ignores an earlier request', async ({ page }) => {
  await connect(page, 'free', 'late')
  await fill(page, 11)
  await press(page, ad)
  await press(page, 'To the island')
  await page.locator('.home .play').click()
  await expect(page.locator('.end-card')).toBeVisible()
  await send(page, { id: 1, reward: 'granted' })
  expect((await saved(page)).game!.rescues).toBe(0)
  await expect(page.getByText('Try again for free')).toBeVisible()
})

test('missing bridge keeps the island available and explains unavailable services', async ({ page }) => {
  await open(page, './', at(11))
  await press(page, 'Settings')
  await expect(page.getByText(/Purchases and ads are unavailable/)).toBeVisible()
  await expect(page.getByRole('link', { name: 'Privacy Policy' })).toHaveAttribute('href', 'https://finnvek.com/privacy/gullberry-cove/')
  await expect(page.getByRole('button', { name: 'Get Premium' })).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Restore purchase' })).toHaveCount(0)
  await press(page, 'Close')
  await press(page, 'Sea chart')
  await press(page, 'Postcards')
  await expect(page.getByRole('button', { name: 'Fit whole picture' })).toBeVisible()
  await expect(page.getByRole('button', { name: /^(Save|Share) photo$/ })).toHaveCount(0)
})

test('Back dismisses the daily present without claiming it or leaving the island', async ({ page }) => {
  await open(page, './', at(4, { day: '' }))
  await expect(page.getByText('Open the present')).toBeVisible()
  expect(await page.evaluate(() => window.coveBack!())).toBe(true)
  await expect(page.locator('.end-card')).toHaveCount(0)
  expect((await saved(page)).days).toBe(0)
  expect(await page.evaluate(() => window.coveBack!())).toBe(false)
})

test('daily challenge never offers an ad or owner rescue', async ({ page }) => {
  await connect(page)
  const { progress, last } = almostLost(9, { rescues: 1 })
  progress.daily = { day: new Date().toISOString().slice(0, 10), game: progress.game, best: 0 }
  progress.game = null
  await open(page, './', progress)
  await press(page, /^Logbook/)
  await press(page, /^Daily$/)
  await press(page, 'Continue challenge')
  await ready(page)
  await tapTile(page, last)
  await expect(page.locator('.end-card')).toBeVisible()
  await expect(page.getByText(ad)).toBeHidden()
  await send(page, { status: 'owned' })
  await expect(page.getByRole('button', { name: /Put three/ })).toHaveCount(0)
})

test('price, pending payment, restore and system back at narrow width', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 })
  await connect(page)
  await open(page, './', at(11))
  await press(page, 'Settings')
  await page.getByRole('switch', { name: 'Larger text' }).check()
  await expect(page.getByText('Get Premium for 4,99 €')).toBeVisible()
  await expect(page.getByText('Privacy options')).toBeVisible()
  await send(page, { status: 'free' })
  await expect(page.getByText(/Price unavailable/)).toBeVisible()
  await expect(page.getByText(/Remove all ads with one payment/)).toBeVisible()
  await expect(page.getByRole('button', { name: 'Get Premium' })).toBeDisabled()
  await send(page, { status: 'pending' })
  await expect(page.getByText(/Payment pending/)).toBeVisible()
  await expect(page.getByRole('button', { name: 'Get Premium' })).toBeDisabled()
  await press(page, 'Restore purchase')
  await send(page, { status: 'owned' })
  await expect(page.getByText(/Premium active/)).toBeVisible()
  await expect(page.getByRole('button', { name: 'Get Premium' })).toHaveCount(0)
  await expect(page.getByRole('link', { name: 'Privacy Policy' })).toBeVisible()
  await send(page, { paused: true })
  await expect(page.locator('#game')).toHaveJSProperty('inert', true)
  await send(page, { paused: false })
  expect(await page.evaluate(() => window.coveBack!())).toBe(true)
  await expect(page.locator('dialog')).toHaveCount(0)
  expect(await page.evaluate(() => window.coveBack!())).toBe(false)
})

test('Premium gives an extra early rescue and grants coins once, even after reset', async ({ page }) => {
  await connect(page)
  await fill(page, 10, 1, 8)
  const owner = { status: 'owned', ready: true }
  await send(page, owner)
  await send(page, owner)
  await press(page, 'Put three back for free')
  expect(await saved(page)).toMatchObject({ coins: 508, game: { rescues: 2 } })
  await page.reload()
  await page.locator('.home .play').waitFor()
  await send(page, owner)
  expect((await saved(page)).coins).toBe(508)
  await press(page, 'Settings')
  await press(page, 'Start over')
  await press(page, 'Erase and start over')
  await expect(page.locator('.level-title')).toContainText('Level 1')
  await send(page, owner)
  expect((await saved(page)).coins).toBe(0)
})

test('restoring on a new save grants one gift even across ownership changes', async ({ page }) => {
  await connect(page, 'pending')
  await open(page, './', at(11, { coins: 25 }))
  await send(page, { status: 'unavailable' })
  expect((await saved(page)).coins).toBe(25)
  await send(page, { status: 'owned' })
  await expect.poll(async () => (await saved(page)).coins).toBe(525)
  await send(page, { status: 'free', price: '4,99 €' })
  await press(page, 'Settings')
  await expect(page.getByText('Get Premium for 4,99 €')).toBeEnabled()
  await send(page, { status: 'owned' })
  await expect(page.getByText(/Premium active/)).toBeVisible()
  expect((await saved(page)).coins).toBe(525)
})

test('interstitial waits for the next level button and dismissal', async ({ page }) => {
  await page.addInitScript(() => {
    window.Cove = { postMessage(data) {
      const { action, level } = JSON.parse(data)
      if (action === 'ready' || (action === 'won' && level === 16)) {
        this.onmessage?.({ data: JSON.stringify({ status: 'free', breakReady: action === 'won' }) })
      }
      if (action === 'break') document.body.dataset['break'] = 'started'
    } }
  })
  const { progress, last } = almostWon(16)
  await openLevel(page, progress)
  await tapTile(page, last)
  const next = page.locator('.place-choice, .end-card .primary').first()
  await expect(next).toBeVisible()
  expect(await page.locator('body').getAttribute('data-break')).toBeNull()
  if (await page.getByText('Continue', { exact: true }).isVisible()) await press(page, 'Continue')
  await next.click()
  await expect(page.locator('body')).toHaveAttribute('data-break', 'started')
  await expect(page.locator('.level-title')).toContainText('Level 16')
  await send(page, { id: 1, reward: 'dismissed' })
  await expect(page.locator('.level-title')).toContainText('Level 17')
})

test.describe('Android text zoom', () => {
  test.use({ isMobile: true, hasTouch: true, viewport: { width: 320, height: 713 }, reducedMotion: 'reduce' })

  test('large text grows without splitting tabs or hiding prices', async ({ page }) => {
    await connect(page)
    await open(page, './', at(74, { coins: 135 }))
    await page.evaluate(() => document.fonts.ready)
    const size = () => page.locator('.home .play b').evaluate(e => parseFloat(getComputedStyle(e).fontSize))
    const normal = await size()
    // Mobile Chromium adjusts fixed and viewport-based font sizes like WebView text zoom.
    await page.addStyleTag({ content: 'html { -webkit-text-size-adjust: 200% !important }' })
    await expect(page.locator('html')).toHaveClass(/zoomed/)
    expect(await size()).toBeGreaterThan(normal)
    await press(page, 'Finds')
    await press(page, 'Animals')
    await expect(page.locator('.album-pages b')).toHaveText('Page 1 of 2')
    expect(await page.locator('.book-pages button').evaluateAll(tabs => tabs.every(button => {
      const range = document.createRange()
      range.selectNodeContents(button)
      return range.getClientRects().length === 1
    }))).toBe(true)
    await press(page, 'Close')
    await press(page, 'Shop')
    for (const [width, height] of [[320, 713], [713, 320]] as const) {
      await page.setViewportSize({ width, height })
      await expect.poll(() => page.locator('.stock').evaluate(stock =>
        stock.scrollWidth <= stock.clientWidth + 1 && [...stock.querySelectorAll('b,small')].every(item =>
          item.scrollWidth <= item.clientWidth + 1))).toBe(true)
      await expect(page.locator('.sheet-actions .primary')).toBeInViewport({ ratio: 1 })
    }
  })

  test('the guide controls and gull counter fit on a short landscape screen', async ({ page }) => {
    await connect(page)
    const progress = at(74)
    progress.settings.tips = false
    progress.settings.largeText = true
    await open(page, './', progress)
    await page.addStyleTag({ content: ':root { -webkit-text-size-adjust: 200% !important; --safe-t: 24px; --safe-l: 23px; --safe-r: 48px }' })
    await expect(page.locator('html')).toHaveClass(/zoomed/)
    await press(page, 'Island Guide')
    await press(page, 'Voyages')
    for (const [width, height] of [[856, 384], [713, 320]] as const) {
      await page.setViewportSize({ width, height })
      await expect(page.locator('.guide-buttons')).toBeInViewport({ ratio: 1 })
      await expect(page.locator('.lesson-links')).toBeInViewport({ ratio: 1 })
    }
    await press(page, 'Close guide')
    await enter(page)
    const count = page.locator('.gull b')
    await expect(count).toHaveText('Gull flies in 10 sets')
    expect(await count.evaluate(e => {
      const text = document.createRange()
      text.selectNodeContents(e)
      return text.getClientRects().length
    })).toBeLessThanOrEqual(2)
  })

  test('the Cove present and both Pinewood choices fit without scrolling', async ({ page }) => {
    await connect(page)
    const { progress, last } = almostWon(100)
    progress.settings.tips = false
    progress.settings.largeText = true
    await open(page, './', progress)
    await page.addStyleTag({ content: ':root { -webkit-text-size-adjust: 200% !important; --safe-t: 35px; --safe-b: 48px }' })
    await expect(page.locator('html')).toHaveClass(/zoomed/)
    await enter(page)
    await tapTile(page, last)
    await press(page, 'Open the present')
    const puffin = page.getByText('Atlantic puffin', { exact: true })
    await expect(puffin).toBeInViewport({ ratio: 1 })
    await page.setViewportSize({ width: 713, height: 320 })
    await page.addStyleTag({ content: ':root { --safe-t: 24px; --safe-l: 23px; --safe-r: 48px; --safe-b: 0px }' })
    await expect(puffin).toBeInViewport({ ratio: 1 })
    await press(page, 'Continue')
    await expect(page.locator('.departure')).toBeInViewport({ ratio: 1 })
    await expect(page.locator('.place-choices')).toBeInViewport({ ratio: 1 })
    await expect(page.locator('.departure p').last()).toBeInViewport({ ratio: 1 })
  })

  test('the win shows both the new find and the distance to the present', async ({ page }) => {
    await connect(page)
    const { progress, last } = almostWon(101)
    progress.settings.tips = false
    await open(page, './', progress)
    await page.addStyleTag({ content: 'html { -webkit-text-size-adjust: 200% !important }' })
    await expect(page.locator('html')).toHaveClass(/zoomed/)
    await enter(page)
    await tapTile(page, last)
    for (const [width, height] of [[320, 713], [713, 320]] as const) {
      await page.setViewportSize({ width, height })
      await expect(page.getByText('4 more wins for a present')).toBeInViewport({ ratio: 1 })
      await expect(page.getByText('Item unlocked')).toBeInViewport({ ratio: 1 })
      await expect(page.getByRole('button', { name: 'Continue', exact: true })).toBeInViewport({ ratio: 1 })
    }
  })
})

test.describe('the rehearsal of effects', () => {
  const KEPT = 'finnvek.gullberryCove.rehearsed.v2'
  /** How many groups of effects the first level has. */
  const FIRST = 8
  /** Notes each group of effects as it comes on the page: was it out of reach, and was the loading sign up? */
  const watchStages = (page: Page) => page.addInitScript(() => {
    new MutationObserver((changes) => {
      for (const node of changes.flatMap((change) => [...change.addedNodes])) if (node instanceof HTMLElement && node.classList.contains('rehearsal-stage')) {
        const seen = JSON.parse(sessionStorage.getItem('stages') ?? '[]') as string[]
        sessionStorage.setItem('stages', JSON.stringify([...seen, !node.inert ? 'in reach' : document.getElementById('loading') ? 'loading' : 'later']))
      }
    }).observe(document, { childList: true, subtree: true })
  })
  const stages = (page: Page) => page.evaluate(() => JSON.parse(sessionStorage.getItem('stages') ?? '[]') as string[])
  const keptParts = (page: Page) => page.evaluate((key) => (JSON.parse(localStorage.getItem(key) ?? '{"done":[]}') as { done: string[] }).done, KEPT)

  test('a new player waits only for the first level, and the rest comes while nothing is touched', async ({ page }) => {
    await watchStages(page)
    await open(page)
    expect(await stages(page)).toEqual(Array(FIRST).fill('loading'))
    await ready(page)
    // Touches keep the rest away, however long they go on.
    for (let i = 0; i < 6; i++) { await page.mouse.click(5, 5); await page.waitForTimeout(400) }
    expect(await stages(page)).toHaveLength(FIRST)
    await expect.poll(async () => (await stages(page)).slice(FIRST), { timeout: 10_000 }).toEqual(['later', 'later'])
    await expect(page.locator('.rehearsal-stage')).toHaveCount(0)
  })

  test('everything that the level can show is ready before the loading sign goes, and only once', async ({ page }) => {
    await watchStages(page)
    await open(page, './', at(12))
    const first = await stages(page)
    expect(new Set(first)).toEqual(new Set(['loading']))
    await expect(page.locator('.rehearsal-stage')).toHaveCount(0)
    await expect.poll(() => keptParts(page), { timeout: 10_000 }).toEqual(expect.arrayContaining(['win', 'pile:', 'gilded', 'pile:parcel', 'finale:late:sky']))
    expect((await keptParts(page)).length).toBeGreaterThanOrEqual(first.length)
    await page.evaluate(() => sessionStorage.removeItem('stages'))
    await page.reload()
    await expect(page.locator('#loading')).toHaveCount(0)
    expect(await stages(page)).toEqual([])
  })

  test('an effect is shown with its picture, however late that comes', async ({ page }) => {
    await page.addInitScript(() => {
      new MutationObserver((changes) => {
        for (const node of changes.flatMap((change) => [...change.addedNodes])) if (node instanceof HTMLElement && node.classList.contains('rehearsal-stage')) {
          const empty = [...node.querySelectorAll('img')].filter((image) => !image.naturalWidth).length
          sessionStorage.setItem('empty', String(Number(sessionStorage.getItem('empty') ?? 0) + empty))
        }
      }).observe(document, { childList: true, subtree: true })
    })
    await page.route('**/art/ui/coin*', async (route) => { await new Promise((done) => setTimeout(done, 1500)); await route.continue() })
    await open(page)
    expect(await page.evaluate(() => sessionStorage.getItem('empty'))).toBe('0')
  })

  test('the loading sign stays while the last effect of the level is still being shown', async ({ page }) => {
    await page.addInitScript((key) => localStorage.setItem(key, JSON.stringify({ setup: navigator.userAgent, done: ['marks', 'tiles', 'wished', 'chips', 'speech', 'win', 'win:sky'] })), KEPT)
    await watchStages(page)
    // The only effect that is left waits for its picture when the rest of the game is ready.
    await page.route('**/art/ui/coin*', async (route) => { await new Promise((done) => setTimeout(done, 3000)); await route.continue() })
    await open(page)
    expect(await stages(page)).toEqual(['loading'])
  })

  test('a start that is cut short is made good on the next one', async ({ page }) => {
    await watchStages(page)
    await open(page)
    // The phone has not written its programs down yet.
    expect(await keptParts(page)).toEqual([])
    await page.evaluate(() => sessionStorage.removeItem('stages'))
    await page.reload()
    await expect(page.locator('#loading')).toHaveCount(0)
    expect(await stages(page)).toEqual(Array(FIRST).fill('loading'))
  })

  test('a damaged note of it does not stop the game', async ({ page }) => {
    await page.addInitScript((key) => localStorage.setItem(key, '{"setup":'), KEPT)
    await open(page, './', at(2))
    await expect(page.getByRole('button', { name: /play/i }).first()).toBeEnabled()
  })
})

test.describe('with reduced motion', () => {
  test.use({ reducedMotion: 'reduce' })

  test('a new player sees the loading sign until the first board can be played', async ({ page }) => {
    await page.addInitScript(() => {
      // A phone may tell only much later that the tiles are on the screen.
      const observe = PerformanceObserver.prototype.observe
      PerformanceObserver.prototype.observe = function (options) {
        if (options?.type === 'element') setTimeout(() => { observe.call(this, { ...options, buffered: true }) }, 1500)
        else observe.call(this, options)
      }
      new MutationObserver((changes) => {
        for (const node of changes.flatMap((change) => [...change.removedNodes])) if (node instanceof HTMLElement && node.id === 'loading') {
          sessionStorage.setItem('board', document.querySelector('.board')!.getAttribute('aria-busy')!)
        }
      }).observe(document, { childList: true, subtree: true })
    })
    await open(page)
    expect(await page.evaluate(() => sessionStorage.getItem('board'))).toBe('false')
  })

  test('the board can be played only when its tiles are on the screen', async ({ page }) => {
    await page.addInitScript(() => {
      new PerformanceObserver((list) => { for (const entry of list.getEntries()) performance.mark('tile on screen', { startTime: (entry as PerformanceEntry & { renderTime: number }).renderTime }) }).observe({ type: 'element' })
      new MutationObserver((changes) => {
        for (const { target } of changes) if (target instanceof HTMLElement && target.classList.contains('board') && target.ariaBusy === 'false') performance.mark('playable')
      }).observe(document, { attributes: true, attributeFilter: ['aria-busy'], subtree: true })
    })
    await openLevel(page, at(12))
    const [shown, playable] = await page.evaluate(() => ['tile on screen', 'playable'].map((name) => performance.getEntriesByName(name)[0]?.startTime))
    expect(shown).toBeGreaterThan(0)
    expect(playable).toBeGreaterThan(shown!)
    await tapTile(page, Number(await page.locator('.tile:not(.covered, [data-wrap])').first().getAttribute('data-id')))
    await expect(page.locator('.tile.shelved')).toHaveCount(1)
  })

  test('the board opens even if the browser never reports its tiles', async ({ page }) => {
    await page.addInitScript(() => { PerformanceObserver.prototype.observe = () => undefined })
    await openLevel(page, at(12))
    await expect(page.locator('.board')).toHaveAttribute('aria-busy', 'false')
  })
})
