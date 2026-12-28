import { at, expect, open, press, saved, test } from './driver.ts'

test('the sea chart zooms and postcards swipe and share without changing the island', async ({ page }) => {
  await page.addInitScript(() => {
    window.Cove = { postMessage(data) {
      const msg = JSON.parse(data)
      if (msg.action === 'share' && msg.jpeg.startsWith('/9j/')) {
        document.documentElement.dataset['shared'] = 'jpeg'
        this.onmessage?.({ data: JSON.stringify({ photo: 'chooser' }) })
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

test('saving the finished postcard works while the comparison is still loading', async ({ page }) => {
  await page.addInitScript(() => {
    window.Cove = { postMessage(data) {
      if (JSON.parse(data).action === 'photo') this.onmessage?.({ data: JSON.stringify({ photo: 'cancelled' }) })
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

test('previewing a decoration and returning to the shop leaves the island intact', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 })
  await open(page, './', at(42, { coins: 3020 }))
  const initial = await saved(page)
  await press(page, 'Shop')
  await press(page, 'Preview on island')
  await expect(page.locator('.shop-preview canvas')).toHaveAttribute('data-preview', /.+/)
  await press(page, 'Back')
  await expect(page.locator('.stock')).toBeVisible()
  expect(await saved(page)).toEqual(initial)
})
