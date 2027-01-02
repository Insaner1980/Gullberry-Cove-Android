import { SAILS_URL, ATLAS_URL, VOYAGE_URL, NEIGHBOURS_URL, GOLDEN_SAIL, cacheFrame, heldUrl, isVoyage, frameOf, hasFrame, loadImage, loadUnpacked } from '../art/assets.ts'
import { shareOf, WORLD, type Point, type SpeciesDef } from '../content/island.ts'
import { COVE, PINEWOOD, type Island, type Scenery } from '../content/archipelago.ts'
import { drawFerry, drawMill } from './pinewood.ts'
import { middleOf, type LandmarkDef } from '../content/landmarks.ts'
import { PEOPLE } from '../content/people.ts'
import { fitTo, project, RATIO, wholeIsland, type Camera, type Size, type Spot, type Window } from './camera.ts'
import type { Progress } from '../save/progress.ts'
import { celebrate, fly, paintHouse, type Celebration } from './celebration.ts'
import { life, poseFrame, poseOf } from './village.ts'
import { collect, paintingOf } from './dye.ts'
import { sky } from './sky.ts'
import { Effects } from './effects.ts'
import { Pace, STEPS } from './pace.ts'
import { createPainter, type Painter } from './painter.ts'
import type { Place } from '../puzzle/levels.ts'
import type { Look } from '../content/seasons.ts'

type Patch = Spot & { scaleY?: number }
type Bloom = Patch & { radius: number; born: number }
type Spark = Spot & { vx: number; vy: number; born: number; life: number; size: number; colour: string }
/** An animal or a thing that stands on the island, in pixels of the painting. */
type Resident = {
  /** A frame of the shared sheet, or the address of a picture of its own. */
  sprite: string; at: Point; size: number; moves: SpeciesDef['behaviour'] | 'sway' }
type Flake = Spot & { speed: number; sway: number; phase: number; size: number }
/** What the island has of the screen: `open` is free of cards and boxes, `hidden` is the part that nothing of the island shows through. */
export type Openings = { open: Window; hidden: Window | null; home: boolean }

// These characters move to the celebration. Flocks and repeated decorations stay independent.
const CHARACTERS = new Set([...PEOPLE.map((p) => p.id), 'squirrel', 'admiral'])
const MASK = 512
const GROW = 1100
/** How long a newcomer takes to jump onto the island. */
const LAND = 620
/** How long someone jumps after a tap, and how long the sails whirl. */
const HOP = 900
const WHIRL = 3600
/** Fingers hit small animals too. */
const REACH = 20
/** Dots for each pixel of the canvas with the animals. */
const FINEST = 2
/** Tells what moves in every painting. All looks share it, for they show the same island. */
const COLOURS = ['#ffe27a', '#fff6d8', '#9fe0b4', '#ffb35c']
const ease = (t: number): number => 1 - (1 - t) ** 3

type Motion = { dx: number; dy: number; turn: number; face: number }
function movement(moves: Resident['moves'], box: number, t: number): Motion {
  let dx = 0, dy = 0, turn = 0, face = 1
  switch (moves) {
    case 'hop':
      dy = -Math.max(0, Math.sin(t * 5)) * box * (t % 6 < 1.3 ? 0.28 : 0)
      break
    case 'walk':
      dx = Math.sin(t * 0.35) * box * 0.9
      face = Math.cos(t * 0.35) > 0 ? 1 : -1
      dy = -Math.abs(Math.sin(t * 6)) * box * 0.04
      break
    case 'swim':
      dx = Math.sin(t * 0.25) * box * 1.2
      face = Math.cos(t * 0.25) > 0 ? 1 : -1
      dy = Math.sin(t * 1.6) * box * 0.05
      break
    case 'flutter':
      dx = Math.sin(t * 0.8) * box * 1.6
      dy = Math.sin(t * 2.3) * box * 0.6 - box * 0.4
      turn = Math.sin(t * 3) * 0.25
      break
    case 'peek': turn = Math.sin(t * 14) * (t % 5 < 0.8 ? 0.12 : 0); break
    case 'sway': turn = Math.sin(t * 1.3) * 0.035; break
    case 'surface': dy = Math.sin(t * 0.9) * box * 0.08; break
    case 'still': break
  }
  return { dx, dy, turn, face }
}

const FLAKES = 42
/** What is in the air: `leaf` and petals turn as they fall, `snow` is round, and a `spark` floats and glows. When it is `dark`, everything on the island is darker too. */
type Air = { of: 'leaf' | 'snow' | 'spark'; colours: readonly string[]; dark?: true }
const CLEAR: Air = { of: 'leaf', colours: [] }
const AIR: Record<Look, Air> = {
  grey: CLEAR, summer: CLEAR, mist: CLEAR,
  autumn: { of: 'leaf', colours: ['#e2902c', '#c9542a', '#e8b63a'] },
  winter: { of: 'snow', colours: ['#ffffff'] },
  spring: { of: 'leaf', colours: ['#ffd3e2', '#fff0f5'] },
  night: { of: 'spark', colours: ['#ffe98a'], dark: true },
  aurora: { of: 'snow', colours: ['#ffffff'], dark: true },
  heather: { of: 'leaf', colours: ['#c79be0', '#e6c4f0'] },
  sunset: { of: 'spark', colours: ['#ffcf7a'] },
}
const isDark = (look: Look): boolean => AIR[look].dark === true
/** Things on the island are a little larger than life, so they can be seen on a phone. */
const LARGER = 1.25
/** A finished place is new a little beyond its edge. */
const WHOLE = 1.25
/** How far smoke and lamps reach from the middle of a building, in pixels of the painting. */
const NEAR = 170
/** The mended windmill is painted without sails. They turn on their own, around a point of the painting. */
export const SAILS = { url: SAILS_URL, x: 817.5, y: 95, size: 178, speed: 0.35 }

/** The island behind the game. A new look spreads over the old one wherever a set has landed. Above it live the animals, the weather and the sparks. */
export class Scene {
  private readonly painter: Painter
  /** In a level the tiles take most of the time. A phone that slows down there still shows the whole island at its best. */
  private readonly paces = { island: new Pace(), level: new Pace() }
  private pace = this.paces.island
  private painted = 0
  /** When the animals were drawn last. */
  private lived = 0
  /** The size of the screen. Asking the browser for it hundreds of times in a frame is slow. */
  private screen: Size = { width: innerWidth, height: innerHeight }
  private readonly life: HTMLCanvasElement
  private readonly mask = document.createElement('canvas')
  private readonly settledMask = document.createElement('canvas')
  private settledCount = 0
  /** Rises whenever the mask has to be drawn again. */
  private spread = 0
  private looks: Scenery = { island: COVE, base: 'grey', fresh: 'summer' }
  get island(): Island { return this.looks.island }
  private ferry?: HTMLImageElement
  private wheel?: HTMLImageElement
  private restored = new Set<number>()
  private voyage: ImageBitmap | null = null
  private neighbours: ImageBitmap | null = null
  stories: Progress['told'] = {}
  raining = false
  private sprites: ImageBitmap | null = null
  private sails: ImageBitmap | null = null
  private loadId = 0
  private readonly dark = new Map<HTMLImageElement | ImageBitmap, HTMLCanvasElement>()
  private residents: Resident[] = []
  private premium = false
  private readonly born = new Map<string, number>()
  private readonly pictures = new Map<string, HTMLImageElement>()
  private readonly effects = new Effects()
  cottage: Progress['cottage'] = { walls: 0, roof: 0, flowers: false }
  private surprise: 'rainbow' | 'star' | null = null
  private event: (Celebration & { born: number; actors: Set<string> }) | null = null
  /** Chimneys, windows and lamps, in shares of the painting. */
  private homes = this.lights(COVE)
  private lights(island: Island) { return island.landmarks.map(({ area, lights, smoke, moves }) => ({ ...shareOf(middleOf(area)), lights: lights.map(shareOf), smoke: smoke && shareOf(smoke), beam: moves === 'beam' })) }
  /** Where everyone was drawn last, for taps. */
  private readonly drawn = new Map<string, Spot & { box: number }>()
  private readonly poked = new Map<string, number>()
  private readonly turning = { angle: 0.6, at: 0, whirl: -WHIRL }
  private chosen: string | null = null
  private readonly flakes: Flake[] = Array.from({ length: FLAKES }, () => ({ x: Math.random(), y: Math.random(), speed: 0.03 + Math.random() * 0.05, sway: 0.01 + Math.random() * 0.03, phase: Math.random() * 7, size: 2 + Math.random() * 3.5 }))
  private weather: Look = 'grey'
  private drift = 0
  private blooms: Bloom[] = []
  private spreading = true
  private sparks: Spark[] = []
  private camera: Camera = { x: 0.5, y: 0.5, zoom: 1 }
  private travel: { from: Camera; to: Camera; begin: number; ms: number } | null = null
  private view: Window = { x: 0, y: 0, width: 1, height: 1 }
  private hidden: Window | null = null
  private pendingFit: 'queued' | Promise<void> | 'ready' | null = null
  private dirty = true
  private wasCalm = false
  private readonly calm: () => boolean

  constructor(canvas: HTMLCanvasElement, life: HTMLCanvasElement, calm: () => boolean) {
    this.painter = createPainter(canvas, () => { this.dirty = true })
    this.life = life
    this.calm = calm
    this.mask.width = MASK
    this.mask.height = Math.round(MASK * RATIO)
    this.settledMask.width = MASK
    this.settledMask.height = this.mask.height
    this.settledMask.addEventListener('contextrestored', () => {
      this.settledCount = 0
      this.spreading = this.dirty = true
    })
  }
  async load(looks: Scenery): Promise<void> {
    const id = ++this.loadId
    if (looks.island === PINEWOOD) {
      const [wheel, ferry] = await Promise.all([loadImage(PINEWOOD.rotor), loadImage(PINEWOOD.ferry)])
      if (id !== this.loadId) return
      this.wheel = wheel
      this.ferry = ferry
    } else if (!this.sails) {
      const sails = await loadUnpacked(SAILS_URL)
      if (id !== this.loadId) { sails.close(); return }
      this.sails = sails
    }
    await this.painter.prepare(looks)
    if (id !== this.loadId) return
    if (this.island !== looks.island) {
      this.finishMotion()
      this.homes = this.lights(looks.island)
      this.dark.clear()
      this.born.clear()
      this.drawn.clear()
      this.poked.clear()
      this.residents = []
      this.chosen = null
      this.turning.whirl = -WHIRL
      this.camera = wholeIsland(this.screen, looks.island === PINEWOOD)
      if (looks.island === PINEWOOD) {
        this.sails?.close()
        this.sails = null
      }
    }
    this.looks = looks
    // The dark copies are large, and only two seasons need them.
    if (!isDark(looks.base) && !isDark(looks.fresh)) this.dark.clear()
    this.pace.settle()
    this.dirty = true
  }
  /** Draws one moment of a big win, `t` milliseconds after its start, without showing it on the island. For
   * each new kind of shape, gradient or blend the graphics driver first builds a program, which held up a
   * slow phone for 300 ms in the middle of the first win. One stroked line makes the browser smooth the whole
   * picture in another way, with other programs. So the sky is drawn alone as well, for nothing in it is
   * stroked. The canvas must be on the page, or the browser never draws it. `layer` is one of the first two
   * sharpnesses of the moving layer, or the mask under it. */
  rehearse(canvas: HTMLCanvasElement, layer: 0 | 1 | 'mask', t: number, skyOnly: boolean, party: boolean): void {
    const { event, weather, blooms, hidden, looks } = this, now = performance.now()
    this.event = { place: 0, born: now - t, party, rowing: true, speaker: undefined, actors: new Set() }
    // Sails turn and chimneys smoke only where the island is mended. Leaves fall through the sunlight only in autumn.
    this.looks = { ...looks, base: 'summer' }
    // Otherwise it is the weather that the win brings.
    this.weather = party ? 'autumn' : looks.fresh
    const bloom = { x: 0.5, y: 0.5, radius: 0.1, born: now - GROW / 2 }
    this.blooms = [bloom]
    this.hidden = null
    this.burst(this.screen.width / 2, this.screen.height / 2, 6)
    // A new spark is opaque and an older one faint, and each needs a program of its own.
    for (const spark of this.sparks.slice(3)) spark.born -= 200
    this.effects.light([bloom], bloom.born)
    if (layer === 'mask') {
      canvas.width = MASK
      canvas.height = this.mask.height
      this.drawPatch(canvas.getContext('2d')!, bloom, 1)
    } else {
      // An edge that falls between two dots needs another program, so the canvas is as large as in play.
      fitTo(canvas, this.screen, Math.min(STEPS[layer].dots, devicePixelRatio))
      this.drawLife(now, canvas, skyOnly)
    }
    this.effects.clear()
    this.sparks = []
    Object.assign(this, { event, weather, blooms, hidden, looks, spreading: true, dirty: true })
  }
  private sheets: Promise<void> | undefined
  /** Whoever asks while the sheets are on their way waits for the same ones. */
  loadSprites(): Promise<void> {
    this.sheets ??= this.fetchSheets().catch((error: unknown) => { this.sheets = undefined; throw error })
    return this.sheets
  }
  private async fetchSheets(): Promise<void> {
    // Let dialogs use each cached sheet as soon as it is ready, even if another one stalls.
    const sheet = async (url: string, property: string): Promise<ImageBitmap> => {
      const image = await loadUnpacked(url)
      document.documentElement.style.setProperty(property, `url("${heldUrl(url)}")`)
      return image
    }
    const sheets = await collect([
      sheet(ATLAS_URL, '--atlas'), sheet(VOYAGE_URL, '--voyage'), sheet(NEIGHBOURS_URL, '--neighbours'),
    ], (image) => image.close())
    this.sprites = sheets[0]!
    this.voyage = sheets[1]!
    this.neighbours = sheets[2]!
    cacheFrame(this.sprites, 'gull')
    cacheFrame(this.sprites, 'gull-fly')
    cacheFrame(this.voyage, 'pearl')
    if (this.calm()) this.dirty = true
  }

  prepareReward(name: string): void {
    const sheet = isVoyage(name) ? this.voyage : this.sprites
    if (sheet && !heldUrl(`frame:${name}`)) cacheFrame(sheet, name)
  }

  resize(openings: Openings): void {
    this.screen = { width: innerWidth, height: innerHeight }
    this.open(openings)
    this.fit()
  }
  /** Which part of the screen the island has for itself from now on. */
  open({ open, hidden, home }: Openings): void {
    this.view = open
    this.hidden = hidden
    // The win card uncovers the island, but keep the level resolution through the next deal.
    const next = home ? this.paces.island : this.paces.level
    if (this.pace !== next) {
      const dots = this.pace.step.dots
      this.pace = next
      next.settle(home ? undefined : this.paces.island)
      if (next.step.dots !== dots) this.fit()
    }
    this.dirty = true
  }
  /** Gives both canvases as many dots as the device can keep up with. */
  private fit(): void {
    const ratio = Math.min(this.painter.living ? this.pace.step.dots : FINEST, devicePixelRatio)
    fitTo(this.life, this.screen, ratio)
    this.painter.resize(ratio)
    this.pendingFit = null
    this.dirty = true
  }
  /** Whether something of this size around a point of the screen lies wholly behind the box. */
  private behind(x: number, y: number, reach: number): boolean {
    const h = this.hidden
    return h !== null && x - reach > h.x && x + reach < h.x + h.width && y - reach > h.y && y + reach < h.y + h.height
  }

  /** Places finished in earlier levels have the new look from the start. */
  restore(places: readonly (Place & Patch)[]): void {
    this.event = null
    this.surprise = null
    this.restored = new Set(places.map(p => this.island.places.findIndex(place => place === p)))
    this.weather = places.length > 0 ? this.looks.fresh : this.looks.base
    this.blooms = places.map((p) => ({ x: p.x, y: p.y, scaleY: p.scaleY ?? 1, radius: p.size * WHOLE, born: -GROW }))
    this.settledCount = 0
    this.spreading = this.dirty = true
  }
  look(place: Pick<Place, 'x' | 'y' | 'size'>, ms = 1300): void {
    // The place fills the open part of the screen.
    const across = this.view.width / (place.size * 1.9), down = this.view.height / (place.size * 1.7)
    this.move(this.centred(place.x, place.y, Math.max(this.screen.width, Math.min(across, down)) / this.screen.width), ms)
  }
  lookAtAll(ms = 1600, next?: number): void {
    const view = wholeIsland(this.screen, this.island === PINEWOOD)
    if (this.island === PINEWOOD && next !== undefined && this.screen.width < this.screen.height) {
      const edge = .5 / view.zoom
      view.x = Math.min(1 - edge, Math.max(edge, this.island.places[next]!.x))
    }
    this.move(view, ms)
  }
  private centred(x: number, y: number, zoom: number): Camera {
    const width = this.screen.width * zoom
    // The painting reaches both sides of the open part.
    const middle = this.view.x + this.view.width / 2
    const left = Math.min(this.view.x, Math.max(this.view.x + this.view.width - width, middle - x * width))
    return { x: (this.screen.width / 2 - left) / width, y: y + (this.screen.height / 2 - this.view.y - this.view.height / 2) / (width * RATIO), zoom }
  }
  private move(to: Camera, ms: number): void {
    this.dirty = true
    // A new screen size during a flight only changes where it ends.
    if (ms === 0 && this.travel) this.travel.to = to
    else if (ms === 0 || this.calm()) { this.camera = to; this.travel = null } else this.travel = { from: { ...this.camera }, to, begin: performance.now(), ms }
  }

  toScreen(x: number, y: number): Spot {
    return project(this.camera, this.screen, x, y)
  }
  setPremium(owned: boolean): void {
    if (owned === this.premium) return
    this.premium = owned
    this.populate(this.residents.filter((r) => r.sprite !== GOLDEN_SAIL))
  }
  /** Who and what is on the island now. What was not there before jumps in. */
  populate(residents: readonly Resident[]): void {
    if (this.premium) residents = [{ sprite: GOLDEN_SAIL, at: this.island.sail, size: 92, moves: 'surface' }, ...residents]
    if (this.calm()) this.dirty = true
    const before = new Set(this.residents.map((r) => r.sprite))
    const now = performance.now()
    if (before.size > 0) for (const { sprite } of residents) if (!before.has(sprite)) this.born.set(sprite, now)
    this.residents = [...residents].sort((a, b) => a.at[1] - b.at[1])
    // Unpacked beforehand and out of the way, or many at once would hold up a frame.
    for (const { sprite } of residents) if (!hasFrame(sprite) && !this.pictures.has(sprite)) void loadImage(sprite).then(async (image) => {
      await image.decode()
      this.pictures.set(sprite, image)
      if (this.calm()) this.dirty = true
    }).catch(() => undefined)
  }
  pinch(x: number, y: number, ratio: number): void {
    if (this.travel) return
    const base = wholeIsland(this.screen, this.island === PINEWOOD)
    const zoom = Math.min(base.zoom * 3, Math.max(base.zoom, this.camera.zoom * ratio))
    const shift = 1 / this.width - 1 / (this.screen.width * zoom)
    this.camera = zoom === base.zoom ? base : this.inside({
      x: this.camera.x + (x - this.screen.width / 2) * shift,
      y: this.camera.y + (y - this.screen.height / 2) * shift / RATIO, zoom,
    })
    this.dirty = true
  }
  pan(dx: number, dy: number): void {
    if (this.travel) return
    const { width } = this
    this.camera = this.inside({ ...this.camera, x: this.camera.x - dx / width, y: this.camera.y - dy / (width * RATIO) })
    this.dirty = true
  }
  /** Keeps the edges of the painting out of the view. A painting that is smaller than the screen stays where it is. */
  private inside({ x, y, zoom }: Camera): Camera {
    const across = 0.5 / zoom, down = this.screen.height / 2 / (this.screen.width * zoom * RATIO)
    return { x: across < 0.5 ? Math.min(1 - across, Math.max(across, x)) : 0.5, y: down < 0.5 ? Math.min(1 - down, Math.max(down, y)) : this.camera.y, zoom }
  }
  /** Goes so close that a thing at this point of the painting can be moved with a finger, and the painting fills the screen. */
  lookClose(at: Point): void {
    const zoom = Math.max(this.camera.zoom, (0.85 * WORLD.width) / this.screen.width, (1.15 * this.screen.height) / RATIO / this.screen.width)
    this.move(this.inside({ ...shareOf(at), zoom }), 700)
  }
  /** The point of the painting under a point of the screen. */
  toWorld(x: number, y: number): Point {
    const zero = this.toScreen(0, 0), unit = this.unit
    return [Math.round((x - zero.x) / unit), Math.round((y - zero.y) / unit)]
  }
  /** The size of one pixel of the painting on the screen. */
  private get unit(): number { return this.width / WORLD.width }
  private get width(): number { return this.screen.width * this.camera.zoom }
  private shoreLimit = Infinity
  setShoreLimit(y: number): void {
    this.shoreLimit = y
    this.dirty = true
  }

  hit(x: number, y: number): string | null {
    let best: string | null = null, least = Infinity
    for (const { sprite } of this.residents) {
      const d = this.drawn.get(sprite)
      if (!d) continue
      const far = Math.hypot(d.x - x, d.y - d.box / 2 - y)
      if (far < Math.max(REACH, d.box * 0.55) && far < least) { best = sprite; least = far }
    }
    return best
  }
  /** Where someone is on the screen, from the top to the feet. */
  placeOf(sprite: string): { x: number; y: number; below: number } | null {
    const d = this.drawn.get(sprite)
    return d ? { x: d.x, y: d.y - d.box, below: d.y + 6 } : null
  }
  /** The centre of a tap target, even when it is off the side of a phone screen. */
  tipSpot(id: string): (Spot & { box: number }) | null {
    if (id === 'lighthouse' && this.island === COVE) {
      const beacon = this.homes.find((h) => h.beam)!
      return { ...this.toScreen(beacon.x, beacon.y), box: 44 }
    }
    const target = this.drawn.get(id)
    if (target) return { x: target.x, y: target.y - target.box / 2, box: target.box }
    const resident = this.residents.find((r) => r.sprite === id)
    if (!resident) return null
    const at = shareOf(resident.at)
    const spot = this.toScreen(at.x, at.y)
    // Only the offscreen arrow can point to a sprite before it has a hit box.
    if (spot.x >= 0 && spot.x <= this.screen.width) return null
    return { ...spot, box: resident.size * LARGER * this.unit }
  }
  poke(sprite: string): void { this.poked.set(sprite, performance.now()) }
  choose(sprite: string | null): void { this.chosen = sprite; if (this.calm()) this.dirty = true }
  put(sprite: string, at: Point): void {
    if (this.calm()) this.dirty = true
    this.residents = this.residents.map((r) => (r.sprite === sprite ? { ...r, at } : r)).sort((a, b) => a.at[1] - b.at[1])
  }
  wake({ lights, smoke, moves }: LandmarkDef): void {
    if (this.calm()) return
    this.effects.light(lights.map(shareOf))
    if (smoke) this.effects.smoke(shareOf(smoke))
    if (moves === 'sails' || moves === 'wheel') this.turning.whirl = performance.now()
    if (moves === 'beam') this.effects.sweep(shareOf(lights[0]!))
  }
  /** Still as it was found, before anything was mended. */
  isGrey(at: Point): boolean { const { x, y } = shareOf(at); return this.lookAtSpot(x, y, performance.now()) === 'grey' }
  /** Part of a finished set is already there when a saved level goes on. */
  settle(at: Patch, radius: number): void { this.blooms.push({ ...at, radius, born: -GROW }); this.spreading = this.dirty = true }

  /** The spot where set number `index` of `count` lands: outwards from the middle in a sunflower spiral. */
  spot(place: Place & Patch, index: number, count: number): Patch {
    const far = place.size * 0.85 * Math.sqrt((index + 0.4) / count), turn = index * 2.4
    const scaleY = place.scaleY ?? 1
    return { x: place.x + Math.cos(turn) * far, y: place.y + (Math.sin(turn) * far * 0.8 * scaleY) / RATIO, scaleY }
  }
  finish(place: Place, index: number, party: boolean, speaker?: string): void {
    this.restored.add(index)
    this.bloom(place, place.size * WHOLE)
    // The thank-you camera needs Otto on the jetty instead of out on the water.
    const rowing = (index === 0 || party) && speaker !== 'otto'
    this.event = { place: index, born: performance.now(), party, rowing, speaker, actors: new Set() }
    this.weather = this.looks.fresh
    if (!party && !this.calm()) this.look({ ...place, size: place.size * 0.9 }, 790)
    for (const landmark of this.island.landmarks) if (landmark.place === index || party) this.wake(landmark)
  }
  skipShow(): void {
    this.event = null
    this.finishMotion()
    this.dirty = this.spreading = true
  }
  private finishMotion(): void {
    if (this.travel) this.camera = this.travel.to
    this.travel = null
    for (const bloom of this.blooms) bloom.born = -GROW
    this.sparks = []
    this.effects.clear()
  }
  bloom(at: Patch, radius: number): void {
    this.blooms.push({ ...at, radius, born: this.calm() ? -GROW : performance.now() })
    const p = this.toScreen(at.x, at.y)
    this.burst(p.x, p.y, this.hidden ? 6 : 22)
    this.spreading = this.dirty = true
  }
  burst(x: number, y: number, count: number, reach = 1): void {
    if (this.calm()) return
    const now = performance.now()
    for (let i = 0; i < count; i++) {
      const turn = Math.random() * Math.PI * 2, speed = (40 + Math.random() * 190) * reach
      this.sparks.push({ x, y, vx: Math.cos(turn) * speed, vy: Math.sin(turn) * speed - 60, born: now, life: 600 + Math.random() * 700, size: 2 + Math.random() * 4, colour: COLOURS[i % COLOURS.length]! })
    }
  }

  /** A win, a light or sparks are on the screen. `rehearse` would wipe them off. */
  get lively(): boolean { return this.event !== null || this.effects.active || this.sparks.length > 0 }
  tileTapped(): void { this.paces.level.tap(performance.now()) }
  get slowBoard(): boolean { return this.paces.level.step.dots === 1 }

  private syncMotion(calm: boolean): void {
    if (calm === this.wasCalm) return
    this.wasCalm = calm
    this.dirty = true
    if (!calm) return
    // CSS motion rules do not affect animations started with Element.animate().
    for (const animation of document.getAnimations()) {
      if (!(animation instanceof CSSAnimation || animation instanceof CSSTransition)) animation.cancel()
    }
    this.finishMotion()
  }
  private advanceCamera(now: number): void {
    if (!this.travel) return
    const t = Math.min(1, (now - this.travel.begin) / this.travel.ms)
    const e = t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2
    const { from, to } = this.travel
    this.camera = { x: from.x + (to.x - from.x) * e, y: from.y + (to.y - from.y) * e, zoom: from.zoom + (to.zoom - from.zoom) * e }
    if (t >= 1) this.travel = null
    this.dirty = true
  }
  frame(now: number, suspended: boolean): void {
    // Redraw after a resize or a scene change, but leave the island still under a dialog.
    if (suspended && !this.dirty) return
    const calm = this.calm()
    this.syncMotion(calm)
    // Even a still island shares the renderer with the board. Sample the frames
    // between matches too, without repainting a still view on every frame.
    const dots = this.pace.step.dots
    if (this.painter.living && (!calm || this.hidden) && this.pace.watch(now) && this.pace.step.dots !== dots) this.pendingFit = 'queued'
    if (calm && !this.dirty && !this.travel && !this.spreading && !this.pendingFit && !this.effects.active && !this.sparks.length) return
    // A camera step repaints both layers, so respect their shared frame budget.
    if (this.travel && !this.dirty && now - this.lived < this.pace.step.animals) return
    this.advanceCamera(now)
    if (this.hidden && !this.travel && this.pace.picking(now, this.lived)) return
    if (!this.dirty && this.pace.waitForTile(now, this.lived)) return
    // Resizing right after a patch or camera move can block input while WebGL
    // finishes the old buffer. Leave the board running while the GPU catches up.
    if (this.pendingFit && !this.spreading && !this.travel && this.pace.canResize(now)) {
      if (this.pendingFit === 'queued' && this.painter.finishFrame) {
        const done = this.painter.finishFrame()
        this.pendingFit = done
        void done.then(() => { if (this.pendingFit === done) this.pendingFit = 'ready' })
      }
      if (this.pendingFit instanceof Promise) return
      this.fit()
    }
    if (!this.dirty && !this.spreading && !this.event && !this.effects.active && !this.sparks.length &&
        now - this.lived < this.pace.idleInterval(!!this.hidden)) return
    const growing = this.blooms.some((b) => now - b.born < GROW)
    const moves = this.painter.living && !calm
    // A growing patch follows the painting's pace, including one last frame at full size.
    const elapsed = now - this.painted
    const nextPatch = this.spreading && (!growing || !moves || elapsed >= Math.min(60, this.pace.step.every))
    const paints = this.dirty || nextPatch || (moves && elapsed >= this.pace.step.every)
    if (paints) {
      if (this.spreading || growing) { this.drawMask(now); this.spreading = growing }
      this.dirty = false
      this.paint(now, moves)
    }
    if (paints || now - this.lived >= Math.max(this.hidden ? 50 : 16, this.pace.step.animals)) this.drawLife(now)
  }
  private paint(now: number, moves: boolean): void {
    if (!this.sails && this.island === COVE) return
    const { width } = this, { x, y } = this.toScreen(0, 0)
    this.painter.paint({ screen: this.screen, left: x, top: y, width, height: width * RATIO, looks: this.looks, mask: this.mask, spread: this.spread, time: moves ? now / 1000 : 0, hidden: this.hidden })
    this.painted = now
  }

  private drawMask(now: number): void {
    // Keep the finished prefix in draw order. Only the growing patches change during a win.
    const settled = this.settledMask.getContext('2d')!
    if (!this.settledCount) settled.clearRect(0, 0, MASK, this.mask.height)
    while (this.settledCount < this.blooms.length && now - this.blooms[this.settledCount]!.born >= GROW) {
      this.drawPatch(settled, this.blooms[this.settledCount++]!, 1)
    }
    settled.resetTransform()
    const mask = this.mask.getContext('2d')!
    mask.clearRect(0, 0, MASK, this.mask.height)
    if (this.settledCount) mask.drawImage(this.settledMask, 0, 0)
    for (let i = this.settledCount; i < this.blooms.length; i++) {
      const b = this.blooms[i]!
      this.drawPatch(mask, b, ease(Math.min(1, Math.max(0, (now - b.born) / GROW))))
    }
    mask.resetTransform()
    this.spread++
  }
  private drawPatch(mask: CanvasRenderingContext2D, b: Bloom, scale: number): void {
    const r = b.radius * MASK * scale
    if (r <= 0) return
    mask.setTransform(1, 0, 0, b.scaleY ?? 1, b.x * MASK, b.y * this.mask.height)
    const g = mask.createRadialGradient(0, 0, r * 0.45, 0, 0, r)
    g.addColorStop(0, '#fff'); g.addColorStop(1, 'rgba(255,255,255,0)')
    mask.fillStyle = g
    mask.fillRect(-r, -r, r * 2, r * 2)
  }
  private drawRings(pen: CanvasRenderingContext2D, now: number): void {
    pen.globalCompositeOperation = 'lighter'
    for (const b of this.blooms) {
      const t = (now - b.born) / GROW
      if (t >= 1 || t < 0) continue
      const p = this.toScreen(b.x, b.y)
      pen.strokeStyle = `rgba(255, 226, 130, ${0.7 * (1 - t)})`
      pen.lineWidth = 10 * (1 - t) + 1
      pen.beginPath()
      const radius = b.radius * this.width * ease(t)
      pen.ellipse(p.x, p.y, radius, radius * (b.scaleY ?? 1), 0, 0, Math.PI * 2)
      pen.stroke()
    }
    pen.globalCompositeOperation = 'source-over'
  }

  /** At night the things on the island are darker too. */
  private lookAtSpot(x: number, y: number, now: number): Look {
    const fresh = this.blooms.some((b) => now - b.born >= GROW && Math.hypot(b.x - x, (b.y - y) * RATIO / (b.scaleY ?? 1)) < b.radius * 0.8)
    return fresh ? this.looks.fresh : this.looks.base
  }
  private darkened(image: HTMLImageElement | ImageBitmap): HTMLCanvasElement {
    let dark = this.dark.get(image)
    if (!dark) {
      dark = document.createElement('canvas')
      dark.width = image.width
      dark.height = image.height
      const pen = dark.getContext('2d')!
      pen.drawImage(image, 0, 0)
      pen.globalCompositeOperation = 'source-atop'
      pen.fillStyle = 'rgba(24, 32, 96, 0.52)'
      pen.fillRect(0, 0, dark.width, dark.height)
      this.dark.set(image, dark)
    }
    return dark
  }
  /** Compose a full-resolution print off screen, even on a portrait phone. Never move the live camera. */
  async postcard(canvas: HTMLCanvasElement, season?: Look, preview?: Resident): Promise<void> {
    const id = this.loadId
    const island = this.island
    const { width, height } = WORLD
    canvas.width = width
    canvas.height = height
    const pen = canvas.getContext('2d')!
    const paint = async (look: Look): Promise<void> => {
      const image = await paintingOf(look, island)
      try { pen.drawImage(image, 0, 0, width, height) } finally { image.close() }
    }
    await this.loadSprites()
    if (season) await paint(season)
    else {
      pen.drawImage(this.mask, 0, 0, width, height)
      pen.globalCompositeOperation = 'source-in'
      await paint(this.looks.fresh)
      pen.globalCompositeOperation = 'destination-over'
      await paint(this.looks.base)
      pen.globalCompositeOperation = 'source-over'
    }
    const now = performance.now()
    if (id !== this.loadId) throw Error('Postcard interrupted')
    const hub = shareOf([SAILS.x, SAILS.y])
    const look = season ?? this.lookAtSpot(hub.x, hub.y, now)
    if (island === COVE && this.sails && look !== 'grey') {
      pen.save()
      pen.translate(SAILS.x, SAILS.y)
      pen.rotate(this.turning.angle)
      pen.drawImage(isDark(look) ? this.darkened(this.sails) : this.sails, -SAILS.size / 2, -SAILS.size / 2, SAILS.size, SAILS.size)
      pen.restore()
    }
    const print = season ?? true
    this.drawCelebration(pen, now, print)
    for (const [i, resident] of this.residents.entries()) {
      if (!hasFrame(resident.sprite) && !this.pictures.has(resident.sprite)) this.pictures.set(resident.sprite, await loadImage(resident.sprite))
      this.drawResident(pen, resident, i, now, print)
    }
    if (preview) this.drawResident(pen, preview, this.residents.length, now, print)
    if (season === 'aurora' || (!season && this.weather === 'aurora')) sky(pen, WORLD, 'aurora', 3, false, 1)
  }

  private neighbourSheet(look: Look): ImageBitmap | HTMLCanvasElement | null {
    if (this.hidden || !this.neighbours) return null
    return isDark(look) ? this.darkened(this.neighbours) : this.neighbours
  }
  private drawCelebration(pen: CanvasRenderingContext2D, now: number, print?: Look | true): void {
    if (this.island === PINEWOOD) {
      this.drawPinewood(pen, now, print)
      return
    }
    const { walls, roof, flowers } = this.cottage
    if (this.hidden && !this.event && !walls && !roof && !flowers) return
    const origin = this.toScreen(0, 0)
    pen.save()
    if (!print) {
      pen.translate(origin.x, origin.y)
      pen.scale(this.unit, this.unit)
    }
    const event = print ? null : this.event
    // A short animation such as Saga's dive can end before the celebration does.
    event?.actors.clear()
    const draw = (id: string, x: number, y: number, width: number, angle = 0): void => {
      const image = isVoyage(id) ? this.voyage : this.sprites
      if (!image || width <= 0) return
      const actor = id === 'oars' ? 'otto' : id
      if (event && CHARACTERS.has(actor)) {
        if (actor === event.speaker || event.actors.has(actor)) return
        event.actors.add(actor)
      }
      const [sx, sy, w, h] = frameOf(id), height = h * width / w
      pen.save()
      pen.translate(x, y)
      pen.rotate(angle)
      pen.drawImage(image, sx, sy, w, h, -width / 2, -height, width, height)
      pen.restore()
    }
    const look = typeof print === 'string' ? print : this.weather
    const restored = (x: number, y: number): boolean => typeof print === 'string' || !this.isGrey([x, y])
    if ((walls || roof || flowers) && restored(720, 330)) paintHouse(pen, this.cottage, draw)
    const atlas = this.neighbourSheet(look)
    if (atlas) life(pen, draw, atlas, this.stories, look, this.calm() ? 0 : now / 1000, restored, event?.rowing ?? false)
    if (event) {
      const t = this.calm() ? 1.6 : Math.max(0, (now - event.born) / 1000)
      celebrate(pen, draw, event, t, this.looks.fresh)
    }
    pen.restore()
  }

  private drawVillage(pen: CanvasRenderingContext2D, at: (x: number, y: number) => Spot, now: number): void {
    this.drawRings(pen, now)
    if (this.island === COVE) this.drawSails(pen, now)
    if (this.looks.fresh === 'heather' && !this.hidden) this.effects.dusk(pen, this.homes, at, this.unit)
    this.drawCelebration(pen, now)
    for (const [i, r] of this.residents.entries()) this.drawResident(pen, r, i, now)
    if (!this.calm()) for (const [i, home] of this.homes.entries()) {
      const p = at(home.x, home.y)
      if (this.behind(p.x, p.y, NEAR * this.unit)) continue
      const look = this.lookAtSpot(home.x, home.y, now)
      const dusk = this.looks.fresh === 'heather' || look === 'heather' || look === 'sunset'
      if (look !== 'grey') this.effects.live(pen, home, isDark(look) || dusk, at, this.unit, now / 1000 + i * 2.3)
    }
  }
  private drawLife(now: number, canvas = this.life, skyOnly = false): void {
    this.lived = now
    const pen = canvas.getContext('2d')!
    const ratio = canvas.width / this.screen.width
    pen.setTransform(ratio, 0, 0, ratio, 0, 0)
    pen.clearRect(0, 0, this.screen.width, this.screen.height)
    const at = (x: number, y: number): Spot => this.toScreen(x, y)
    if (!skyOnly) this.drawVillage(pen, at, now)
    this.effects.draw(pen, at, this.unit, now)
    this.drawWeather(pen, now)
    pen.globalCompositeOperation = 'lighter'
    this.sparks = this.sparks.filter((s) => now - s.born < s.life)
    for (const s of this.sparks) {
      const t = (now - s.born) / 1000, left = 1 - (now - s.born) / s.life
      pen.globalAlpha = left
      pen.fillStyle = s.colour
      pen.beginPath()
      pen.arc(s.x + s.vx * t, s.y + s.vy * t + 130 * t * t, s.size * left, 0, Math.PI * 2)
      pen.fill()
    }
    pen.globalAlpha = 1
    pen.globalCompositeOperation = 'source-over'
  }
  private drawPinewood(pen: CanvasRenderingContext2D, now: number, print?: Look | true): void {
    if (!this.wheel || !this.ferry) return
    const still = this.calm() || !!print
    const event = this.event
    const ready = (i: number) => typeof print === 'string' || this.looks.base !== 'grey' || this.restored.has(i)
    const image = (sprite: HTMLImageElement, index: number) => {
      const p = PINEWOOD.places[index]!
      return isDark(typeof print === 'string' ? print : this.lookAtSpot(p.x, p.y, now)) ? this.darkened(sprite) : sprite
    }
    pen.save()
    if (!print) {
      const origin = this.toScreen(0, 0)
      pen.translate(origin.x, origin.y)
      pen.scale(this.unit, this.unit)
    }
    if (ready(1)) {
      const wheel = this.turning
      const fast = Math.max(0, 1 - (now - wheel.whirl) / WHIRL)
      if (!still) wheel.angle -= Math.min(.1, (now - wheel.at) / 1000) * (.52 + fast * 4)
      wheel.at = now
      drawMill(pen, image(this.wheel, 1), wheel.angle)
    }
    if (ready(0)) {
      const arrival = !still && event?.place === 0 && this.looks.base === 'grey' ? Math.min(1, (now - event.born) / 1700) : 1
      drawFerry(pen, image(this.ferry, 0), still ? 0 : now / 1000, arrival)
    }
    pen.restore()
  }
  private drawSails(pen: CanvasRenderingContext2D, now: number): void {
    const { x, y } = shareOf([SAILS.x, SAILS.y])
    const look = this.lookAtSpot(x, y, now)
    if (!this.sails || look === 'grey') return
    const p = this.toScreen(x, y), size = SAILS.size * this.unit
    if (this.behind(p.x, p.y, size / 2)) return
    // After a tap they whirl and slow down again.
    const sails = this.turning, fast = Math.max(0, 1 - (now - sails.whirl) / WHIRL)
    if (!this.calm()) sails.angle += Math.min(0.1, (now - sails.at) / 1000) * SAILS.speed * (1 + 24 * fast * fast)
    sails.at = now
    pen.save()
    pen.translate(p.x, p.y)
    pen.rotate(sails.angle)
    pen.drawImage(isDark(look) ? this.darkened(this.sails) : this.sails, -size / 2, -size / 2, size, size)
    pen.restore()
  }
  private drawResident(pen: CanvasRenderingContext2D, r: Resident, index: number, now: number, print?: Look | true): void {
    if (!print && this.event?.actors.has(r.sprite)) {
      this.drawn.delete(r.sprite)
      return
    }
    if (this.neighbours) {
      const pose = poseOf(r.sprite, this.calm() ? 0 : now / 1000)
      if (pose !== undefined) {
        this.paintResident(pen, r, index, now, print, this.neighbours, poseFrame(pose))
        return
      }
    }
    const own = this.pictures.get(r.sprite)
    if (own) {
      this.paintResident(pen, r, index, now, print, own, [0, 0, own.naturalWidth, own.naturalHeight])
      return
    }
    const voyage = isVoyage(r.sprite)
    const sheet = voyage ? this.voyage : this.sprites
    if (sheet && (voyage || hasFrame(r.sprite))) this.paintResident(pen, r, index, now, print, sheet, frameOf(r.sprite))
  }
  private residentMotion(r: Resident, index: number, now: number, box: number): Motion {
    const t = this.calm() ? 0 : now / 1000 + index * 1.7
    const motion = movement(r.moves, box, t)
    if (!this.hidden && !this.calm()) {
      if (r.sprite === 'hare') {
        const jump = Math.min(1, t % 12 / 1.8)
        motion.dx = Math.sin(jump * Math.PI) * box * .85
        motion.dy = -Math.abs(Math.sin(jump * Math.PI * 4)) * box * .31
        if (jump > .5 && jump < 1) motion.face = -1
      }
      if (r.sprite === 'owl' || r.sprite === 'roedeer') {
        motion.turn = Math.sin(Math.min(t % 8, 1.8) * Math.PI / 1.8) * .1
      }
    }
    if (r.sprite === 'squirrel' && !this.calm()) {
      const run = Math.min(1, t % 13 / 2.3)
      motion.dx = Math.sin(run * Math.PI) * box * 1.65
      motion.dy -= Math.abs(Math.sin(run * Math.PI * 4)) * box * 0.45
      motion.face = run > 0.5 && run < 1 ? -1 : 1
    }
    if (r.sprite === 'otters') motion.turn += Math.sin(t * 2.8) * 0.11
    if (r.sprite.endsWith('/toyboat-after.webp') && !this.calm()) {
      motion.dx = Math.sin(t * 0.45) * box * 0.86
      motion.dy = Math.sin(t * 2.1) * box * 0.09
      motion.turn = Math.sin(t * 1.7) * 0.12
    }
    if (r.sprite.endsWith('/pinwheel-after.webp')) motion.turn = t * 1.6
    const hop = this.calm() ? 1 : Math.min(1, (now - (this.poked.get(r.sprite) ?? -HOP)) / HOP)
    if (hop < 1) {
      motion.dy -= Math.abs(Math.sin(hop * Math.PI * 2)) * box * 0.42 * (1 - hop)
      motion.turn += Math.sin(hop * 22) * 0.16 * (1 - hop)
    }
    return motion
  }
  private paintResident(
    pen: CanvasRenderingContext2D, r: Resident, index: number, now: number, print: Look | true | undefined,
    sheet: ImageBitmap | HTMLImageElement, [sx, sy, sw, sh]: ReturnType<typeof frameOf>,
  ): void {
    const share = shareOf(r.at)
    const p = print ? { x: r.at[0], y: r.at[1] } : this.toScreen(share.x, share.y)
    const box = r.size * LARGER * (print ? 1 : this.unit)
    if (!print && (r.sprite === 'pearl' || r.sprite === 'message') && this.camera.zoom <= wholeIsland(this.screen, this.island === PINEWOOD).zoom) {
      p.y = Math.min(p.y, this.shoreLimit - 14 - Math.max(0, 24 - box / 2))
    }
    // A newcomer falls from above and springs a little.
    const landing = print || this.calm() ? 1 : Math.min(1, (now - (this.born.get(r.sprite) ?? -LAND)) / LAND)
    const motion = this.residentMotion(r, index, now, box)
    const x = p.x + motion.dx
    let y = p.y + motion.dy - (1 - ease(landing)) * box * 1.4
    if (r.sprite === this.chosen && !this.calm()) y -= (1 + Math.sin(now / 190)) * box * 0.05
    if (!print && (x < -box || x > this.screen.width + box || y < -box || y > this.screen.height + box || this.behind(x, y, box * 2.5))) { this.drawn.delete(r.sprite); return }
    if (!print) this.drawn.set(r.sprite, { x, y, box })
    if (r.sprite === this.chosen) {
      pen.fillStyle = 'rgba(255, 226, 122, 0.55)'
      pen.strokeStyle = '#53411b'
      pen.lineWidth = 5
      pen.beginPath()
      pen.ellipse(p.x, p.y - box * 0.06, box * 0.62, box * 0.26, 0, 0, Math.PI * 2)
      pen.fill()
      pen.stroke()
      pen.strokeStyle = '#fff6d8'
      pen.lineWidth = 3
      pen.stroke()
    }
    const look = typeof print === 'string' ? print : this.lookAtSpot(share.x, share.y, now)
    const image = isDark(look) ? this.darkened(sheet) : sheet
    const scale = (box / Math.max(sw, sh)) * (landing < 1 ? ease(landing) * (1 + 0.35 * Math.sin(landing * Math.PI)) : 1)
    pen.save()
    pen.translate(x, y)
    pen.rotate(motion.turn)
    pen.scale(motion.face * scale, scale)
    pen.drawImage(image, sx, sy, sw, sh, -sw / 2, -sh, sw, sh)
    pen.restore()
  }
  onShore(level: number): void {
    if (isDark(this.weather)) this.surprise = 'star'
    else this.surprise = level > 2 && level % 6 === 3 ? 'rainbow' : null
  }

  private drawWeather(pen: CanvasRenderingContext2D, now: number): void {
    const cycle = now / 1000 % 84
    const outside = !this.hidden && !this.calm() && !this.event
    const shower = outside && (this.weather === 'summer' || this.weather === 'spring' || this.weather === 'mist')
    this.raining = shower && cycle > 34 && cycle < 43
    if (!this.hidden && !this.calm()) {
      const finale = this.event?.party ? Math.max(0, (now - this.event.born) / 1000) : undefined
      sky(pen, this.screen, this.weather, now / 1000, this.raining, finale)
    }
    // Two distant gulls glide between gusts over the open island.
    if (outside && !this.raining && !isDark(this.weather)) {
      const t = now / 1000 % 23
      if (t < 9) {
        const x = t / 9 * (this.screen.width + 142) - 36
        const y = this.screen.height * .24 + Math.sin(t * .75) * 14
        fly(pen, x, y, t * 7 + Math.sin(t * 2) * 3)
        fly(pen, x - 58, y + 18, t * 7 + Math.sin(t * 2 - .8) * 3)
      }
    }
    if (this.surprise === 'rainbow' || (shower && cycle > 43 && cycle < 57)) this.drawRainbow(pen, cycle)
    if (this.surprise === 'star' && !this.calm()) this.drawStar(pen, now / 1000 % 12)
    const air = AIR[this.weather]
    if (air.colours.length > 0 && !this.calm()) this.drawFlakes(pen, now, air)
  }
  private drawRainbow(pen: CanvasRenderingContext2D, cycle: number): void {
    const centre = this.toScreen(0.5, 0.29)
    pen.save()
    pen.globalAlpha = this.surprise === 'rainbow' ? 0.24 : 0.31 * Math.sin((cycle - 43) / 14 * Math.PI)
    pen.globalCompositeOperation = 'screen'
    pen.lineWidth = 6 * this.unit
    for (const [i, colour] of ['#ff4a49', '#ffbc49', '#ffe65a', '#58f291', '#5bcaff', '#c784ff'].entries()) {
      pen.strokeStyle = colour
      pen.beginPath()
      pen.arc(centre.x, centre.y, (247 - 5 * i) * this.unit, -2.95, -0.19)
      pen.stroke()
    }
    pen.restore()
  }
  private drawStar(pen: CanvasRenderingContext2D, t: number): void {
    if (t >= 1) return
    const x = this.screen.width * (0.25 + 0.37 * t), y = this.screen.height * (0.03 + 0.19 * t)
    pen.save()
    pen.globalAlpha = Math.sin(t * Math.PI)
    const tail = pen.createLinearGradient(x - 100, y - 36, x, y)
    tail.addColorStop(0, '#fff0'); tail.addColorStop(1, '#fff5c3')
    pen.strokeStyle = tail
    pen.lineWidth = 2
    pen.beginPath()
    pen.moveTo(x - 100, y - 36)
    pen.lineTo(x, y)
    pen.stroke()
    pen.restore()
  }
  private drawFlakes(pen: CanvasRenderingContext2D, now: number, { of, colours }: Air): void {
    const glow = of === 'spark'
    const radius = glow ? 0.6 : 0.7
    const step = Math.min(0.05, now / 1000 - this.drift)
    this.drift = now / 1000
    for (const [i, f] of this.flakes.entries()) {
      const t = now / 1000 + f.phase
      f.y = glow ? (f.y + Math.sin(t * 0.7) * 0.0004 + 1) % 1 : (f.y + f.speed * step) % 1
      const wind = of === 'snow' ? Math.sin(t * 0.48) * 0.07 : 0
      const x = ((f.x + wind + Math.sin(t * 0.8) * f.sway + (glow ? 0 : t * 0.006)) % 1) * this.screen.width, y = f.y * this.screen.height
      if (this.behind(x, y, f.size)) continue
      pen.globalAlpha = glow ? Math.max(0, Math.sin(t * 1.6)) * 0.9 : 0.85
      pen.fillStyle = colours[i % colours.length]!
      pen.beginPath()
      if (of !== 'leaf') pen.arc(x, y, f.size * radius, 0, Math.PI * 2)
      else pen.ellipse(x, y, f.size * 1.5, f.size * (0.35 + Math.abs(Math.sin(t * 1.7)) * 0.6), t, 0, Math.PI * 2)
      pen.fill()
    }
    pen.globalAlpha = 1
  }
}
