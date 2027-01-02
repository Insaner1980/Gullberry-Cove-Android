import { hold, loadImage, UI_URL } from '../art/assets.ts'
import type { Scene } from '../island/scene.ts'
import type { KeyValueStore } from '../platform/platform.ts'
import { CHAPTER, GILDED_EVERY, planFor } from '../puzzle/levels.ts'
import { Pile, type Tile, type Wrap } from '../puzzle/rules.ts'
import { Covered, LARGE, TILE_BASE } from './covered.ts'
import { h, nextFrame, picture } from './dom.ts'
import { coin, presentSteps, wideButton } from './parts.ts'

/** The first time a phone meets a new kind of shadow, gradient or blend, its graphics driver builds a program
 * for it, and nothing on the screen moves meanwhile. In the first levels this added up to seconds, in pieces
 * of up to 300 ms. The driver keeps the programs, so every effect is shown once, all but invisible, before it
 * is needed: what the level at hand can show while the loading sign is up, and the rest a few levels ahead,
 * whenever the player rests. This is needed only once on each installation. */
async function onStage(parts: readonly HTMLElement[], ...acts: readonly (() => void)[]): Promise<void> {
  const stage = h('div', { class: 'rehearsal-stage', 'aria-hidden': 'true', inert: true }, ...parts)
  stage.style.setProperty('--tile', `${SIDE}px`)
  await inTime(Promise.all([...stage.querySelectorAll('img')].map((image) => arrived(image))))
  document.body.append(stage)
  try {
    for (const act of acts) {
      act()
      await nextFrame()
    }
    // The next frame begins when the last one has been handed over.
    await nextFrame()
  } finally { stage.remove() }
}
/** A picture that is still on its way has no address yet, and its effect must not pass for a shown one. */
async function arrived(image: HTMLImageElement): Promise<void> {
  if (!image.src) await new Promise((come) => { image.addEventListener('load', come, { once: true }) })
  await image.decode()
}
/** A picture that never arrives must not keep the game closed. The next start then tries again. */
const inTime = <T>(pictures: Promise<T>): Promise<T> => Promise.race([pictures, new Promise<never>((_, fail) => setTimeout(() => fail(new Error('The pictures are late')), LATE))])
const LATE = 4000

const SIDE = 56
const tile = (look: string, wrap?: Wrap): HTMLElement => h('span', { class: `tile ${look}`, ...(wrap && { 'data-wrap': wrap }) }, h('span', { class: 'face' }, coin(), wrap && picture(UI_URL.coin, `wrap-art ${wrap}`)))

/** A part that grows as it flies is painted at another size and needs programs of its own. */
const fly = (node: HTMLElement): void => { node.animate([{ transform: 'translate(3px, 4px) scale(.2)', opacity: 0 }, { transform: 'translate(20px, 30px) scale(1.15)', opacity: 1 }], 100) }
const show = (parts: () => HTMLElement[]) => (): Promise<void> => {
  const moving = parts()
  return onStage([...parts(), ...moving], () => moving.forEach(fly))
}

/** The shaded part of a pile with these covers on its tiles. Without ids `paint` draws all of it. */
async function coveredPile(wraps: readonly (Wrap | undefined)[]): Promise<{ canvas: HTMLCanvasElement; paint: (...ids: number[]) => void }> {
  const base = h('img', { src: TILE_BASE })
  const [art, small] = await Promise.all([loadImage(UI_URL.coin), createImageBitmap(await hold(UI_URL.coin)), base.decode()])
  const below = wraps.map((wrap, id): Tile => ({ id, x: id * 2, y: 0, z: 0, kind: 'coin', ...(wrap && { wrap }) }))
  const pile = new Pile({ tiles: [...below, ...below.map((t): Tile => ({ id: t.id + below.length, x: t.x, y: 1, z: 1, kind: 'coin' }))] })
  const nodes = new Map(pile.tiles.map((t) => [t.id, h('button', { class: t.id ? 'tile' : 'tile wished' })]))
  const covered = new Covered(pile, base, new Map<string, HTMLImageElement | ImageBitmap>([['coin', small], ...wraps.map((wrap) => [`wrap:${wrap}`, art] as const)]))
  return { canvas: covered.canvas, paint: (...ids) => { covered.draw(pile, nodes, SIDE, 0, SIDE, below.length, 4, ids.length ? ids.map((id) => pile.tiles[id]!) : undefined) } }
}

/** A pick repaints one tile, two neighbours or a few that lie far apart. Each needs another way of clipping. */
const pileOf = (wraps: readonly (Wrap | undefined)[], ...ids: number[]) => async (): Promise<void> => {
  const pile = await inTime(coveredPile(wraps))
  await onStage([pile.canvas], () => pile.paint(), ...(ids.length ? [() => pile.paint(...ids)] : []))
}
const PLAIN = Array<undefined>(6).fill(undefined)
/** A cover is drawn on a free tile and in the shaded part of a pile. */
const covers = (wrap: Wrap, count: (plan: Plan) => number): Part[] => {
  const from = firstWith((plan) => count(plan) > 0)
  return [
    { name: wrap, from, rehearse: show(() => [wrap === 'parcel' ? tile('secret') : tile('', wrap)]) },
    { name: `pile:${wrap}`, from, rehearse: pileOf([wrap]) },
  ]
}

/** The light, sparks and leaves of a win, `t` ms after it. The island must be loaded. */
const win = (party: boolean, t: number, skyOnly: boolean) => async (scene: Scene): Promise<void> => {
  await inTime(scene.loadSprites())
  const layers = ([0, 1, 'mask'] as const).map((layer) => ({ layer, canvas: h('canvas') }))
  await onStage(layers.map(({ canvas }) => canvas), ...layers.map(({ layer, canvas }) => () => {
    scene.rehearse(canvas, layer, t, skyOnly, party)
    // The browser may put a picture off and then drop it. It must finish one that is read.
    canvas.getContext('2d')!.getImageData(0, 0, 1, 1)
  }))
  // Large pictures would otherwise stay in the memory of a small phone for a while.
  for (const { canvas } of layers) canvas.width = 0
}

type Plan = ReturnType<typeof planFor>
const firstWith = (has: (plan: Plan) => boolean): number => { let level = 1; while (!has(planFor(level))) level++; return level }
/** In the order in which a player meets them, with the first level that can show each. */
type Part = { name: string; from: number; rehearse: (scene: Scene) => Promise<void>; island?: true }
const winParts = (name: string, from: number, party: boolean, t: number): Part[] => [false, true].map((skyOnly) =>
  ({ name: skyOnly ? `${name}:sky` : name, from, rehearse: win(party, t, skyOnly), island: true }))
const PARTS: readonly Part[] = ([
  // What the first level shows between the deal and the card after the win. In small groups, so that the
  // rest of the start gets its turns between them. The first group needs no pictures and can begin at once.
  { name: 'marks', from: 1, rehearse: show(() => [h('span', { class: 'match-flash' }), h('span', { class: 'light' }), h('b', { class: 'pop', text: '+1' }), h('div', { class: 'combo' }, h('b', { text: 'x2' }), h('i'))]) },
  { name: 'tiles', from: 1, rehearse: show(() => ['', 'shelved'].map((look) => tile(look))) },
  { name: 'wished', from: 1, rehearse: show(() => ['wished', 'wished shelved matching'].map((look) => tile(look))) },
  { name: 'chips', from: 1, rehearse: show(() => [h('span', { class: 'flying-coin' }, coin()), ...['wish-chip', 'wish-chip pip-light', 'purse'].map((look) => h('span', { class: look }, coin(), h('b', { text: '9' })))]) },
  { name: 'speech', from: 1, rehearse: show(() => [h('div', { class: 'pip-line speaking' }, h('span', { class: 'pip-speech', text: 'Ahoy!' }))]) },
  { name: 'card', from: 1, rehearse: show(() => [h('div', { class: 'end-card' }, h('p', { class: 'earned' }, coin(), h('b', { text: '+9' })), presentSteps(1, 2), wideButton('Continue', 'primary', () => undefined))]) },
  ...winParts('win', 1, false, 300),
  { name: 'treasure', from: 2, rehearse: show(() => [h('div', { class: 'combo treasure' }, h('b', { text: 'x5' }), h('span', { text: '1/3' }), h('i'))]) },
  { name: 'gift', from: firstWith((plan) => plan.gifts > 0), rehearse: show(() => [tile('gift')]) },
  ...[[], [1], [0, 1], [0, 2, 5]].map((ids): Part => ({ name: `pile:${ids.join()}`, from: firstWith((plan) => plan.layers.reduce((a, b) => a + b) >= LARGE), rehearse: pileOf(PLAIN, ...ids) })),
  { name: 'gilded', from: GILDED_EVERY, rehearse: show(() => [tile('gilded')]) },
  ...covers('parcel', (plan) => plan.parcels),
  // The light is faint at first and at its full strength after 1.5 seconds.
  ...winParts('finale', CHAPTER, true, 300),
  ...winParts('finale:late', CHAPTER, true, 1500),
  ...covers('rope', (plan) => plan.ropes),
  ...covers('ice', (plan) => plan.ice),
  ...covers('lock', (plan) => plan.locks),
  ...covers('key', (plan) => plan.locks),
  { name: 'tide', from: firstWith((plan) => plan.tide), rehearse: show(() => [h('div', { class: 'tide high' }, h('i'))]) },
] satisfies Part[]).sort((a, b) => a.from - b.from)

const REHEARSED_KEY = 'finnvek.gullberryCove.rehearsed.v2'
/** The driver writes new programs to the memory of the phone within four seconds. Only then are they safe. */
const KEPT = 5000
/** How long the player must have left the screen alone, in milliseconds, and how many levels ahead is soon enough. */
const REST = 1500
const AHEAD = 4

/** A new browser or system version may drop the programs, and both are named in the user agent. Effects also work
 * without a rehearsal, so nothing here may stop the game. */
export function createRehearsal(storage: KeyValueStore) {
  const setup = navigator.userAgent
  /** Finished so long ago that the phone has kept the programs. */
  const safe = new Set<string>()
  try {
    const kept = JSON.parse(storage.get(REHEARSED_KEY) ?? 'null') as { setup?: unknown; done?: unknown } | null
    if (kept?.setup === setup && Array.isArray(kept.done)) for (const name of kept.done) safe.add(String(name))
  } catch { /* Without storage every start rehearses. */ }
  const left = new Set(PARTS.filter((part) => !safe.has(part.name)))
  let line: Promise<unknown> = Promise.resolve()
  let current: Part | undefined
  let timer: ReturnType<typeof setTimeout> | undefined

  /** One at a time. A part that fails is tried again on the next start. */
  const perform = (part: Part, scene?: Scene): Promise<unknown> => line = line.then(async () => {
    if (!left.delete(part)) return
    current = part
    try { await part.rehearse(scene!) } catch { return } finally { current = undefined }
    setTimeout(() => {
      safe.add(part.name)
      try { storage.set(REHEARSED_KEY, JSON.stringify({ setup, done: [...safe] })) } catch { /* The next start rehearses again. */ }
    }, KEPT)
  })
  const upTo = (level: number): Part[] => [...left].filter((part) => part.from <= level)
  return {
    /** The effects of the board need no island, so they can begin while it loads. */
    begin: (level: number): void => { for (const part of upTo(level)) if (!part.island) void perform(part) },
    /** Everything that the level can show, also what is being shown at the moment. */
    ready: (level: number, scene: Scene): Promise<unknown> => {
      const running = current && current.from <= level ? line : undefined
      return Promise.all([running, ...upTo(level).map((part) => perform(part, scene))])
    },
    /** Goes on with what comes in the next levels, one part at a time, while the player rests. */
    ahead(scene: Scene, level: () => number, free: () => boolean): void {
      const rest = (): void => {
        clearTimeout(timer)
        if (left.size) timer = setTimeout(() => {
          const [next] = free() ? upTo(level() + AHEAD) : []
          void (next ? perform(next, scene) : Promise.resolve()).then(rest)
        }, REST)
      }
      for (const touch of ['pointerdown', 'pointerup', 'keydown']) addEventListener(touch, rest, { capture: true, passive: true })
      rest()
    },
  }
}
