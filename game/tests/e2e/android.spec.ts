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
  await press(page, /^Premium/)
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
