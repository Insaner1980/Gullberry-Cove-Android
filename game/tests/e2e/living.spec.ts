import type { BrowserContext, Page } from '@playwright/test'
import { frameOf } from '../../src/art/assets.ts'
import { poseFrame } from '../../src/island/village.ts'
import { almostWon, at, blankPictures, expect, loaded, open, openLevel, playLevel, press, saved, stocked, tapTile, test } from './driver.ts'

/** The living painting needs a graphics processor, which hidden browsers do not always use on their own. */
test.use({ launchOptions: async ({ browserName }, use) => { await use(browserName === 'chromium' && process.platform === 'win32' ? { args: ['--use-angle=d3d11'] } : {}) } })

/** A canvas gives only the kind of pen that it was first asked for. */
const living = (page: Page): Promise<boolean> => page.evaluate(() => document.querySelector<HTMLCanvasElement>('canvas.scene')!.getContext('webgl2') !== null)
const skipWithoutGraphics = async (page: Page, browser: string): Promise<void> => test.skip(browser === 'webkit' && !await living(page), 'This WebKit has no graphics processor')
/** A part of the painting, without animals, weather, boxes and buttons. */
async function painting(page: Page, x: number, y: number, width = 140, height = 100): Promise<Buffer> {
  const style = await page.addStyleTag({ content: '#game *:not(canvas.scene:not(.life)) { visibility: hidden !important }' })
  const picture = await page.screenshot({ clip: { x, y, width, height } })
  await style.evaluate((e) => { (e as HTMLElement).remove() })
  return picture
}
/** Open sea in the lower right corner. */
const sea = (page: Page): Promise<Buffer> => painting(page, 1130, 610)
/** The boathouse shore at the left edge. It is full of detail on every level, while calm grey water has few colours of its own. */
const shore = (page: Page): Promise<Buffer> => painting(page, 60, 330)
/** The number of different colours, one for a blank canvas, and how strong they are, from 0 for grey to 255. */
const look = (page: Page, picture: Buffer): Promise<{ colours: number; strength: number; warmShare: number }> => page.evaluate(async (data) => {
  const image = new Image()
  image.src = `data:image/png;base64,${data}`
  await image.decode()
  const canvas = Object.assign(document.createElement('canvas'), { width: image.width, height: image.height }), pen = canvas.getContext('2d')!
  pen.drawImage(image, 0, 0)
  const dots = pen.getImageData(0, 0, image.width, image.height).data
  let strength = 0, warm = 0
  for (let i = 0; i < dots.length; i += 4) {
    const red = dots[i]!, green = dots[i + 1]!, blue = dots[i + 2]!
    strength += Math.max(red, green, blue) - Math.min(red, green, blue)
    if (red > 170 && red - blue > 68) warm++
  }
  return { colours: new Set(new Uint32Array(dots.buffer)).size, strength: strength * 4 / dots.length, warmShare: warm * 4 / dots.length }
}, picture.toString('base64'))
const colours = async (page: Page, picture: Buffer): Promise<number> => (await look(page, picture)).colours
const RICH = 200
/** The first levels after summer and after winter have spread over the whole island. */
const SUMMER = 11, WINTER = 31
/** How strong the colours are in the middle of the island. Every level gets a new page, because a page takes only one save. */
async function strength(context: BrowserContext, level: number): Promise<number> {
  const page = await context.newPage()
  await open(page, './', at(level, { done: [] }))
  // Each visit has different cloud shadows. Sample the village and its surroundings so one shaded roof cannot decide the season.
  const { strength } = await look(page, await painting(page, 200, 160, 880, 390))
  await page.close()
  return strength
}
const winterIsPaler = async (context: BrowserContext): Promise<void> => {
  const summer = await strength(context, SUMMER)
  expect(await strength(context, WINTER)).toBeLessThan(summer * 0.75)
}

test('the sea moves, and stands still with reduced motion', async ({ page, browserName }) => {
  await open(page, './', at(4))
  await skipWithoutGraphics(page, browserName)
  expect(await living(page)).toBe(true)
  await stocked(page)
  const first = await sea(page)
  expect(await colours(page, first)).toBeGreaterThan(RICH)
  await expect.poll(async () => (await sea(page)).equals(first)).toBe(false)
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.reload()
  await loaded(page)
  await stocked(page)
  const still = await sea(page)
  expect(await colours(page, still)).toBeGreaterThan(RICH)
  // Observe the still sea over a real frame interval, even on a slow renderer.
  const start = await page.evaluate(() => performance.now())
  await page.waitForFunction((since) => performance.now() - since >= 400, start)
  expect((await sea(page)).equals(still)).toBe(true)
})

/** Winter under the northern lights: both looks of this level are seasons, so both are painted from summer. */
const TWO_SEASONS = 35
const kept = (page: Page): Promise<unknown> => page.waitForFunction(() => performance.getEntriesByName('paintings-kept').length > 0)
/** Opens the page without chance and movement, and counts the painters: one shows the island, a second one makes seasons. */
async function openStill(page: Page): Promise<void> {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.addInitScript(() => {
    let seed = 1
    Math.random = () => { seed = seed * 16807 % 2147483647; return seed / 2147483647 }
    const real = HTMLCanvasElement.prototype.getContext as (this: HTMLCanvasElement, ...rest: unknown[]) => unknown
    const count = { painters: 0 }
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, ...rest: unknown[]) {
      if (rest[0] === 'webgl2') count.painters++
      return real.apply(this, rest)
    } as typeof HTMLCanvasElement.prototype.getContext
    Object.assign(window, { count })
  })
  await open(page, './', at(TWO_SEASONS))
}
const painters = (page: Page): Promise<number> => page.evaluate(() => (window as unknown as { count: { painters: number } }).count.painters)

test('finished seasons are kept for the next start and look exactly the same', async ({ page }) => {
  await openStill(page)
  const before = await painting(page, 60, 160, 1100, 400)
  expect(await colours(page, before)).toBeGreaterThan(RICH)
  expect(await painters(page)).toBe(2)
  await kept(page)
  await page.reload()
  await loaded(page)
  expect((await painting(page, 60, 160, 1100, 400)).equals(before)).toBe(true)
  expect(await painters(page)).toBe(1)
})

test('damaged and outdated paintings are made again', async ({ page }) => {
  await openStill(page)
  const before = await painting(page, 60, 160, 1100, 400)
  await kept(page)
  await page.evaluate(async () => {
    const [name] = await caches.keys()
    const shelf = await caches.open(name!)
    for (const { url } of await shelf.keys()) await shelf.put(url, new Response('no picture'))
    await shelf.put('./kept/cove-spring', new Response('another chapter'))
    await caches.open('finnvek.gullberryCove.paintings.old')
    await caches.open('something else')
  })
  await page.reload()
  await loaded(page)
  expect((await painting(page, 60, 160, 1100, 400)).equals(before)).toBe(true)
  await kept(page)
  const left = await page.evaluate(async () => {
    const names = await caches.keys(), shelf = await caches.open(names.find((name) => name.includes('paintings'))!)
    const found = await shelf.matchAll()
    return { names: names.length, sizes: await Promise.all(found.map(async (r) => (await r.blob()).size)) }
  })
  expect(left.names).toBe(2)
  expect(left.sizes).toHaveLength(2)
  for (const size of left.sizes) expect(size).toBeGreaterThan(100_000)
})

for (const level of [39, 61]) {
  test(`the café paint stays in shadow at night on level ${level}`, async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 720 })
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await open(page, './', at(level))
    // The gable and awning previously lit over a quarter of this area like a lamp.
    const cafe = await look(page, await painting(page, 593, 290, 98, 81))
    expect(cafe.colours).toBeGreaterThan(RICH)
    expect(cafe.warmShare).toBeLessThan(0.05)
  })
}

test('winter takes the colours of summer away', async ({ page, context, browserName }) => {
  await open(page, './', at(4))
  await skipWithoutGraphics(page, browserName)
  await winterIsPaler(context)
})

test('nothing is painted behind the box, and all of it again after a win', async ({ page, browserName }) => {
  const { progress, last } = almostWon(4)
  await openLevel(page, progress)
  await skipWithoutGraphics(page, browserName)
  const box = (await page.locator('.board').boundingBox())!, x = box.x + box.width / 2 - 70, y = box.y + box.height / 2 - 50
  expect(await colours(page, await painting(page, x, y))).toBe(1)
  await tapTile(page, last)
  await page.locator('.end-card').waitFor()
  expect(await colours(page, await painting(page, x, y))).toBeGreaterThan(RICH)
})

test('losing graphics during the first upload does not leave a blank island', async ({ page, browserName }) => {
  // WebKit on Windows cannot simulate losing a WebGL context.
  test.skip(browserName === 'webkit', 'Requires the WebGL context loss extension')
  let resume!: () => void
  const held = new Promise<void>((done) => { resume = done })
  let entered!: () => void
  const requested = new Promise<void>((done) => { entered = done })
  await page.route('**/art/now-hd.webp', async (route) => { entered(); await held; await route.continue() })
  try {
    await page.goto('./', { waitUntil: 'domcontentloaded' })
    await requested
    await page.waitForFunction(() => document.querySelector('canvas.scene'))
    await page.evaluate(async () => {
      const canvas = document.querySelector<HTMLCanvasElement>('canvas.scene')!
      const tool = canvas.getContext('webgl2')!.getExtension('WEBGL_lose_context')!
      await new Promise<void>((done) => {
        canvas.addEventListener('webglcontextlost', () => setTimeout(() => tool.restoreContext(), 50), { once: true })
        canvas.addEventListener('webglcontextrestored', () => done(), { once: true })
        tool.loseContext()
      })
    })
  } finally { resume() }
  await loaded(page)
  await expect(page.locator('canvas.scene').first()).toBeVisible()
  await expect.poll(async () => colours(page, await shore(page))).toBeGreaterThan(RICH)
})

test('the painting comes back after the system has taken the graphics away', async ({ page, browserName }) => {
  // Between autumn and winter, which both have to be coloured again.
  await openLevel(page, at(24))
  await skipWithoutGraphics(page, browserName)
  await page.evaluate(() => {
    const tool = document.querySelector<HTMLCanvasElement>('canvas.scene')!.getContext('webgl2')!.getExtension('WEBGL_lose_context')!
    Object.assign(window, { tool })
    tool.loseContext()
  })
  // Play goes on in the meantime.
  const { taps } = await playLevel(page, { tapped: async (count) => count >= 3 })
  expect(taps).toBe(3)
  await page.evaluate(() => (window as unknown as { tool: WEBGL_lose_context }).tool.restoreContext())
  await expect.poll(async () => colours(page, await shore(page))).toBeGreaterThan(RICH)
})

for (const [what, breakIt] of [
  ['has no graphics processor', () => {
    const real = HTMLCanvasElement.prototype.getContext as (kind: string, ...rest: unknown[]) => unknown
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, kind: string, ...rest: unknown[]) { return kind === 'webgl2' ? null : real.call(this, kind, ...rest) } as typeof HTMLCanvasElement.prototype.getContext
  }],
  ['cannot run the moving painting', () => { WebGL2RenderingContext.prototype.getProgramParameter = () => false }],
] as const) {
  test(`a browser that ${what} shows the still painting`, async ({ page, context }) => {
    await context.addInitScript(breakIt)
    await openLevel(page, at(4))
    expect(await living(page)).toBe(false)
    expect(await blankPictures(page)).toEqual([])
    await playLevel(page, { tapped: (taps) => Promise.resolve(taps >= 3) })
    expect(await colours(page, await sea(page))).toBeGreaterThan(RICH)
    await winterIsPaler(context)
  })
}

test('the windmill hub is darker on a night postcard than on a summer postcard', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await open(page, './', at(61))
  await press(page, 'Sea chart')
  const hub = async (season: string) => {
    await press(page, 'Postcards')
    await expect(page.locator('.compare')).toBeVisible()
    await press(page, season)
    await expect(page.getByRole('dialog', { name: season, exact: true })).toBeVisible()
    const photo = page.locator('.print canvas').first()
    await expect(photo).toBeVisible()
    // Sample the opaque centre of the sails, independent of their rotation.
    const red = await photo.evaluate((canvas: HTMLCanvasElement) => canvas.getContext('2d')!.getImageData(817, 95, 1, 1).data[0]!)
    await page.keyboard.press('Escape')
    return red
  }
  const summer = await hub('Summer')
  expect(await hub('Midsummer night')).toBeLessThan(summer)
})

test('island prints compare the whole painting on a phone and leave progress intact', async ({ page }) => {
  await page.addInitScript(() => {
    window.Cove = { postMessage(data) {
      const msg = JSON.parse(data)
      if (msg.action === 'photo' && msg.jpeg.startsWith('/9j/') && msg.jpeg.length < 4194304) {
        this.onmessage?.({ data: JSON.stringify({ id: msg.id, photo: 'cancelled' }) })
      }
    } }
  })
  await page.setViewportSize({ width: 320, height: 568 })
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await open(page, './', at(41, { told: { viola: 3, hilda: 1, pip: 2 }, voyages: ['rose'], treats: ['rose-arch'] }))
  const initial = await saved(page)
  await press(page, 'Sea chart')
  await press(page, 'Postcards')
  const slider = page.getByRole('slider', { name: 'Reveal restored island' })
  await expect(slider).toBeVisible()
  const photo = page.locator('.print')
  await slider.fill('0')
  const before = await photo.screenshot()
  await slider.fill('100')
  expect(await photo.screenshot()).not.toEqual(before)
  await slider.fill('50')
  await expect(photo).toHaveClass(/split/)
  await press(page, 'Hide controls')
  await expect(slider).toBeHidden()
  await expect(page.locator('.only-photo .original')).toBeHidden()
  await photo.click()
  await expect(slider).toHaveValue('50')
  await press(page, 'Save photo')
  await expect(page.getByText('Save cancelled.')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Save photo' })).toBeEnabled()
  await press(page, /Northern lights/)
  await expect(slider).toBeVisible()
  await expect(page.locator('.print canvas').first()).toHaveJSProperty('width', 1672)
  await page.keyboard.press('Escape')
  await page.keyboard.press('Escape')
  expect(await saved(page)).toEqual(initial)
})

async function trackPoses(page: Page, frames: Record<string, string>): Promise<void> {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.addInitScript((poses) => {
    const pen = CanvasRenderingContext2D.prototype
    const { clearRect, drawImage } = pen
    pen.clearRect = function (...args) {
      if (this.canvas.matches('.life')) this.canvas.dataset.actors = ''
      clearRect.apply(this, args)
    }
    pen.drawImage = function (image, ...args: number[]) {
      const pose = poses[args.slice(0, 4).join()]
      if (pose && this.canvas.matches('.life')) this.canvas.dataset.actors += pose + ' '
      Reflect.apply(drawImage, this, [image, ...args])
    }
  }, frames)
}

async function visiblePoses(page: Page): Promise<string[]> {
  // Force a fresh frame with the card in place, even with reduced motion.
  const canvas = page.locator('canvas.life')
  await canvas.evaluate((element) => element.removeAttribute('data-actors'))
  await page.setViewportSize({ width: 1280, height: 800 })
  await expect(canvas).toHaveAttribute('data-actors', /\S/)
  return (await canvas.getAttribute('data-actors'))!.trim().split(' ').sort()
}

test('Otto appears only on the jetty when he thanks the player at the boathouse', async ({ page }) => {
  await trackPoses(page, { [frameOf('otto').join()]: 'jetty', [frameOf('oars').join()]: 'boat', [poseFrame(4).join()]: 'fishing', [poseFrame(5).join()]: 'catch' })
  const { progress, last } = almostWon(103, {
    pinewoodStart: 111, place: 0, done: [1, 2], told: { otto: 3 }, wish: { who: 'otto', find: 'bell', sets: 4, made: 4, story: false },
  })
  await openLevel(page, progress)
  await tapTile(page, last)
  await expect(page.locator('.end-card')).toContainText('Otto, the boat builder')
  expect(await visiblePoses(page)).toEqual(['jetty'])
})

test('the windmill finale shows each café guest once, including Magnus', async ({ page }) => {
  await trackPoses(page, {
    [frameOf('magnus').join()]: 'magnus', [frameOf('nadia').join()]: 'nadia', [frameOf('hilda').join()]: 'hilda',
    [poseFrame(2).join()]: 'hilda', [poseFrame(3).join()]: 'hilda',
  })
  const { progress, last } = almostWon(110, {
    pinewoodStart: 111, place: 8, done: [0, 1, 2, 3, 4, 5, 6, 7, 9], told: { magnus: 1, nadia: 1, hilda: 1 },
  })
  await openLevel(page, progress)
  await tapTile(page, last)
  await expect(page.locator('.end-card')).toBeVisible()
  expect(await visiblePoses(page)).toEqual(['hilda', 'magnus', 'nadia'])
})

test('skipping the season celebration leaves the already saved win and its rewards alone', async ({ page }) => {
  const { progress, last } = almostWon(40, { place: 9 })
  await openLevel(page, progress)
  await tapTile(page, last)
  const skip = page.getByRole('button', { name: 'Skip', exact: true })
  await expect(skip).toBeVisible()
  const won = await saved(page)
  expect(won.level).toBe(41)
  await skip.click()
  await expect(skip).toBeHidden()
  await expect(page.locator('.end-card')).toBeVisible()
  expect(await saved(page)).toEqual(won)
})
