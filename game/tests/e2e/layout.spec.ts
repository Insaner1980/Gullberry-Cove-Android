import type { Page } from '@playwright/test'
import type { Progress } from '../../src/save/progress.ts'
import { almostLost, almostWon, at, endWith, enter, expect, open, playLevel, press, ready, tapIsland, test, toNext, watchPage } from './driver.ts'

const SIZES = [[320, 568], [360, 640], [390, 844], [412, 915], [667, 375], [800, 450], [821, 462], [907, 510], [1077, 606], [1080, 607], [1216, 684], [1280, 720], [1366, 768], [1536, 864], [1920, 1080], [768, 1024], [1024, 768]] as const
const nearly = almostLost(12)

test('the next place stays reachable when an opened chapter present rotates', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 })
  await page.emulateMedia({ reducedMotion: 'reduce' })
  const { progress, last } = almostWon(10, { wish: { who: 'pip', find: 'birdhouse', sets: 4, made: 2, story: true } })
  progress.settings.largeText = true
  await open(page, './', progress)
  await endWith(last, (p) => press(p, 'Open the present'))(page)
  await press(page, 'Continue')
  const next = page.locator('.place-choice').first()
  await expect(next).toBeFocused()
  await page.setViewportSize({ width: 667, height: 375 })
  await expect(next).toBeInViewport({ ratio: 1 })
  await page.setViewportSize({ width: 568, height: 320 })
  await expect(next).toBeInViewport({ ratio: 1 })
  await expect(page.getByText('Choose a place for level 11')).toBeInViewport({ ratio: 1 })
  await press(page, 'Sail to Wild Rose Rock')
  await page.setViewportSize({ width: 320, height: 568 })
  for (const name of ['Bottle', 'Map', 'Pearl']) {
    const target = page.locator('.hidden-find[aria-current="step"]')
    await expect(target).toHaveAccessibleName(name)
    await target.click()
  }
  await expect(page.getByRole('button', { name: 'Done' })).toBeInViewport({ ratio: 1 })
  await press(page, 'Done')
  await expect(page.getByRole('button', { name: 'Read postcard' })).toBeVisible()
  await next.click()
  await ready(page)
})

test('large text leaves room for a late pile on a small phone', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 })
  await page.emulateMedia({ reducedMotion: 'reduce' })
  const progress = at(70, { coins: 1234567 })
  progress.settings.largeText = true
  await open(page, './', progress)
  await enter(page)
  await page.evaluate(() => document.fonts.ready)
  expect(await inspect(page)).toEqual([])
  await page.setViewportSize({ width: 568, height: 320 })
  await expect.poll(() => inspect(page)).toEqual([])
  await expect(page.locator('.tray-shelf')).toBeInViewport({ ratio: 1 })
  await expect(page.locator('.level > .wish-chip')).toBeInViewport({ ratio: 1 })
})

const JARS = { who: 'nadia', find: 'jar', sets: 4, made: 0, story: true }
/** The fullest cards: a wish is granted, a present brings an animal, and the next one asks. */
const plain = almostWon(9, { wish: { ...JARS, made: 4 } }), full = almostWon(20, { wish: JARS, coins: 12345 })
/** Keeps the place of the whole pile, as the finds near the combo may be gone when it shows. */
const rememberPile = (page: Page): Promise<void> => page.evaluate(() => {
  const all = [...document.querySelectorAll('.tile')].map((e) => e.getBoundingClientRect())
  const left = Math.min(...all.map((r) => r.left)), top = Math.min(...all.map((r) => r.top))
  Object.assign(window, { pile: new DOMRect(left, top, Math.max(...all.map((r) => r.right)) - left, Math.max(...all.map((r) => r.bottom)) - top) })
})
const LOOKS: { name: string; save?: Progress; run?: (page: Page) => Promise<void> }[] = [
  { name: 'first level', run: ready },
  { name: 'late level', save: at(45, { coins: 12345 }), run: enter },
  { name: 'all obstacles', save: at(70, { coins: 12345 }), run: enter },
  { name: 'combo', save: at(45), run: async (p) => { await enter(p); await rememberPile(p); await playLevel(p, { tapped: () => p.locator('.combo', { hasText: 'x5' }).isVisible() }) } },
  { name: 'island', save: at(38) },
  { name: 'first hint', save: at(38, { seen: [] }), run: (p) => p.locator('.bubble').waitFor() },
  { name: 'house', save: at(42), run: async (p) => { await tapIsland(p, [842, 440]); await p.locator('.bubble-button').waitFor() } },
  { name: 'moving', save: at(38, { treats: ['cafe-easel'] }), run: async (p) => {
    await press(p, /^Shop/)
    await press(p, /^Café easel/)
    await expect(p.locator('.moving .plank')).toBeVisible()
    await expect(p.locator('.home-actions .play')).toBeHidden()
  } },
  { name: 'shop', save: at(38), run: (p) => press(p, /^Shop/) },
  { name: 'finds', save: at(38), run: (p) => press(p, 'Finds') },
  { name: 'settings', save: at(9), run: (p) => press(p, 'Settings') },
  { name: 'present', save: at(8, { day: '', days: 6 }) },
  { name: 'thanks', save: plain.progress, run: endWith(plain.last, (p) => p.getByRole('button', { name: 'You’re welcome' }).waitFor()) },
  { name: 'won', save: plain.progress, run: endWith(plain.last, toNext) },
  { name: 'present to open', save: full.progress, run: endWith(full.last, (p) => p.locator('.crate').waitFor()) },
  { name: 'present opened', save: full.progress, run: endWith(full.last, toNext) },
  { name: 'wish', save: at(38), run: (p) => p.locator('.home-screen .wish-chip').click() },
  { name: 'full shelf', save: { ...nearly.progress, game: { ...nearly.progress.game!, rescues: 1 } }, run: endWith(nearly.last, (p) => p.locator('.end-card').waitFor()) },
]

/** Lists everything that is cut off, too small to tap, covered or too small to read. */
const inspect = (page: Page): Promise<string[]> => page.evaluate(() => {
  const found = new Set<string>()
  const name = (e: Element): string => `${e.className || e.tagName} "${(e.getAttribute('aria-label') ?? e.textContent).trim().slice(0, 40)}"`
  const scrolled = (e: Element): boolean => { for (let p = e.parentElement; p; p = p.parentElement) if (/auto|scroll/.test(getComputedStyle(p).overflow + getComputedStyle(p).overflowX + getComputedStyle(p).overflowY)) return true; return false }
  const doc = document.documentElement
  if (doc.scrollHeight > innerHeight || doc.scrollWidth > innerWidth) found.add('The page scrolls')
  const scope = [...document.querySelectorAll('dialog[open]')].pop() ?? document.body
  for (const e of scope.querySelectorAll<HTMLElement>('button, input, select')) {
    if (!e.checkVisibility({ opacityProperty: true, visibilityProperty: true }) || e.closest('[inert]') || e.matches('.shelved')) continue
    const target = e.closest('label') ?? e
    const r = target.getBoundingClientRect()
    if (r.width < 1) continue
    const after = getComputedStyle(e, '::after')
    const grown = after.content !== 'none' && after.position === 'absolute' ? [parseFloat(after.width), parseFloat(after.height)] : [0, 0]
    if (Math.max(r.width, grown[0]!) < 43.5 || Math.max(r.height, grown[1]!) < 43.5) found.add(`Small target ${Math.round(r.width)}x${Math.round(r.height)}: ${name(e)}`)
    if (scrolled(e)) continue
    // Tiles under others and the game behind a card are covered on purpose.
    if (e.matches('.covered') || (document.querySelector('.end-card') && !e.closest('.end-card'))) continue
    if (r.left < -1 || r.top < -1 || r.right > innerWidth + 1 || r.bottom > innerHeight + 1) found.add(`Cut off: ${name(e)}`)
    else if (!(e as HTMLButtonElement).disabled) {
      const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)
      if (!hit || !(target.contains(hit) || hit.contains(target))) found.add(`Covered: ${name(e)} by ${hit ? name(hit) : 'nothing'}`)
    }
  }
  const shown = (e: Element): boolean => e.checkVisibility({ opacityProperty: true, visibilityProperty: true })
  for (const sign of document.querySelector('.end-card') ? [] : [...scope.querySelectorAll('.sign')].filter(shown)) {
    const s = sign.getBoundingClientRect()
    for (const button of [...scope.querySelectorAll('button')].filter((e) => shown(e) && !e.contains(sign) && !sign.contains(e))) {
      const r = button.getBoundingClientRect()
      if (Math.min(s.right, r.right) - Math.max(s.left, r.left) > 4 && Math.min(s.bottom, r.bottom) - Math.max(s.top, r.top) > 4) found.add(`Sign under a button: ${name(sign)} and ${name(button)}`)
    }
  }
  // The combo lets taps through, so it can only be found by its place.
  const combo = document.querySelector('.combo')!.getBoundingClientRect()
  const near = [...scope.querySelectorAll('.sign, .purse, .round, .helper')].filter(shown).map((e): [string, DOMRect] => [name(e), e.getBoundingClientRect()])
  for (const [what, r] of combo.width > 0 ? [...near, ['the pile', (window as unknown as { pile: DOMRect }).pile] as const] : []) {
    if (Math.min(combo.right, r.right) - Math.max(combo.left, r.left) > 2 && Math.min(combo.bottom, r.bottom) - Math.max(combo.top, r.top) > 2) found.add(`Under the combo: ${what}`)
  }
  const walker = document.createTreeWalker(scope, NodeFilter.SHOW_TEXT)
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const e = node.parentElement!
    if (!node.textContent!.trim() || e.closest('.unseen, script, style') || !e.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue
    const size = parseFloat(getComputedStyle(e).fontSize)
    if (size < 14) found.add(`Small text ${size}: ${name(e)}`)
    if (e.scrollWidth > e.clientWidth + 2 && getComputedStyle(e).overflow === 'hidden') found.add(`Cut text: ${name(e)}`)
  }
  return [...found]
})

for (const [width, height] of SIZES) {
  test(`${width}x${height}: nothing is cut off, covered, too small or scrolling`, async ({ browser, baseURL }) => {
    test.setTimeout(90_000)
    const problems: string[] = []
    await Promise.all([0, 1].map(async (lane) => {
      for (const look of LOOKS.filter((_, i) => i % 2 === lane)) {
        await using context = await browser.newContext({ baseURL: baseURL!, viewport: { width, height }, hasTouch: width < 1100, reducedMotion: 'reduce' })
        const page = await context.newPage()
        watchPage(page, problems, baseURL!)
        await open(page, './', look.save)
        await look.run?.(page)
        await page.evaluate(async () => {
          await document.fonts.ready
          await Promise.all(document.querySelector('dialog[open]')?.getAnimations().map((a) => a.finished) ?? [])
          await new Promise(requestAnimationFrame)
          await new Promise(requestAnimationFrame)
        })
        problems.push(...(await inspect(page)).map((p) => `${look.name}: ${p}`))
      }
    }))
    expect(problems).toEqual([])
  })
}
