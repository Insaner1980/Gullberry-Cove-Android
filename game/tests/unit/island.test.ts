import { describe, expect, it, vi } from 'vitest'
import { heldUrl, loadImage, loadUnpacked } from '../../src/art/assets.ts'
import { around, project, wholeIsland } from '../../src/island/camera.ts'
import * as dye from '../../src/island/dye.ts'
import { StillPainter } from '../../src/island/still.ts'
import { Pace, STEPS } from '../../src/island/pace.ts'
import { LANDMARKS, landmarkAt, middleOf } from '../../src/content/landmarks.ts'

it('selects each building at its centre and lit windows', () => {
  for (const building of LANDMARKS) {
    for (const point of [middleOf(building.area), ...building.lights]) {
      expect(landmarkAt(point)?.id).toBe(building.id)
    }
  }
})

it('fetches a fresh copy after either image decoder fails', async () => {
  const fetch = vi.fn(async () => new Response('picture'))
  vi.stubGlobal('fetch', fetch)
  vi.stubGlobal('Image', class {
    onerror!: () => void
    set src(_url: string) { this.onerror() }
  })
  vi.stubGlobal('createImageBitmap', vi.fn().mockRejectedValueOnce(new Error('bad bitmap')).mockResolvedValue('decoded'))
  try {
    await expect(loadImage('island')).rejects.toThrow('Broken image')
    expect(heldUrl('island')).toBeUndefined()
    await expect(loadUnpacked('island')).rejects.toThrow('bad bitmap')
    expect(heldUrl('island')).toBeUndefined()
    expect(await loadUnpacked('island')).toBe('decoded')
    expect(fetch).toHaveBeenCalledTimes(3)
  } finally { vi.unstubAllGlobals() }
})

it('discards an old still painting when the next chapter loads first', async () => {
  vi.stubGlobal('document', { createElement: () => ({ getContext: () => ({}) }) })
  let finish!: (image: ImageBitmap) => void
  const late = new Promise<ImageBitmap>((resolve) => { finish = resolve })
  const old = { close: vi.fn() } as unknown as ImageBitmap
  const make = vi.spyOn(dye, 'paintingOf').mockReturnValueOnce(late)
    .mockImplementation(async () => ({ close: vi.fn() }) as unknown as ImageBitmap)
  try {
    const painter = new StillPainter(document.createElement('canvas'))
    const first = painter.prepare({ base: 'grey', fresh: 'summer' })
    const latest = { base: 'summer', fresh: 'autumn' } as const
    await painter.prepare(latest)
    finish(old)
    await expect(first).rejects.toThrow('interrupted')
    expect(old.close).toHaveBeenCalledOnce()
    await painter.prepare(latest)
    expect(make).toHaveBeenCalledTimes(4)
  } finally { make.mockRestore(); vi.unstubAllGlobals() }
})

it('discards a late texture batch without replacing the restored painting', async () => {
  const have = new Map([['summer', 'old']])
  const dropped: string[] = []
  let generation = 1
  const pending = dye.renew(have, ['winter'], async () => 'interrupted', (value) => dropped.push(value), () => generation === 1)
  generation++
  have.clear()
  have.set('autumn', 'restored')
  await expect(pending).rejects.toThrow('interrupted')
  expect([...have.values()]).toEqual(['restored'])
  expect(dropped).toEqual(['interrupted'])
})

it('releases partial paintings on failure without dropping the current view', async () => {
  const have = new Map([['summer', 'summer']])
  const dropped: string[] = []
  await expect(dye.renew(have, ['winter', 'mist'], async (key) => {
    if (key === 'winter') throw new Error('offline')
    return key
  }, (item) => dropped.push(item))).rejects.toThrow('offline')
  expect([...have.keys()]).toEqual(['summer'])
  expect(dropped).toEqual(['mist'])
})

/** Lets this many frames of the same length pass, and counts how often the step changed. */
function run(pace: Pace, gap: number, frames: number, from = 0): number {
  let changes = 0
  for (let i = 1; i <= frames; i++) if (pace.watch(from + i * gap)) changes++
  return changes
}

describe('pace of the living painting', () => {
  it('stays at its best on a fast device', () => {
    const pace = new Pace()
    expect(run(pace, 1000 / 60, 2000)).toBe(0)
    expect(pace.step).toBe(STEPS[0])
  })
  it('gives way step by step on a slow one, down to a painting that stands still', () => {
    const pace = new Pace()
    expect(run(pace, 50, 2000)).toBe(STEPS.length - 1)
    expect(pace.step.every).toBe(Infinity)
  })
  it('notices a device that misses every third beat', () => {
    const pace = new Pace()
    let now = 0
    for (let i = 0; i < 90; i++) pace.watch(now += i % 3 === 0 ? 1000 / 30 : 1000 / 60)
    expect(pace.step).toBe(STEPS[1])
  })
  it('forgives single slow frames, such as those at the start', () => {
    const pace = new Pace()
    let now = 0
    for (let i = 0; i < 1000; i++) pace.watch(now += i % 20 === 0 ? 180 : 1000 / 60)
    expect(pace.step).toBe(STEPS[0])
  })
  it('never goes back', () => {
    const pace = new Pace()
    // Two looks at 38 frames each, so nothing slow is left over.
    run(pace, 40, 76)
    const { step } = pace
    expect(step).not.toBe(STEPS[0])
    run(pace, 10, 2000, 76 * 40)
    expect(pace.step).toBe(step)
  })
  it('does not hold the stutter after loading against a fast device, but notices a slow one after it', () => {
    const pace = new Pace()
    pace.settle()
    expect(run(pace, 100, 14)).toBe(0)
    run(pace, 1000 / 60, 200, 1400)
    expect(pace.step).toBe(STEPS[0])
    pace.settle()
    run(pace, 40, 100, 5000)
    expect(pace.step).not.toBe(STEPS[0])
  })
  it('starts no better than another one that knows the device', () => {
    const slow = new Pace(), fresh = new Pace()
    run(slow, 40, 76)
    expect(slow.step).not.toBe(STEPS[0])
    fresh.settle(slow)
    expect(fresh.step).toBe(slow.step)
    slow.settle(new Pace())
    expect(slow.step).toBe(fresh.step)
  })
  it('lets a tile move first only on a busy screen and resumes after the last tap', () => {
    const pace = new Pace()
    run(pace, 16, 20)
    pace.tap(320)
    expect(pace.waitForTile(336, 320)).toBe(false)
    pace.watch(360)
    pace.tap(370)
    expect(pace.waitForTile(400, 320)).toBe(true)
    expect(pace.waitForTile(430, 320)).toBe(false)
    expect(pace.waitForTile(470, 430)).toBe(true)
    expect(pace.waitForTile(490, 430)).toBe(false)
    expect(pace.waitForTile(970, 954)).toBe(false)
    expect(pace.step).toBe(STEPS[0])
  })
  it('keeps painting through repeated taps and forgets them on a new view', () => {
    const pace = new Pace()
    run(pace, 40, 40)
    pace.tap(1600)
    pace.tap(1650)
    pace.tap(1700)
    expect(pace.waitForTile(1710, 1580)).toBe(true)
    expect(pace.waitForTile(1730, 1580)).toBe(false)
    pace.settle()
    expect(pace.waitForTile(1740, 1730)).toBe(false)
  })
  it('defers expensive island updates during a burst on a slow board only', () => {
    const pace = new Pace()
    run(pace, 16, 20)
    pace.tap(320)
    expect(pace.picking(336)).toBe(false)
    pace.watch(400)
    expect(pace.picking(401)).toBe(true)
    pace.tap(610)
    expect(pace.picking(900)).toBe(true)
    expect(pace.picking(971)).toBe(false)
    pace.tap(990)
    pace.settle()
    expect(pace.picking(991)).toBe(false)
  })
  it('defers a change of resolution until the last pick has had time to move', () => {
    const pace = new Pace()
    expect(pace.canResize(0)).toBe(true)
    pace.tap(100)
    expect(pace.canResize(99)).toBe(false)
    pace.tap(250)
    expect(pace.canResize(449)).toBe(false)
    expect(pace.canResize(450)).toBe(true)
    pace.tap(500)
    pace.settle()
    expect(pace.canResize(501)).toBe(true)
  })
  it('does not take a hidden tab for a slow device', () => {
    const pace = new Pace()
    expect(run(pace, 1000, 2000)).toBe(0)
  })
})

describe('what is painted around the box', () => {
  const screen = { width: 400, height: 800 }
  const size = (parts: { width: number; height: number }[]): number => parts.reduce((sum, p) => sum + p.width * p.height, 0)
  it('is everything except the hidden part, and nothing twice', () => {
    expect(size(around({ x: 20, y: 200, width: 360, height: 400 }, screen))).toBe(400 * 800 - 360 * 400)
  })
  it('leaves out sides that have no room', () => {
    expect(around({ x: 0, y: 200, width: 400, height: 600 }, screen)).toEqual([{ x: 0, y: 0, width: 400, height: 200 }])
  })
})

describe('the view of the home screen', () => {
  it.each([[320, 568], [390, 844], [768, 1024], [844, 390], [1280, 720], [2560, 1080]])('fills %i by %i from side to side', (width, height) => {
    const size = { width, height }, camera = wholeIsland(size)
    const from = project(camera, size, 0, 0), to = project(camera, size, 1, 1)
    expect(from.x).toBeLessThanOrEqual(0.001)
    expect(from.y).toBeLessThanOrEqual(0.001)
    expect(to.x).toBeGreaterThanOrEqual(width - 0.001)
    // On an upright screen only open water is below the painting.
    expect(to.y).toBeGreaterThanOrEqual(height * (width > height ? 1 : 0.9) - 0.001)
  })
})
