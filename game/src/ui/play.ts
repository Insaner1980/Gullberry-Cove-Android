import { findUrl, heldUrl, hold, loadImage, UI_URL } from '../art/assets.ts'
import type { Sound } from '../audio/audio.ts'
import { PINEWOOD, route } from '../content/archipelago.ts'
import { shareOf, WORLD } from '../content/island.ts'
import { OBJECTS } from '../content/objects.ts'
import { announce, h, onScreen, picture, plural } from './dom.ts'
import { buzz } from './buzz.ts'
import { createCoach } from './coach.ts'
import { Covered, LARGE, THICK, TILE_BASE } from './covered.ts'
import type { Topic } from './lessons.ts'
import { Guide } from './guide.ts'
import { HELPERS, helpersAt } from './helpers.ts'
import { icon } from './icons.ts'
import { coin, faceOf, showCard, sprite, vanish, wait, wideButton } from './parts.ts'
import { CHAPTER, COACHED, FINDS, GILDED_EVERY, hintAfter, moodOf, PLACES, type Level, type Mood, type Place } from '../puzzle/levels.ts'
import { countKinds, GIFT, Pile, pickOne, SET, SHELF, type Tile, type Wrap } from '../puzzle/rules.ts'
import type { Platform } from '#platform'
import { AS_NEW, MEND_COINS, rescuePrice, type Game, type Helper, type Progress } from '../save/progress.ts'
import type { Spot } from '../island/camera.ts'
import type { Openings, Scene } from '../island/scene.ts'
import { isGranted, personOf, type Wish } from '../save/wishes.ts'
import { centreOf, flyCoins, middleOf, showMended, type Stage } from './rewards.ts'
import { createWishChip, portraitUrl, wishTip } from './wish.ts'

const OBSTACLES = ['tide', 'lock', 'ice', 'gull', 'rope', 'parcel'] as const
/** Pictures of what holds a find, and how a screen reader names it. */
const WRAP_ART: Partial<Record<Wrap, string>> = { ice: UI_URL.ice, lock: UI_URL.lock, key: UI_URL.key }
const WRAP_NAME: Partial<Record<Wrap, string>> = { rope: ', tied with rope', ice: ', frozen', lock: ', locked', key: ', with the golden key' }
const KEY_MS = 520
const MOOD_NAME: Record<Mood, string> = { normal: '', hard: 'Hard', storm: 'Very hard' }
const COIN_TIMES: Record<Mood, number> = { normal: 1, hard: 2, storm: 3 }
const CHEERS = ['', '', 'Nice!', 'Great!', 'Wonderful!']
const MAGNET_TIP = 'You have a pair! Magnet can find the third tile.'
const COMBO_MS = 7000
/** Skipper stays away from a card with less room than this, in pixels. */
const SMALLEST_BIRD = 56
const COMBO_MAX = 5
/** How long a find flies to the shelf, and how thick a tile is, as a share of its side. The style sheet gets both from here. */
const FLY_MS = 210
const NEARLY = 3
/** The size of the area that one set changes, as a share of its place. */
const BLOOM = 0.5
/** The share of an upright screen that a card after a win leaves free, before it is there, and the least that is counted on. */
const ABOVE_CARD = 0.42
const STRIP = 50
/** Within this distance from the edge of the box the island can show through its round corners. */
const RIM = 20

export type Result = { level: number; earned: number; helped: boolean; finished: Promise<void> }
type Options = { root: HTMLElement; scene: Scene; sound: Sound; platform: Platform; calm: () => boolean; progress: Progress; save: () => void; tools: HTMLElement; purse: HTMLElement; ending: HTMLElement; won: (result: Result, daily: boolean) => void; lost: (daily: boolean) => void; goHome: () => void
  active: (on: boolean) => void }
type Play = { cheer: (topic: Topic, text: string, art: string) => void; reading: (open: boolean) => void; fetchFaces: (level: Pick<Level, 'tiles'>) => Promise<void>; start: (level: Level, saved: Game | null, daily: boolean) => Promise<void>; stop: () => void; resize: () => void; /** Tells the island which part of the screen is open now. */ frame: () => void; drawPurse: (coming?: number) => void }

/** The pile, the shelf and everything that happens between the first tap and the end of a level. */
export function createPlay({ root, scene, sound, platform, calm, progress, save, tools, purse, ending, won, lost, goHome, active }: Options): Play {
  const title = h('div', { class: 'sign teal level-title' })
  const coach = createCoach(progress, save, calm, context)
  const board = h('div', { class: 'board' }, h('span', { class: 'perched', 'aria-hidden': 'true' }))
  const slots = Array.from({ length: SHELF }, () => h('span', { class: 'slot' }))
  const shelf = h('div', { class: 'tray-shelf' }, ...slots)
  const helperRow = h('div', { class: 'helpers' })
  const combo = h('div', { class: 'combo', hidden: true })
  let pearlIcon: HTMLImageElement | undefined
  const table = h('div', { class: 'table', role: 'group', 'aria-label': 'Pile of finds' })
  const base = h('img', { src: TILE_BASE })
  const pictures = new Map<string, HTMLImageElement | ImageBitmap>()
  let covered: Covered | undefined
  let underPearl: Tile[] | undefined
  const water = h('div', { class: 'tide', 'aria-hidden': 'true' }, h('i'))
  const tideText = h('span')
  const tideCount = h('p', { class: 'tide-count' }, icon('wave'), tideText)
  let wasHigh = false
  const overlay = h('div', { class: 'flights', 'aria-hidden': 'true' })
  const guide = new Guide(overlay, calm)
  const chip = createWishChip(progress, calm, () => sound.cue('page'))
  const stage: Stage = { calm, cue: (name) => sound.cue(name) }
  table.style.setProperty('--fly', `${FLY_MS}ms`)
  root.append(h('div', { class: 'level' }, h('header', { class: 'level-hud' }, title, coach.element, tools), chip.element, board, h('footer', { class: 'level-foot' }, helperRow, shelf)), table, combo, overlay)

  let level: Level = { level: 1, tiles: [], gull: 0, tide: 0, rate: 1 }
  let place: Place = PLACES[0]!
  let mood: Mood = 'normal'
  let pile = new Pile(level)
  let nodes = new Map<number, HTMLButtonElement>()
  /** What stands on the shelf on screen. A finished set stays a moment longer than in the rules. */
  let shown: Tile[] = []
  const leaving = new Set<Tile>()
  let columns = 1
  let rows = 1
  let daily = false
  let playing = false
  const setPlaying = (on: boolean): void => {
    playing = on
    table.inert = helperRow.inert = !on
    board.setAttribute('aria-busy', String(!on))
    active(on)
  }
  let rescues = 0
  let rescuePicks: number[] = []
  let helped = false
  let sets = 0
  /** Sets made, and those whose light has reached the island. */
  let made = 0
  let landed = 0
  let gilded = -1
  let chain = 0
  let chainUntil = 0
  let readingAt: number | null = null
  let earned = 0
  let round = 0
  /** The moment of a mended find, for which the end of a level waits. */
  let mending: Promise<void> = Promise.resolve()
  let idle: ReturnType<typeof setTimeout> | undefined
  let chainTimer: ReturnType<typeof setTimeout> | undefined

  function drawPurse(coming = 0): void {
    if (playing && !daily) drawHelpers()
    const amount = daily ? `${earned} pts` : String(progress.coins - coming)
    purse.classList.toggle('long', amount.length > 6)
    const label = purse.querySelector('b')
    if (label && label.classList.contains('daily-score') === daily) {
      if (label.textContent !== amount) label.textContent = amount
    } else if (daily) purse.replaceChildren(h('b', { class: 'daily-score', text: amount }))
    else purse.replaceChildren(coin(), h('b', { text: amount }))
  }
  const buttons = new Map<Helper, HTMLButtonElement>()
  function canShuffle(): boolean {
    const tiles = pile.rest()
    return tiles.some((tile) => tile.kind !== tiles[0]!.kind)
  }
  function drawHelpers(): void {
    for (const [name, button] of buttons) {
      const { name: label, price } = HELPERS[name]
      const left = progress.helpers[name]
      const disabled = !playing || (left === 0 && progress.coins < price) ||
        (name === 'undo' && !pile.canUndo) || (name === 'shuffle' && !canShuffle())
      if (button.disabled !== disabled) button.disabled = disabled
      const supply = left > 0 ? `${left} left` : `costs ${plural(price, 'coin')}`
      const text = `${label}, ${supply}`
      if (button.ariaLabel === text) continue
      button.ariaLabel = text
      button.lastElementChild!.replaceChildren(...(left > 0 ? [String(left)] : [coin(), String(price)]))
    }
  }
  function challengeCount(): void {
    if (made < sets) coach.show('daily', `${plural(sets - made, 'set')} left`)
    else coach.show()
  }

  const nameOf = (kind: string): string => kind === GIFT ? 'Present' : OBJECTS[kind]!.name

  /** Every move is saved, so the level goes on from the same tile another day. */
  function keep(): void {
    const state = { level: level.level, pile: pile.snapshot(), sets, landed: made, earned, rescues, helped }
    if (daily) progress.daily.game = pile.full || (!made && !pile.shelf.length) ? null : state
    else progress.game = state
    save()
  }

  function measureBoard() {
    const area = board.getBoundingClientRect()
    const places = slots.map((slot) => slot.getBoundingClientRect())
    // On short screens use the spare space inside the rim before shrinking touch targets.
    const heightLimit = Math.max((area.height * 0.83) / (rows + 0.2), Math.min(48, (area.height - 24) / rows))
    const side = Math.min((area.width - 24) / columns, heightLimit, 118)
    const left = area.left + (area.width - side * columns) / 2
    const top = area.top + (area.height - side * rows) / 2 + area.height * 0.02
    table.style.setProperty('--tile', `${side}px`)
    table.style.setProperty('--thick', `${side * THICK}px`)
    combo.style.setProperty('--box-top', `${area.top}px`)
    combo.style.setProperty('--box-left', `${area.left}px`)
    combo.style.setProperty('--box-right', `${innerWidth - area.right}px`)
    // The counter fits above the box only where the phone keeps its upper edge free.
    combo.classList.toggle('over-box', area.top >= 20)
    // Centre the rescue choices on the actual board, between the HUD and the helpers.
    ending.style.setProperty('--board-left', `${area.left}px`)
    ending.style.setProperty('--board-width', `${area.width}px`)
    ending.style.setProperty('--board-bottom', `${innerHeight - area.bottom}px`)
    fitRescue()
    if (pile.tide > 0) {
      const shore = top + (pile.shore * side) / 2 - side * 0.12
      water.style.cssText = `left:${area.left + 10}px;top:${shore}px;width:${area.width - 20}px;height:${area.bottom - 8 - shore}px`
      tideCount.style.cssText = `--shelf-left:${places[0]!.left}px;--board-centre:${area.left + area.width / 2}px;top:${area.bottom}px`
    }
    return { places, side, left, top }
  }
  let layout: ReturnType<typeof measureBoard>
  /** Skipper gives up room on the rescue card when the choices need it, so that none of them is cut off. */
  function fitRescue() {
    const card = ending.querySelector<HTMLElement>('[aria-label="The shelf is full"]')
    if (!card) return
    card.style.removeProperty('--bird-room')
    card.classList.remove('no-bird')
    const over = card.scrollHeight - card.clientHeight
    const bird = parseFloat(getComputedStyle(card.querySelector('h2')!, '::before').width)
    if (over <= 0 || !bird) return
    if (bird - over < SMALLEST_BIRD) card.classList.add('no-bird')
    else card.style.setProperty('--bird-room', `${bird - over}px`)
  }
  function onShelf(node: HTMLButtonElement, tile: Tile, spot: number, resized: boolean): string {
    if (resized || node.style.zIndex !== String(2000 + spot)) {
      const { places, side, left, top } = layout
      const slot = places[Math.min(spot, SHELF - 1)]!
      node.style.setProperty('--return-x', `${left + (tile.x + 1) * side / 2}px`)
      node.style.setProperty('--return-y', `${top + (tile.y + 1) * side / 2 - tile.z * side * THICK}px`)
      node.style.transform = `translate(${slot.left + (slot.width - side) / 2}px, ${slot.top + (slot.height - side) / 2}px) scale(${(slot.width - 4) / side})`
      node.style.zIndex = String(2000 + spot)
      node.classList.remove('covered')
      node.classList.add('shelved')
    }
    return `, on the shelf, position ${spot + 1}`
  }
  function inPile(node: HTMLButtonElement, tile: Tile, resized: boolean): string {
    const open = pile.isOpen(tile)
    if (resized || node.classList.contains('shelved')) {
      const { side, left, top } = layout
      node.style.transform = `translate(${left + (tile.x * side) / 2}px, ${top + (tile.y * side) / 2 - tile.z * side * THICK}px)`
      node.style.zIndex = String(tile.z * 100 + tile.y)
      node.classList.remove('shelved')
    }
    node.classList.toggle('covered', !open)
    const wrap = tile.wrap ? WRAP_NAME[tile.wrap] ?? '' : ''
    if (pile.isWet(tile)) return wrap + ', under water'
    return open ? wrap : wrap + ', covered'
  }
  function placeTile(node: HTMLButtonElement, tile: Tile, resized: boolean): string {
    const spot = shown.indexOf(tile)
    const position = spot >= 0 ? onShelf(node, tile, spot, resized) : inPile(node, tile, resized)
    const disabled = spot >= 0 || node.classList.contains('covered')
    // WebKit can lose Tab navigation when a focused tile becomes disabled.
    if (disabled && document.activeElement === node) node.blur()
    if (node.disabled !== disabled) node.disabled = disabled
    return position
  }
  function arrange(resized = false, ids?: Iterable<number>): void {
    const previous = layout
    if (resized) layout = measureBoard()
    // ResizeObserver can repeat the initial layout before the canvas is attached.
    // With no shelf tiles, matching pile geometry leaves every position unchanged.
    const samePile = resized && covered?.canvas.style.width && previous.side === layout.side &&
      previous.left === layout.left && previous.top === layout.top
    if (samePile && !shown.length) return
    const changed: Tile[] = []
    for (const id of ids ?? nodes.keys()) {
      const tile = pile.tiles[id]!, node = nodes.get(id)!
      if (covered && !resized) {
        // A tide change affects labels even when the covered artwork stays the same.
        const under = pile.lying.has(id) && !pile.isOpen(tile)
        if (under !== node.classList.contains('covered') || (under && (!ids || tile.wrap !== node.dataset['wrap']))) changed.push(tile)
      }
      const secret = pile.isSecret(tile)
      if (node.classList.contains('secret') && !secret && !calm()) node.firstElementChild!.animate([{ transform: 'rotateY(90deg)' }, { transform: 'scale(1.12)' }, { transform: 'none' }], { duration: 340 })
      node.classList.toggle('secret', secret)
      dress(node, tile)
      let label = (secret ? 'Parcel' : nameOf(tile.kind)) + placeTile(node, tile, resized)
      if (id === gilded && !secret) label = 'Golden ' + label
      if (node.getAttribute('aria-label') !== label) node.setAttribute('aria-label', label)
    }
    if (resized) {
      if (!samePile) paintCovered()
    } else if (ids && changed.length) {
      // The newly playable buttons already cover their old shaded faces. Let the
      // pick reach the screen before repainting the layer underneath them.
      const layer = covered
      const pearl = !underPearl && chain === COMBO_MAX && leaving.size > 0 && changed.every(tile => pile.isOpen(tile))
      if (pearl) underPearl = changed
      requestAnimationFrame(() => setTimeout(() => {
        if (pearl && underPearl !== changed) return
        if (pearl) underPearl = undefined
        if (layer === covered) paintCovered(changed.length > 4 ? undefined : changed)
      }, pearl ? FLY_MS / 2 : 0))
    } else if (changed.length) paintCovered()
    drawGull()
    drawTide()
    warnShelf()
  }
  function paintCovered(changed?: Tile[]): void {
    if (!covered) return
    const { side, left, top } = layout
    if (!covered.draw(pile, nodes, side, left, top, columns, rows, changed)) showButtons()
  }
  function showButtons(): void {
    covered?.canvas.remove()
    covered = undefined
    table.classList.remove('batched')
  }
  function warnShelf(): void {
    shelf.classList.toggle('danger', playing && pile.shelf.length >= pile.places - 2)
    const last = playing && pile.shelf.length === pile.places - 1
    if (last && !shelf.classList.contains('last')) announce('One space left on the shelf.')
    shelf.classList.toggle('last', last)
  }
  function dress(node: HTMLElement, tile: Tile): void {
    const was = node.dataset['wrap']
    if (was === tile.wrap) return
    const face = node.firstElementChild!
    const old = face.querySelector<HTMLElement>('.wrap-art')
    if (tile.wrap) node.dataset['wrap'] = tile.wrap
    else delete node.dataset['wrap']
    const art = tile.wrap && WRAP_ART[tile.wrap]
    if (art) face.append(picture(art, `wrap-art ${tile.wrap}`))
    if (!old) return
    if (calm() || was === 'key' || (covered && node.classList.contains('covered') && !pile.isOpen(tile))) { old.remove(); return }
    // The lock waits for the key to arrive.
    void vanish(old, was === 'lock'
      ? [{ transform: 'none' }, { transform: 'rotate(-14deg) scale(1.15)', offset: 0.3 }, { transform: 'translateY(70%) rotate(30deg)', opacity: 0 }]
      : [{ transform: 'none', filter: 'brightness(1.6)' }, { transform: 'scale(1.12)', opacity: 0.8, offset: 0.35 }, { transform: 'translateY(16%) scale(.9)', opacity: 0 }],
    { duration: 460, delay: was === 'lock' ? KEY_MS : 0, fill: 'both' })
  }
  /** Sounds and light for what a move sets free. Call it before the tiles are drawn anew. */
  function release(freed: readonly Tile[], by: readonly Tile[]): void {
    const wrapOf = (t: Tile): string | undefined => nodes.get(t.id)?.dataset['wrap']
    const { left, top, side } = layout
    const middle = (t: Tile): Spot => ({
      x: left + (t.x + 1) * side / 2,
      y: top + ((t.y + 1) / 2 - t.z * THICK) * side,
    })
    if (freed.some((t) => wrapOf(t) === 'rope')) sound.cue('rope')
    const melted = freed.filter((t) => wrapOf(t) === 'ice')
    if (melted.length > 0) sound.cue('thaw')
    if (!calm()) for (const t of melted) { const at = middle(t); scene.burst(at.x, at.y, 8, 0.5) }
    const locks = freed.filter((t) => wrapOf(t) === 'lock')
    if (locks.length > 0) sound.cue('unlock')
    const key = by.find((t) => wrapOf(t) === 'key')
    if (!key || calm()) return
    const source = nodes.get(key.id)!
    const from = source.classList.contains('shelved') ? middleOf(source) : middle(key)
    for (const lock of locks) {
      if (scene.slowBoard && !pile.isOpen(lock)) continue
      const to = middle(lock)
      const flying = picture(UI_URL.key, 'flying-key')
      overlay.append(flying)
      void vanish(flying, [{ transform: `translate(${from.x}px, ${from.y}px) scale(.7)` }, { transform: `translate(${(from.x + to.x) / 2}px, ${Math.min(from.y, to.y) - 60}px) scale(1.2) rotate(-40deg)`, offset: 0.5 }, { transform: `translate(${to.x}px, ${to.y}px) scale(.6) rotate(45deg)` }],
        { duration: KEY_MS, easing: 'ease-in-out' })
    }
  }
  function drawTide(): void {
    const { hasTide, isHigh, turnsIn } = pile
    if (water.hidden === hasTide) water.hidden = tideCount.hidden = !hasTide
    if (hasTide) {
      const text = `${isHigh ? 'Water falls' : 'High water'} in ${plural(turnsIn, 'move')}`
      if (tideText.textContent !== text) tideText.textContent = text
    }
    water.classList.toggle('high', isHigh)
    if (playing && hasTide && wasHigh !== isHigh) sound.cue('tide')
    wasHigh = isHigh
  }
  /** The gull sits on the last place and shows how many sets it still waits for. */
  function drawGull(): void {
    const slot = slots[SHELF - 1]!
    const sitting = slot.querySelector('.gull')
    if (pile.gull > 0) {
      const label = `The gull leaves after ${plural(pile.gull, 'more set')}`
      const count = `Gull flies in ${plural(pile.gull, 'set')}`
      if (sitting) {
        if (sitting.ariaLabel === label) return
        sitting.setAttribute('aria-label', label)
        sitting.querySelector('b')!.textContent = count
      } else slot.append(h('span', { class: 'gull', role: 'img', 'aria-label': label }, sprite('gull', 56), h('b', { class: 'helper-count', text: count })))
    } else if (sitting) {
      sitting.remove()
      if (!playing || calm()) return
      const from = slot.getBoundingClientRect()
      const bird = h('span', { class: 'flying-gull' }, sprite('gull-fly', 84))
      overlay.append(bird)
      sound.cue('chirp')
      void vanish(bird, [{ transform: `translate(${from.left}px, ${from.top - 20}px)` }, { transform: `translate(${from.left + 120}px, ${from.top - 260}px) rotate(-12deg)` }, { transform: `translate(${innerWidth + 100}px, -120px) rotate(-18deg)` }], { duration: 1500, easing: 'ease-in' })
    }
  }

  function cheer(topic: Topic, text: string, art: string): void {
    if (!progress.settings.tips) return
    coach.element.classList.add('cheering')
    coach.show(topic, text, art)
  }

  let closeOffer: (() => void) | undefined
  function stop(): void {
    closeOffer?.()
    underPearl = undefined
    table.classList.remove('shelf-full')
    coach.show()
    daily = false
    round++
    setPlaying(false)
    stopCoaching()
    clearTimeout(chainTimer)
    combo.hidden = true
    overlay.replaceChildren()
  }

  /** Faces on their way. The island asks for them first, and the player may open the board meanwhile. */
  const coming = new Map<string, Promise<void>>()
  function fetchFace(name: string, url: string): Promise<void> {
    let face = coming.get(name)
    if (!face) {
      face = unpackFace(name, url).finally(() => coming.delete(name))
      coming.set(name, face)
    }
    return face
  }
  async function unpackFace(name: string, url: string): Promise<void> {
    // Only the shaded layer needs a small decoded copy. Buttons keep the original art.
    const small = name !== GIFT && !name.startsWith('wrap:') && typeof createImageBitmap === 'function'
    // Decode from the cached file. Resizing an image element can block the UI during onload.
    const [image, face] = await Promise.all([loadImage(url), small && hold(url).then((file) => createImageBitmap(file, { resizeWidth: 120, resizeQuality: 'medium' })).catch(() => undefined)])
    pictures.set(name, face || image)
  }

  /** Fetches every picture of a level. It must be done before `start`, so no tile is ever blank. */
  const fetchFaces = async (next: Pick<Level, 'tiles'>): Promise<void> => {
    // Include secondary sounds so the first unlock or gift doesn't synthesize audio on pointerdown.
    const sounds = new Set(['bench'])
    // The restored landmark answers as the board leaves. Prepare its voice with the tiles.
    if (route(progress).island === PINEWOOD) sounds.add(PINEWOOD.landmarks[progress.place]!.sound)
    else if (progress.place === 3) sounds.add('teacup')
    for (const tile of next.tiles) {
      if (tile.wrap === 'key') sounds.add('hinge')
      if (tile.kind === GIFT) sounds.add('crate')
      sounds.add(tile.kind === GIFT ? 'bell' : tile.kind)
    }
    sound.prepare([...sounds])
    const { wish } = progress
    const urls = new Map(next.tiles.map((t) => [t.kind, faceOf(t.kind)]))
    for (const tile of next.tiles) {
      const art = tile.wrap && WRAP_ART[tile.wrap]
      if (art) urls.set('wrap:' + tile.wrap, art)
    }
    // Creating every blob URL at once can block WebView for a quarter of a second.
    const pending: Promise<unknown>[] = []
    if (wish) pending.push(loadImage(portraitUrl(wish.who)), loadImage(findUrl(wish.find)))
    for (const [name, url] of urls) {
      if (pictures.has(name)) continue
      pending.push(fetchFace(name, url))
      if (pending.length >= 4) {
        await Promise.all(pending)
        pending.length = 0
      }
    }
    await Promise.all(pending)
  }
  /** The picture is unpacked together with its tile. Otherwise a slow phone shows blank tiles first and paints them all twice. */
  function faceFor({ kind }: Tile): HTMLImageElement {
    const face = picture(faceOf(kind))
    face.decoding = 'sync'
    return face
  }
  function mark(node: HTMLElement, { kind }: Tile): void {
    node.dataset['kind'] = kind
    node.classList.toggle('gift', kind === GIFT)
    node.classList.toggle('wished', !daily && kind === progress.wish?.find && !isGranted(progress.wish))
  }

  function prepareLevel(next: Level, saved: Game | null): void {
    level = next
    const active = route(progress)
    place = active.island.places[progress.place]!
    mood = moodOf(level.level)
    const look = active.fresh
    board.dataset['season'] = look
    root.dataset['sky'] = look
    sound.score(look, mood === 'normal' ? 'level' : 'hard', progress.told['hilda'] === 3, active.island === PINEWOOD)
    sound.visit(place.x * WORLD.width, place.y * WORLD.height, scene.island === PINEWOOD)
    pile = saved ? Pile.restore(saved.pile) : new Pile(level)
    // Keep room for the counter even after the last shore tile is picked.
    shelf.classList.toggle('has-tide', pile.tide > 0)
    gilded = level.level % GILDED_EVERY === 0 ? (level.level * 37 + 5) % pile.tiles.length : -1
    shown = [...pile.shelf]
    leaving.clear()
    columns = Math.max(...pile.tiles.map((t) => t.x + 2)) / 2
    rows = Math.max(...pile.tiles.map((t) => t.y + 2)) / 2
    sets = saved?.sets ?? pile.setsLeft
    made = landed = saved?.landed ?? 0
    earned = saved?.earned ?? 0
    rescues = saved?.rescues ?? 0
    rescuePicks = []
    helped = saved?.helped ?? false
    chain = chainUntil = 0
    nodes = new Map(pile.tiles.filter((t) => pile.lying.has(t.id) || shown.includes(t)).map((tile) => [tile.id, h('button', { type: 'button', class: 'tile', 'data-id': tile.id }, h('span', { class: 'face' }, faceFor(tile)))]))
    for (const [id, node] of nodes) mark(node, pile.tiles[id]!)
    nodes.get(gilded)?.classList.add('gilded')
  }
  function drawLevel(): void {
    table.classList.remove('gone')
    root.classList.remove('won')
    if (daily) title.replaceChildren(h('b', { text: 'Daily' }), h('small', { text: new Date(progress.daily.day).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' }) }))
    else title.replaceChildren(h('b', { text: place.name }), h('small', {}, h('span', { class: 'level-word', text: 'Level ' }), String(level.level), MOOD_NAME[mood] ? h('span', { class: `mood ${mood}`, text: MOOD_NAME[mood] }) : null))
    drawPurse()
    for (let i = 0; i < landed; i++) scene.settle(scene.spot(place, i, sets), place.size * BLOOM)
    // Measure the board without laying out a second, unpositioned pile.
    table.replaceChildren()
    covered = base.naturalWidth && pile.rest().length >= LARGE ? new Covered(pile, base, pictures) : undefined
    table.classList.toggle('batched', !!covered)
    covered?.canvas.addEventListener('contextlost', event => {
      if (event.target === covered?.canvas) showButtons()
    })
    chip.element.disabled = daily
    if (daily) chip.element.hidden = true
    else chip.draw()
    buttons.clear()
    for (const name of daily ? [] : helpersAt(level.level)) {
      const helper = HELPERS[name]
      // Repeated taps on the last free use must not silently cross into spending coins.
      let paidAfter = 0
      buttons.set(name, h('button', { type: 'button', class: `helper ${name}`, onclick: (event: MouseEvent) => {
        if (progress.helpers[name] === 0 && event.timeStamp < paidAfter) return
        if (progress.helpers[name] === 1) paidAfter = event.timeStamp + 500
        useHelper(name)
      } },
        icon(name), h('span', { class: 'helper-name', text: helper.name }), h('b', { class: 'helper-count' })))
    }
    helperRow.replaceChildren(...buttons.values())
    if (daily) helperRow.append(h('span', { class: 'daily-goal', text: '10 points per free space after each set' }))
    drawHelpers()
  }
  async function dropLayers(mine: number): Promise<void> {
    // Wait for the actual animation before enabling taps, even on a slow first frame.
    const drop = (node: HTMLElement, delay: number, duration = 235): Promise<Animation> =>
      node.animate([{ translate: '0 -28vh', opacity: 0 }, { translate: '0 5px', opacity: 1, offset: 0.75 }, { translate: 'none', opacity: 1 }],
        { duration, delay, fill: 'backwards', easing: 'cubic-bezier(.3,.7,.4,1)' }).finished
    // On a slow board move the deal once instead of animating dozens of layers.
    if (covered && scene.slowBoard) {
      setTimeout(() => { if (mine === round) sound.cue('place') }, 260)
      await Promise.allSettled([drop(table, 0, 350)])
      return
    }
    const layers = Math.max(...pile.tiles.map((t) => t.z)) + 1
    const pause = Math.min(100, 280 / layers)
    const drops = pile.rest().filter(tile => !covered || pile.isOpen(tile))
      .map(tile => drop(nodes.get(tile.id)!, tile.z * pause + (tile.x + tile.y) * 3))
    if (covered) drops.push(drop(covered.canvas, 0))
    for (let z = 0; z < layers; z++) {
      setTimeout(() => { if (mine === round) sound.cue('place') }, 180 + z * pause)
    }
    await Promise.allSettled(drops)
  }
  async function start(next: Level, saved: Game | null, challenge: boolean): Promise<void> {
    stop()
    daily = challenge
    const mine = round
    prepareLevel(next, saved)
    // Separate button creation from sizing and painting the next pile.
    if (scene.slowBoard && root.classList.contains('won')) {
      await new Promise<void>(resolve => requestAnimationFrame(() => setTimeout(resolve, 0)))
      if (mine !== round) return
    }
    drawLevel()
    resize(scene.slowBoard && covered ? 0 : 850)
    keep()
    // Let the tray and island reach the screen before compositing a large deal.
    if (covered) {
      await new Promise<void>(resolve => requestAnimationFrame(() => setTimeout(resolve, 0)))
      if (mine !== round) return
    }
    if (covered) table.append(covered.canvas)
    // Without the deal the tiles appear at once, when the whole pile has been painted. Until then a touch could not be answered.
    const top = pile.rest().find((tile) => pile.isOpen(tile) && !pile.isSecret(tile))
    const visible = calm() && top && onScreen(nodes.get(top.id)!.querySelector('img')!)
    table.append(...nodes.values(), water, tideCount)
    await (calm() ? visible : dropLayers(mine))
    if (mine !== round) return
    // A saved full shelf goes straight to the rescue choices.
    if (pile.full) { void lose(); return }
    // Prepare the actual counter image before the first x5 pick, without
    // holding up play. The usual sprite still works if the crop isn't ready.
    if (!daily && !pearlIcon && heldUrl('frame:pearl')) {
      const icon = picture('frame:pearl', 'sprite')
      icon.width = 24
      void icon.decode().then(() => { pearlIcon = icon }).catch(() => {})
    }
    setPlaying(true)
    warnShelf()
    drawHelpers()
    if (!lastSpaceTip()) introduce()
    coach.wake()
    stirred()
  }
  function present(topic: typeof OBSTACLES[number]): boolean {
    if (topic === 'parcel') return pile.rest().some((t) => pile.isSecret(t))
    if (topic === 'gull') return pile.gull > 0
    if (topic === 'tide') return pile.hasTide
    return pile.rest().some((t) => t.wrap === topic)
  }
  function context(): Topic {
    if (daily) return 'daily'
    if (root.classList.contains('won')) return 'island'
    if (pile.full) return 'rescue'
    if (pile.shelf.length >= pile.places - 2) return 'shelf'
    if (!combo.hidden) return chain >= COMBO_MAX ? 'pearls' : 'combo'
    const obstacle = OBSTACLES.find(present)
    if (obstacle) return obstacle
    if (level.level === 1) return 'basics'
    return pile.shelf.length ? 'shelf' : 'covered'
  }
  function introduce(): void {
    if (daily) { challengeCount(); return }
    if (!progress.settings.tips) return
    const fresh = OBSTACLES.find((key) => !progress.seen.includes(key) && present(key))
    if (fresh) {
      progress.seen.push(fresh)
      coach.show(fresh)
      // Only a free key is a tap target. Counters and blocked tiles explain a rule.
      if (fresh === 'lock') {
        const key = pile.free().find((tile) => tile.wrap === 'key')
        if (key) coach.light(nodes.get(key.id)!)
      }
      return
    }
    suggestLevelTip()
  }
  function suggestLevelTip(): void {
    if (level.level === 1) coach.suggest('basics')
    else if (level.level === 2) coach.suggest('covered')
    else if (level.level === 3 && pile.rest().some((t) => t.kind === GIFT)) coach.suggest('gifts', undefined, table.querySelector('.gift:not(.covered)'))
    else if (level.level === 4 && progress.wish) coach.suggest('wish', wishTip(progress.wish), chip.element)
    else if (gilded >= 0 && pile.lying.has(gilded)) coach.suggest('gold', undefined, pile.isFree(pile.tiles[gilded]!) ? nodes.get(gilded) : null)
    else if (buttons.has('magnet') && pile.shelf.some((t, i) => pile.shelf[i + 1]?.kind === t.kind)) {
      coach.suggest('magnet', MAGNET_TIP, buttons.get('magnet'), 'magnet-pair')
    }
  }

  function reject(tile: Tile, blockers: readonly Tile[]): void {
    sound.cue('reject')
    const why = pile.isWet(tile) ? 'tide' : tile.wrap
    if (progress.settings.tips && !daily) {
      if (why && why !== 'key' && blockers.length === 0) coach.show(why)
      else coach.suggest('covered')
    }
    if (!calm()) {
      const target = covered && !pile.isOpen(tile) ? covered.canvas : nodes.get(tile.id)?.firstElementChild
      target?.animate([{ transform: 'none' }, { transform: 'translateX(-5px)' }, { transform: 'translateX(5px)' }, { transform: 'none' }], { duration: 200 })
      for (const b of blockers) nodes.get(b.id)?.firstElementChild?.animate([{ transform: 'none', filter: 'none' }, { transform: 'translateY(-9px)', filter: 'brightness(1.2)' }, { transform: 'none', filter: 'none' }], { duration: 380 })
    }
    stirred()
  }
  function shelfTip(kind: string): void {
    sound.lift(kind === GIFT ? 'crate' : kind)
    if (pile.shelf.length >= pile.places - 2) sound.cue('alarm')
    if (daily) return
    if (!made && pile.shelf.length === 1) {
      if (level.level === 2) coach.suggest('undo', undefined, buttons.get('undo'))
      else if (level.level === 4) coach.suggest('shuffle', undefined, buttons.get('shuffle'))
      else if (level.level === 1) coach.suggest('shelf')
    }
    if (buttons.has('magnet') && pile.shelf.filter((t) => t.kind === kind).length === 2) {
      coach.suggest('magnet', MAGNET_TIP, buttons.get('magnet'), 'magnet-pair')
    }
    if (pile.shelf.length === pile.places - 2) coach.suggest('shelf', 'Two spaces left. Plan your next set.', null, 'tight')
  }
  function lastSpaceTip(): boolean {
    if (daily || !progress.settings.tips || pile.shelf.length !== pile.places - 1) return false
    const held = countKinds(pile.shelf)
    const match = pile.free().some((tile) => held.get(tile.kind) === SET - 1)
    const free = (name: Helper): boolean => progress.helpers[name] > 0 && buttons.get(name)?.disabled === false
    const tip = match ? 'One space left. Complete a set!'
      : free('magnet') ? 'No match fits. Use a free Magnet.'
      : free('undo') ? 'No match fits. Try a free Undo.'
      : free('shuffle') ? 'No match fits. Try a free Shuffle.'
      : [...buttons.values()].some((button) => !button.disabled) ? 'No match fits. Check helper prices.'
      : 'No match fits. The next pick fills the shelf.'
    coach.show('shelf', tip)
    return true
  }
  function tap(tile: Tile): void {
    if (!playing || shown.includes(tile)) return
    // A quick second pick can move a newly uncovered tile before the deferred
    // update. Clear its old shadow before it leaves the pile.
    if (underPearl) {
      paintCovered(underPearl)
      underPearl = undefined
    }
    coach.clearLight()
    coach.wake()
    const lastPlace = pile.shelf.length === pile.places - 1
    const result = pile.pick(tile)
    if (!result.ok) { reject(tile, result.blockers); return }
    if (rescuePicks.length && rescuePicks.shift() !== tile.id) rescuePicks = []
    scene.tileTapped()
    if (!calm() && !scene.slowBoard) nodes.get(tile.id)?.firstElementChild?.animate([
      { transform: 'scale(.9)' }, { transform: 'translateY(-8%) scale(1.07)', offset: .42 }, { transform: 'none' },
    ], { duration: FLY_MS, easing: 'ease-out' })
    const last = shown.findLastIndex((t) => t.kind === tile.kind && !leaving.has(t))
    shown.splice(last < 0 ? shown.length : last + 1, 0, tile)
    release(result.loosened, [tile])
    if (result.matched.length > 0) matched(result.matched, tile, lastPlace)
    else shelfTip(tile.kind)
    // Only the shelf, uncovered tiles, released wraps and the changing shore can change on a pick.
    const changed = new Set(shown.map(t => t.id))
    for (const t of result.loosened) changed.add(t.id)
    const tideChanged = wasHigh !== pile.isHigh
    for (const t of pile.rest()) {
      if ((pile.isOpen(t) && nodes.get(t.id)!.disabled) || (tideChanged && t.y >= pile.shore)) changed.add(t.id)
    }
    after(changed)
  }
  function after(changed?: Iterable<number>): void {
    arrange(false, changed)
    drawHelpers()
    lastSpaceTip()
    stirred()
    if (pile.won) {
      won({ level: level.level, earned, helped, finished: finish() }, daily)
      return
    }
    keep()
    if (pile.full) void lose()
  }

  function showBonus(times: number, treasure: boolean, gold: boolean, escape: boolean): boolean {
    let reward = ''
    if (treasure) reward = 'Pearl treasure!'
    else if (gold) reward = 'Golden find!'
    else if (escape) reward = 'Just in time!'
    if (!reward) return false
    announce(`${reward} ${plural(times, 'coin')}.`)
    const centre = centreOf(layout.places[3]!)
    if (calm()) {
      const topic = treasure ? 'pearls' : 'shelf'
      coach.show(gold ? 'gold' : topic, `${reward} +${times}`)
    } else {
      pop(reward, centre, 'special')
      if (treasure) {
        const shell = sprite('pearl', 86)
        shell.classList.add('opening-shell')
        overlay.append(shell)
        const position = `translate(${centre.x - 43}px, ${centre.y - 64}px)`
        void vanish(shell, [
          { transform: position + ' scale(.5,.12)' },
          { transform: position + ' scale(1.15)', offset: 0.32 },
          { transform: position, offset: 0.72 },
          { transform: position + ' translateY(-30px) scale(.8)', opacity: 0 },
        ], { duration: 930 })
      }
    }
    return true
  }
  function scoreSet(tiles: readonly Tile[], escape: boolean) {
    coach.dismiss('magnet', 'shelf', 'pearls')
    const now = performance.now()
    chain = now < chainUntil ? chain + 1 : 1
    chainUntil = now + COMBO_MS
    progress.records.chain = Math.max(progress.records.chain, chain)
    const multiplier = Math.min(COMBO_MAX, chain)
    const gold = tiles.some((t) => t.id === gilded)
    const pearl = multiplier === COMBO_MAX
    if (pearl) progress.pearls = (progress.pearls + 1) % 3
    const treasure = pearl && progress.pearls === 0
    if (treasure) progress.records.chests++
    const times = multiplier * COIN_TIMES[mood] + (gold ? 15 : 0) + (treasure ? 8 + Math.floor(Math.random() * 9) : 0)
    if (escape) sound.cue('escape')
    if (treasure || gold) sound.cue('pearl')
    const bonus = showBonus(times, treasure, gold, escape)
    return { times, multiplier, bonus }
  }
  function collect(kind: string) {
    const gift = kind === GIFT ? pickOne(helpersAt(level.level), Math.random) : undefined
    let count = 0
    if (gift) progress.helpers[gift]++
    else {
      count = (progress.finds[kind] ?? 0) + 1
      progress.finds[kind] = count
    }
    const mends = count === AS_NEW
    if (mends) progress.coins += MEND_COINS
    const { wish } = progress
    const wished = wish !== null && wish.find === kind && !isGranted(wish) ? wish : null
    if (wished) wished.made++
    return { gift, mends, wished }
  }
  function comboTip(multiplier: number): void {
    const pearl = multiplier === COMBO_MAX
    if (pearl && progress.pearls === 2) coach.suggest('pearls', 'One more pearl for treasure!', null, 'nearly', 'pearl')
    else if (pearl) coach.suggest('pearls', undefined, null, 'pearls', 'pearl')
    else if (multiplier === 2) coach.suggest('combo')
    else if (level.level <= 4 && made === 1) coach.show()
  }
  function matched(tiles: readonly Tile[], last: Tile, escape = false): void {
    const mine = round
    if (daily) {
      // The score depends only on the shelf, never speed, coins or the island's helpers.
      const points = (SHELF - pile.shelf.length) * 10
      const finale = pile.won
      made++
      earned += points
      drawPurse()
      challengeCount()
      for (const t of tiles) leaving.add(t)
      sound.deliver(last.kind, SHELF - pile.shelf.length - SET, pile.setsLeft)
      buzz('set')
      setTimeout(() => { if (mine === round) void clear(tiles, points, { wished: null, finale }) }, FLY_MS)
      return
    }
    const { times, multiplier, bonus } = scoreSet(tiles, escape)
    const { gift, mends, wished } = collect(last.kind)
    const finale = pile.won
    made++
    progress.coins += times
    earned += times
    for (const t of tiles) leaving.add(t)
    sound.deliver(last.kind === GIFT ? 'bell' : last.kind, chain - 1, pile.setsLeft)
    const tip = !finale && !bonus
    const pearlTip = tip && multiplier === COMBO_MAX
    const remaining = pile.lying.size
    if (tip && !pearlTip) comboTip(multiplier)
    drawCombo(multiplier)
    buzz(chain > 2 ? 'combo' : 'set')
    setTimeout(() => {
      if (mine !== round) return
      // Show the pearl count immediately, but lay out the lesson after the tile lands.
      if (pearlTip && playing && readingAt === null && pile.lying.size === remaining) comboTip(multiplier)
      void clear(tiles, times, { wished, finale, gift })
    }, FLY_MS)
    if (mends) mending = wait(FLY_MS + 420).then(() => (mine === round ? mend(last.kind) : undefined))
    else if (!bonus && !gift && pile.setsLeft === NEARLY && sets > 2 * NEARLY) pop(`Only ${NEARLY} sets left!`, centreOf(layout.places[3]!), 'big')
  }
  /** A worn find is good as new. The streak waits until it has been seen. */
  async function mend(kind: string): Promise<void> {
    const mine = round
    const all = FINDS.filter((id) => (progress.finds[id] ?? 0) >= AS_NEW).length
    chainUntil = Infinity
    clearTimeout(chainTimer)
    combo.hidden = true
    await showMended(root, kind, `${all} of ${FINDS.length} finds mended`, stage, scene.slowBoard)
    if (mine !== round) return
    chainUntil = (readingAt ?? performance.now()) + COMBO_MS
    if (playing) drawCombo(Math.min(COMBO_MAX, chain))
    const { width, height } = purse.getBoundingClientRect()
    if (width * height > 0) void flyCoins({ x: innerWidth / 2, y: innerHeight * 0.6 }, purse, 5, stage, () => { if (!pile.won) drawPurse() })
  }
  async function clear(tiles: readonly Tile[], times: number, { wished, finale, gift }: { wished: Wish | null; finale: boolean; gift?: Helper }): Promise<void> {
    const mine = round
    // The target slots are already measured. Reading animated tiles here forces layout on every match.
    const boxes = tiles.map((t) => layout.places[Math.min(shown.indexOf(t), SHELF - 1)]!)
    const at = centreOf(boxes[1]!)
    const party = finale && !daily && level.level % CHAPTER === 0
    // On a slow board the flash replaces three overlapping exit animations.
    const clearAtOnce = calm() || (scene.slowBoard && !finale)
    if (!calm()) {
      const flash = h('span', { class: 'match-flash', style: `left:${at.x}px;top:${at.y}px` })
      overlay.append(flash)
      void vanish(flash, [
        { transform: 'scale(.2)', opacity: 0 }, { transform: 'scale(.72)', opacity: 1, offset: .35 },
        { transform: 'scale(1.15)', opacity: 0 },
      ], { duration: party ? 600 : 300 })
    }
    for (const t of tiles) {
      leaving.delete(t)
      shown.splice(shown.indexOf(t), 1)
    }
    tiles.forEach((t, i) => {
      const node = nodes.get(t.id)!
      nodes.delete(t.id)
      node.inert = true
      if (clearAtOnce) { node.remove(); return }
      node.classList.add('matching')
      const pull = at.x - centreOf(boxes[i]!).x
      const small = (boxes[i]!.width - 4) / layout.side
      void vanish(node, [
        { transform: 'scale(.94)' },
        { transform: party ? 'translateY(-48%) scale(1.4)' : 'translateY(-17%) scale(1.12)', offset: .37 },
        { transform: `translate(${pull / small}px, -8%) scale(.35)`, opacity: 0 },
      ], { duration: party ? 590 : 240, fill: 'forwards' }, node.firstElementChild!)
    })
    // The pile already changed on pointerdown. Only the remaining shelf positions move now.
    arrange(false, shown.map(t => t.id))
    if (!calm()) await wait(party ? 440 : 155)
    if (mine !== round) return
    if (party) scene.burst(at.x, at.y - 14, 42, 1.6)
    // Measure both destinations before adding the reward elements.
    const target = wished && !calm() ? middleOf(chip.element) : at
    // Two sets can finish on consecutive taps. Keep the last flight before
    // the first pearl out of the frame that introduces the pearl counter.
    const directReward = clearAtOnce || (!finale && chain === COMBO_MAX - 1)
    if (!daily) {
      const landed = (): void => { if (mine === round && !pile.won) drawPurse() }
      if (directReward) landed()
      else void flyCoins(at, purse, party ? 3 : 1, stage, landed)
    }
    if (!gift) pop(`+${times}`, at)
    coach.react(finale, !directReward)
    if (wished) void shine(at, target).then(() => {
      if (mine !== round) return
      chip.draw(wished)
      chip.bump()
      if (!isGranted(wished)) {
        if (playing && pile.shelf.length < pile.places - 2 && wished.made === wished.sets - 1) coach.suggest('wish', wishTip(wished), chip.element, 'wish-progress')
        return
      }
      for (const [id, node] of nodes) mark(node, pile.tiles[id]!)
      paintCovered()
      sound.cue('reveal')
      if (playing && pile.shelf.length < pile.places - 2 && progress.settings.tips) coach.show('wish', wishTip(wished))
    })
    if (gift) openGift(at, gift)
    const spot = scene.spot(place, landed++, sets)
    if (!finale) { scene.settle(spot, place.size * BLOOM); return }
    await shine(at, scene.toScreen(spot.x, spot.y))
    if (mine !== round) return
    scene.bloom(spot, place.size * BLOOM)
  }
  /** A finished set travels as light to the island, or to the one who asked for it. */
  async function shine(from: Spot, to: Spot): Promise<void> {
    if (calm()) return
    const light = h('span', { class: 'light' })
    overlay.append(light)
    const high = Math.min(from.y, to.y) - 90
    await vanish(light, [
      { transform: `translate(${from.x}px, ${from.y}px) scale(.6)`, easing: 'cubic-bezier(.2,.7,.5,1)' },
      { transform: `translate(${(from.x + to.x) / 2}px, ${Math.max(30, high)}px) scale(1.5)`, offset: 0.5, easing: 'cubic-bezier(.5,0,.8,.4)' },
      { transform: `translate(${to.x}px, ${to.y}px) scale(.8)` },
    ], { duration: 560 })
  }
  function pop(text: string, at: Spot, look = ''): void {
    if (calm()) return
    const previous = overlay.querySelector('.pop')
    if (!look && previous?.matches('.special,.big')) return
    previous?.remove()
    const node = h('b', { class: `pop ${look}`, text })
    overlay.append(node)
    const mid = centreOf(layout.places[3]!).x
    const x = look ? mid : tideCount.hidden ? at.x : centreOf(layout.places[at.x < mid ? 1 : 5]!).x
    const y = look && !tideCount.hidden ? at.y - 64 : at.y - 24
    const base = `translate(${x}px, ${y}px) translate(-50%, -100%)`
    void vanish(node, [
      { transform: base + ' scale(.8)', opacity: 0 }, { transform: base, opacity: 1, offset: .18 },
      { transform: base + ' translateY(-8px)', opacity: 1, offset: .69 },
      { transform: base + ' translateY(-15px)', opacity: 0 },
    ], { duration: look ? 900 : 450 })
  }
  function openGift(at: Spot, name: Helper): void {
    sound.cue('reveal')
    pop(`${HELPERS[name].name} +1`, at, 'big')
    announce(`A present: one ${HELPERS[name].name}.`)
  }
  function drawCombo(times: number): void {
    clearTimeout(chainTimer)
    combo.hidden = times < 2
    if (times < 2) return
    const pearls = times === COMBO_MAX
    combo.classList.toggle('treasure', pearls)
    combo.replaceChildren(h('b', { text: `x${times}` }), ...(pearls ? [pearlIcon ?? sprite('pearl', 24)] : []), h('span', { text: pearls ? `${progress.pearls || 3}/3` : CHEERS[times]! }), h('i', { style: `animation-duration:${COMBO_MS}ms` }))
    if (!calm() && !scene.slowBoard) combo.animate([{ transform: 'scale(.94)' }, { transform: 'none' }], { duration: 150 })
    if (readingAt === null) chainTimer = setTimeout(() => { combo.hidden = true }, COMBO_MS)
  }
  /** Freeze the actual deadline as well as the visible bar while the player reads. */
  function reading(open: boolean): void {
    if (open) {
      stopCoaching()
      coach.clearLight()
    }
    if (open && playing && readingAt === null) pauseCombo()
    else if (!open && readingAt !== null) resumeCombo(readingAt)
  }
  function pauseCombo(): void {
    readingAt = performance.now()
    clearTimeout(chainTimer)
    combo.classList.add('reading')
  }
  function resumeCombo(started: number): void {
    const now = performance.now()
    chainUntil += now - started
    readingAt = null
    combo.classList.remove('reading')
    if (!combo.hidden) chainTimer = setTimeout(() => { combo.hidden = true }, Math.max(0, chainUntil - now))
    stirred()
  }

  function shuffle(): void {
    pile.shuffle(Math.random)
    sound.cue('shuffle')
    for (const t of pile.rest()) {
      const node = nodes.get(t.id)!
      mark(node, t)
      node.querySelector('img')!.src = heldUrl(faceOf(t.kind))!
      if (!calm() && (!covered || pile.isOpen(t))) node.firstElementChild!.animate([{ transform: 'rotateY(90deg) scale(.9)' }, { transform: 'none' }], { duration: 210 })
    }
  }
  function useHelper(name: Helper): void {
    if (!playing || (name === 'shuffle' && !canShuffle())) return
    coach.show()
    rescuePicks = []
    helped = true
    if (progress.helpers[name] > 0) progress.helpers[name]--
    else if (progress.coins >= HELPERS[name].price) { progress.coins -= HELPERS[name].price; drawPurse() } else return
    if (name === 'undo') {
      const back = pile.undo()
      if (back) shown.splice(shown.indexOf(back), 1)
      sound.cue('undo')
    } else if (name === 'magnet') {
      const { taken, loosened } = pile.magnet()
      shown = shown.filter((t) => !taken.includes(t))
      shown.unshift(...taken)
      release(loosened, taken)
      if (taken.length === SET) matched(taken, taken[0]!)
    } else shuffle()
    after()
  }

  async function lose(): Promise<void> {
    const mine = round
    setPlaying(false)
    stopCoaching()
    clearTimeout(chainTimer)
    combo.hidden = true
    coach.show()
    await wait(420)
    if (mine !== round) return
    sound.cue('lost')
    if (!calm()) shelf.animate([{ transform: 'none' }, { transform: 'translateX(-9px)' }, { transform: 'translateX(8px)' }, { transform: 'translateX(-5px)' }, { transform: 'none' }], { duration: 380 })
    await wait(500)
    if (mine !== round) return
    drawHelpers()
    const left = pile.setsLeft
    if (daily) {
      coach.show()
      showCard(ending, 'Daily challenge', calm(), h('h2', { text: 'The shelf is full' }),
        h('p', { text: `${plural(left, 'set')} left. Try the same board again for free.` }),
        wideButton('Try again', 'primary', () => lost(true)), wideButton('To my island', 'plain', goHome))
      return
    }
    offerRescue(left)
  }
  function offerRescue(left: number): void {
    const plan = pile.rescuePlan()
    const price = rescuePrice(level.level, rescues)
    const canRescue = (): boolean => !!plan && progress.coins >= price
    const tip = price ? 'Check the price or retry for free.' : 'Put three back for free this time!'
    const eligible = !!plan && !daily && price > 0 && rescues === (rescuePrice(level.level, 0) === 0 ? 1 : 0)
    const adAllowed = eligible && level.level > 10
    if (plan) coach.suggest('rescue', eligible && platform.state.status === 'owned' ? 'Put three back for free this time!'
      : canRescue() ? tip : 'Try again for free. Your finds are safe.')
    const mine = round
    let busy = false
    const retry = wideButton('Try again for free', canRescue() ? 'plain' : 'primary', () => {
      closeOffer?.()
      lost(false)
    })
    const cost = price ? h('span', { class: 'goods rescue-price' }, coin(), `${price} coins`) : null
    const pay = h('button', { type: 'button', class: 'plank primary', onclick: () => {
      if (busy || !canRescue() || pay.hidden) return
      if (cost) {
        const card = pay.closest('.end-card')!.getBoundingClientRect()
        const label = cost.getBoundingClientRect()
        if (!label.width || label.top < Math.max(0, card.top) || label.bottom > Math.min(innerHeight, card.bottom) ||
          label.left < Math.max(0, card.left) || label.right > Math.min(innerWidth, card.right)) {
          cost.scrollIntoView({ block: 'center', inline: 'nearest' })
          return
        }
      }
      if (plan) rescue(price, plan)
    } }, h('span', { text: price ? 'Put three back' : 'Put three back for free' }), cost)
    const free = wideButton('Put three back for free', 'primary', () => {
      if (!busy && eligible && platform.state.status === 'owned' && plan) rescue(0, plan)
    })
    const watch = wideButton('Watch an ad to put three back', 'plain', async () => {
      if (!adAllowed || busy || watch.hidden || !platform.state.ready) return
      busy = true
      draw()
      const outcome = await platform.requestReward({ started: () => sound.suspend('ad'), ended: () => sound.release('ad') })
      if (mine !== round || !retry.isConnected) return
      busy = false
      if (outcome === 'granted' && plan) rescue(0, plan)
      else draw()
    })
    const shortage = h('p', { class: 'rescue-shortage' })
    function draw(): void {
      const owned = eligible && platform.state.status === 'owned'
      free.hidden = !owned
      pay.hidden = !canRescue() || owned
      shortage.hidden = !plan || owned || canRescue()
      if (!shortage.hidden) shortage.textContent = `You need ${plural(price - progress.coins, 'more coin')} for a rescue.`
      watch.hidden = !adAllowed || !platform.state.ready || busy
      retry.disabled = pay.disabled = free.disabled = busy
      retry.classList.toggle('primary', !canRescue() && !owned)
      retry.classList.toggle('plain', canRescue() || owned)
      fitRescue()
    }
    draw()
    table.classList.add('shelf-full')
    showCard(ending, 'The shelf is full', calm(),
      h('h2', { text: left <= 5 ? 'So close!' : 'The shelf is full' }),
      h('p', { text: (left <= 5 ? 'Only ' : '') + plural(left, 'set') + ' left.' }),
      plan ? null : h('p', { text: 'No rescue can make a set.' }),
      shortage, free, pay, watch,
      h('p', { text: progress.records.streak ? 'Retry ends your streak. Keep coins and finds.' : 'Keep coins and finds on retry.' }), retry)
    fitRescue()
    if (plan && price > 0) {
      const unsubscribe = platform.observe(draw)
      closeOffer = () => {
        unsubscribe()
        closeOffer = undefined
        if (eligible) platform.action('clear')
      }
      if (adAllowed) platform.action('prepare')
    }
  }
  function rescue(price: number, { back, picks }: { back: Tile[]; picks: number[] }): void {
    if (!pile.full) return
    closeOffer?.()
    rescues++
    helped = true
    progress.coins -= price
    drawPurse()
    ending.replaceChildren()
    table.classList.remove('shelf-full')
    coach.show()
    pile.putBack(back)
    rescuePicks = picks
    shown = shown.filter((t) => !back.includes(t))
    setPlaying(true)
    sound.cue('undo')
    after()
  }
  async function finish(): Promise<void> {
    setPlaying(false)
    coach.clearLight()
    chip.element.disabled = true
    stopCoaching()
    const mine = round
    const coins = progress.coins
    const party = !daily && level.level % CHAPTER === 0
    await wait(calm() ? 0 : party ? 1400 : 965)
    await mending
    if (mine !== round) return
    drawPurse(progress.coins - coins)
    root.classList.toggle('quick-exit', pile.tiles.length >= LARGE || scene.slowBoard)
    board.classList.toggle('quick-exit', scene.slowBoard)
    root.classList.add('won')
    scene.open(openings())
    combo.hidden = true
    table.classList.add('gone')
  }

  /** The free tiles of the kind that is closest to a set now. */
  function nextTiles(): { tiles: Tile[]; ready: boolean } {
    const free = pile.free()
    const held = (t: Tile): number => pile.shelf.filter((o) => o.kind === t.kind).length
    const total = (t: Tile): number => held(t) + free.filter((o) => o.kind === t.kind).length
    free.sort((a, b) => Math.min(SET, total(b)) - Math.min(SET, total(a)) || held(b) - held(a) || b.z - a.z)
    const best = free[0]
    return best ? { tiles: free.filter((t) => t.kind === best.kind), ready: total(best) >= SET } : { tiles: [], ready: false }
  }
  function stopCoaching(): void { clearTimeout(idle); guide.hide() }
  /** The hand leads in the first levels. After that a set wiggles when nothing has happened for a while, until the player is on their own. */
  function stirred(): void {
    const after = level.level <= COACHED ? 450 : hintAfter(level.level)
    stopCoaching()
    if (!playing || readingAt !== null || !progress.settings.tips) return
    const next = rescuePicks[0]
    if (next !== undefined) {
      idle = setTimeout(() => guide.tap(nodes.get(next)!.getBoundingClientRect()), 450)
      return
    }
    if (after === null) {
      idle = setTimeout(() => {
        const topic = context()
        coach.suggest(topic, 'Stuck? Tap me for a free example.', coach.element.querySelector('.ask-pip'), 'stuck')
      }, 22_000)
      return
    }
    idle = setTimeout(() => {
      const { tiles, ready } = nextTiles()
      if (!playing || !tiles[0]) return
      if (level.level <= COACHED) { guide.tap(nodes.get(tiles[0].id)!.getBoundingClientRect()); return }
      if (ready && !calm()) for (const t of tiles) nodes.get(t.id)?.firstElementChild?.animate([{ transform: 'none' }, { transform: 'rotate(-5deg) scale(1.06)' }, { transform: 'rotate(5deg) scale(1.06)' }, { transform: 'none' }], { duration: 420, iterations: 2 })
      stirred()
    }, after)
  }

  /** Where the island can be seen: beside or above the box, and after a win beside or above the card. */
  function openings(): Openings {
    const b = board.getBoundingClientRect(), y = title.getBoundingClientRect().bottom, won = root.classList.contains('won')
    const home = root.classList.contains('home')
    const hidden = won || home ? null : { x: b.left + RIM, y: b.top + RIM, width: b.width - 2 * RIM, height: b.height - 2 * RIM }
    if (innerWidth > innerHeight) return { open: { x: 0, y, width: ending.querySelector<HTMLElement>('.end-card:has(.speaker)')?.getBoundingClientRect().left ?? b.left, height: (won ? innerHeight : shelf.getBoundingClientRect().top) - y }, hidden, home }
    const below = won ? ending.querySelector<HTMLElement>('.end-card')?.offsetTop ?? innerHeight * ABOVE_CARD : b.top
    return { open: { x: 0, y, width: innerWidth, height: Math.max(STRIP, below - y) }, hidden, home }
  }
  function frameSpeaker(): boolean {
    const id = ending.querySelector<HTMLElement>('.end-card .speaker')?.dataset['person']
    if (!id || scene.island === PINEWOOD) return false
    const [x, y] = personOf(id).at
    scene.look({ ...shareOf([x, y - 20]), size: 0.08 }, 0)
    return true
  }
  function resize(ms = 0): void {
    scene.resize(openings())
    if (root.classList.contains('home')) { scene.lookAtAll(ms, progress.place); return }
    if (frameSpeaker()) return
    if (root.classList.contains('won') && (daily || level.level % CHAPTER === 0)) scene.lookAtAll(ms)
    else scene.look(place, ms)
    // The win layout changes the tray size, but there are no tiles left to position.
    if (root.classList.contains('won')) return
    table.classList.add('still')
    arrange(true)
    if (playing && (level.level <= COACHED || rescuePicks.length)) stirred()
    requestAnimationFrame(() => table.classList.remove('still'))
  }

  const tileAt = (event: Event): Tile | undefined => {
    const node = event.target instanceof Element ? event.target.closest<HTMLElement>('.tile') : null
    return node ? pile.tiles[Number(node.dataset['id'])] : undefined
  }
  // Keep the blocked-tile hint even when a disabled button stops bubbling.
  table.addEventListener('pointerdown', (event) => {
    const tile = tileAt(event)
    if (tile && event.isPrimary && event.button === 0) tap(tile)
  }, { capture: true })
  // Keyboard and assistive tools send a click without a pointer.
  table.addEventListener('click', (event) => {
    const tile = tileAt(event)
    if (tile && event.detail === 0) tap(tile)
  })
  const sizes = new ResizeObserver(() => resize())
  sizes.observe(root)
  sizes.observe(board)
  sizes.observe(shelf)

  return { cheer, reading, fetchFaces, start, stop, resize, frame: () => { scene.open(openings()); frameSpeaker() }, drawPurse }
}
