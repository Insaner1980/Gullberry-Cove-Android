import { at, expect, open, press, saved, test } from './driver.ts'

test('the sea chart zooms and postcards swipe and share without changing the island', async ({ page }) => {
  await page.addInitScript(() => {
    window.Cove = { postMessage(data) {
      const msg = JSON.parse(data)
      if (msg.action === 'share' && msg.jpeg.startsWith('/9j/')) {
        document.documentElement.dataset['shared'] = 'jpeg'
        this.onmessage?.({ data: JSON.stringify({ id: msg.id, photo: 'chooser' }) })
      }
    } }
  })
  await page.setViewportSize({ width: 360, height: 800 })
  await open(page, './', at(71))
  const initial = await saved(page)
  await press(page, 'Sea chart')
  await press(page, 'Zoom in or reset map')
  await expect(page.locator('.sea')).toHaveCSS('transform', /matrix\(1.65/)
  await press(page, 'Reset map')
  await press(page, 'Postcards')
  await expect(page.locator('.compare')).toBeVisible()
  await expect(page.locator('.compare input')).toHaveValue('75')
  await expect(page.locator('.export-hint')).toContainText('Save and share the full island without the comparison.')
  await press(page, 'Before')
  await expect(page.locator('.compare input')).toHaveValue('0')
  await press(page, 'Now')
  await expect(page.locator('.compare input')).toHaveValue('100')
  await press(page, 'Fit whole picture')
  await expect(page.locator('.photo-stage')).toHaveClass(/fit/)
  await press(page, 'Fill screen')
  await press(page, 'Summer')
  await expect(page.locator('.compare')).toBeVisible()
  await page.mouse.move(280, 390)
  await page.mouse.down()
  await page.mouse.move(72, 388, { steps: 8 })
  await page.mouse.up()
  await expect(page.getByRole('dialog', { name: 'Autumn' })).toBeVisible()
  await page.setViewportSize({ width: 800, height: 360 })
  await press(page, 'Previous postcard')
  await expect(page.getByRole('dialog', { name: 'Summer' })).toBeVisible()
  await press(page, 'Share photo')
  await expect(page.locator('html')).toHaveAttribute('data-shared', 'jpeg')
  expect(await saved(page)).toEqual(initial)
})

test('a pinch and a cancelled drag leave the postcard selected and allow the next swipe', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 })
  await open(page, './', at(71))
  await press(page, 'Sea chart')
  await press(page, 'Postcards')
  await press(page, 'Summer')
  await expect(page.locator('.compare')).toBeVisible()
  const session = await page.context().newCDPSession(page)
  const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd' | 'touchCancel', ...xs: number[]) =>
    session.send('Input.dispatchTouchEvent', { type, touchPoints: xs.map((x, id) => ({ id, x, y: 390 })) })
  await touch('touchStart', 120, 240)
  await touch('touchMove', 60, 300)
  await touch('touchEnd')
  await expect(page.locator('.print')).toHaveCSS('transform', /matrix\(2,/)
  await expect(page.getByRole('dialog', { name: 'Summer' })).toBeVisible()
  await press(page, 'Fit whole picture')
  for (const end of ['touchCancel', 'touchEnd'] as const) {
    await touch('touchStart', 280)
    await touch('touchMove', 72)
    await touch(end)
    await expect(page.getByRole('dialog', { name: end === 'touchCancel' ? 'Summer' : 'Autumn' })).toBeVisible()
  }
})

test('a fitted postcard keeps the comparison and selected thumbnail aligned after rotation', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 })
  await open(page, './', at(81))
  await press(page, 'Sea chart')
  await press(page, 'Postcards')
  await press(page, 'Heather time')
  await expect(page.locator('.compare')).toBeVisible()
  await press(page, 'Fit whole picture')
  for (const [width, height] of [[844, 390], [320, 568]] as const) {
    await page.setViewportSize({ width, height })
    await expect(page.locator('.postcards [aria-pressed=true]')).toBeInViewport({ ratio: 0.95 })
    await expect.poll(() => page.locator('.print.split').evaluate(print => {
      const handle = document.querySelector('.divider')!.getBoundingClientRect()
      const split = print.getBoundingClientRect().left + parseFloat(getComputedStyle(print, '::after').left)
      return Math.abs(handle.left + handle.width / 2 - split)
    })).toBeLessThan(1)
  }
})

test('saving the finished postcard works while the comparison is still loading', async ({ page }) => {
  await page.addInitScript(() => {
    window.Cove = { postMessage(data) {
      const msg = JSON.parse(data)
      if (msg.action === 'photo') this.onmessage?.({ data: JSON.stringify({ id: msg.id, photo: 'cancelled' }) })
    } }
  })
  await page.route('**/art/before-hd.webp', () => { /* Keep the comparison pending. */ })
  await open(page, './', at(11))
  await press(page, 'Sea chart')
  await press(page, 'Postcards')
  await page.locator('.print canvas').first().evaluate((canvas: HTMLCanvasElement) => {
    const encode = canvas.toDataURL
    canvas.toDataURL = () => { canvas.toDataURL = encode; throw new Error('Encoding failed') }
  })
  await press(page, 'Save photo')
  await expect(page.locator('.photo-note')).toHaveText('Could not save photo.')
  await press(page, 'Save photo')
  await expect(page.locator('.photo-note')).toHaveText('Save cancelled.')
  await expect(page.getByRole('button', { name: 'Save photo' })).toBeEnabled()
})

test('guide practice uses a sample board and leaves island progress untouched', async ({ page }) => {
  await open(page, './', at(71))
  const initial = await saved(page)
  await press(page, 'Settings')
  await page.getByRole('dialog').getByRole('button', { name: 'Island Guide' }).click()
  await press(page, 'Helpers')
  await press(page, 'Next tip')
  await press(page, 'Try it')
  await page.locator('.try-sample').click()
  await expect(page.locator('.example-magnet')).toHaveClass(/solved/)
  expect(await saved(page)).toEqual(initial)
})

test('animal names line up and leave room for the next row on narrow screens', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 713 })
  await open(page, './', at(74))
  await press(page, 'Finds')
  await press(page, 'Animals')
  await page.evaluate(() => document.fonts.ready)
  const rows = await page.locator('.specimens button').evaluateAll(cards => cards.map(card => ({
    top: card.getBoundingClientRect().top,
    name: card.querySelector('b')!.getBoundingClientRect().top,
    bottom: card.querySelector('b')!.getBoundingClientRect().bottom,
  })))
  expect(rows.length).toBe(12)
  const list = page.locator('.specimens')
  const completeRows = (): Promise<boolean> => list.evaluate(element => {
    const bounds = element.getBoundingClientRect()
    return [...element.children].every(card => {
      const row = card.getBoundingClientRect()
      return row.bottom <= bounds.top + 1 || row.top >= bounds.bottom - 1 ||
        (row.top >= bounds.top - 1 && row.bottom <= bounds.bottom + 1)
    })
  })
  expect(await completeRows()).toBe(true)
  await list.evaluate(element => { element.scrollTop = element.scrollHeight })
  expect(await completeRows()).toBe(true)
  for (const [i, row] of rows.entries()) {
    if (!i) continue
    const previous = rows[i - 1]!
    if (row.top === previous.top) expect(row.name).toBe(previous.name)
    else expect(row.top).toBeGreaterThan(previous.bottom)
  }
})

test('portrait animal pages stay reachable while scrolling enlarged labels', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 })
  const progress = at(74)
  progress.settings.largeText = true
  await open(page, './', progress)
  await press(page, 'Finds')
  await press(page, 'Animals')
  const list = page.locator('.specimens')
  const next = page.getByRole('button', { name: 'Next page' })
  await expect(page.locator('.album-pages b')).toHaveText('Page 1 of 2')
  await expect(list.locator('button')).toHaveCount(12)
  await expect(page.locator('.collection-progress')).toHaveText('14 of 23 found')
  await expect(next).toBeInViewport({ ratio: 1 })
  await list.evaluate(e => { e.scrollTop = e.scrollHeight })
  expect(await list.evaluate(e => e.scrollTop)).toBeGreaterThan(0)
  await expect(next).toBeInViewport({ ratio: 1 })
  await next.click()
  await expect(list).toHaveJSProperty('scrollTop', 0)
  await expect(page.locator('.album-pages b')).toHaveText('Page 2 of 2')
  await expect(list.locator('button')).toHaveCount(2)
  await expect(list.locator('.album-hint')).toHaveText('9 more animals to discover')
})

test('the landscape album keeps its title on one line beside the close button', async ({ page }) => {
  await page.setViewportSize({ width: 856, height: 384 })
  await open(page, './', at(71))
  await page.evaluate(() => document.documentElement.style.setProperty('--safe-r', '72px'))
  await press(page, 'Finds')
  const title = page.locator('.sheet-head h2')
  await expect(title).toHaveText('Finds')
  await page.evaluate(() => document.fonts.ready)
  expect(await title.evaluate(e => e.clientHeight <= Math.ceil(parseFloat(getComputedStyle(e).lineHeight)) && e.scrollWidth <= e.clientWidth + 1)).toBe(true)
})

test('a shortfall still allows preview without spending coins', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 })
  await open(page, './', at(11, { coins: 135 }))
  await press(page, 'Shop')
  const hammock = page.getByRole('button', { name: /^Sailcloth hammock/ })
  await expect(hammock.locator('.boat-special')).toHaveText('Merchant’s special')
  await expect(hammock.locator('.shortfall')).toHaveText('25 coins short')
  await hammock.click()
  await expect(page.getByRole('button', { name: 'Buy for 160 coins' })).toBeDisabled()
  await press(page, 'Back')
  expect((await saved(page)).coins).toBe(135)
})

test('previewing a decoration and returning to the shop leaves the island intact', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 })
  await open(page, './', at(42, { coins: 3020 }))
  const initial = await saved(page)
  await press(page, 'Shop')
  await expect(page.locator('.sheet-actions small')).toHaveText(await page.locator('.stock [aria-pressed=true] b').innerText())
  await page.setViewportSize({ width: 856, height: 384 })
  await expect(page.locator('.sheet-actions small')).toBeVisible()
  await page.setViewportSize({ width: 320, height: 568 })
  await press(page, /^Preview /)
  await expect(page.locator('.shop-preview canvas')).toHaveAttribute('data-preview', /.+/)
  await press(page, 'Back')
  await expect(page.locator('.stock')).toBeVisible()
  expect(await saved(page)).toEqual(initial)
})
