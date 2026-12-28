import { findUrl, heldUrl, loadImage, UI_URL } from '../art/assets.ts'
import type { Sound } from '../audio/audio.ts'
import { chapterOf, looksOf } from '../content/seasons.ts'
import { WORLD } from '../content/island.ts'
import { OBJECTS } from '../content/objects.ts'
import { announce, h, picture, plural } from './dom.ts'
import { buzz } from './buzz.ts'
import { createCoach } from './coach.ts'
import type { Topic } from './lessons.ts'
import { Guide } from './guide.ts'
import { HELPERS, helpersAt } from './helpers.ts'
import { icon } from './icons.ts'
import { coin, faceOf, showCard, sprite, vanish, wait, wideButton } from './parts.ts'
import { CHAPTER, COACHED, FINDS, hintAfter, moodOf, PLACES, type Level, type Mood, type Place } from '../puzzle/levels.ts'
import { GIFT, Pile, pickOne, SET, SHELF, type Tile, type Wrap } from '../puzzle/rules.ts'
import type { Platform } from '#platform'
import { AS_NEW, MEND_COINS, rescuePrice, type Game, type Helper, type Progress } from '../save/progress.ts'
import type { Spot } from '../island/camera.ts'
import type { Openings, Scene } from '../island/scene.ts'
import { isGranted, type Wish } from '../save/wishes.ts'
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
const COMBO_MAX = 5
/** How long a find flies to the shelf, and how thick a tile is, as a share of its side. The style sheet gets both from here. */
const FLY_MS = 210
const THICK = 0.055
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
type Play = { cheer: (topic: Topic, text: string, art: string) => void; reading: (open: boolean) => void; fetchFaces: (level: Level) => Promise<void>; start: (level: Level, saved: Game | null, daily: boolean) => Promise<void>; stop: () => void; resize: () => void; /** Tells the island which part of the screen is open now. */ frame: () => void; drawPurse: (coming?: number) => void }

/** The pile, the shelf and everything that happens between the first tap and the end of a level. */
export function createPlay({ root, scene, sound, platform, calm, progress, save, tools, purse, ending, won, lost, goHome, active }: Options): Play {
  const title = h('div', { class: 'sign teal level-title' })
  const coach = createCoach(progress, save, calm, context)
  const board = h('div', { class: 'board' }, h('span', { class: 'perched', 'aria-hidden': 'true' }))
  const slots = Array.from({ length: SHELF }, () => h('span', { class: 'slot' }))
  const shelf = h('div', { class: 'tray-shelf' }, ...slots)
  const helperRow = h('div', { class: 'helpers' })
  const combo = h('div', { class: 'combo', hidden: true })
  const table = h('div', { class: 'table', role: 'group', 'aria-label': 'Pile of finds' })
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
    const label = purse.querySelector('b')
    if (label && label.classList.contains('daily-score') === daily) {
      if (label.textContent !== amount) label.textContent = amount
    } else if (daily) purse.replaceChildren(h('b', { class: 'daily-score', text: amount }))
    else purse.replaceChildren(coin(), h('b', { text: amount }))
  }
  const buttons = new Map<Helper, HTMLButtonElement>()
  function drawHelpers(): void {
    for (const [name, button] of buttons) {
      const { name: label, price } = HELPERS[name]
      const left = progress.helpers[name]
      const disabled = !playing || (left === 0 && progress.coins < price) || (name === 'undo' && !pile.canUndo)
      if (button.disabled !== disabled) button.disabled = disabled
      const supply = left > 0 ? `${left} left` : `costs ${plural(price, 'coin')}`
      const text = `${label}, ${supply}`
      if (button.ariaLabel === text) continue
      button.ariaLabel = text
      button.lastElementChild!.replaceChildren(...(left > 0 ? [String(left)] : [coin(), String(price)]))
    }
  }
  function challengeCount(): void {
    coach.show('daily', `${plural(sets - made, 'set')} left`)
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
    if (pile.tide > 0) {
      const shore = top + (pile.shore * side) / 2 - side * 0.12
      water.style.cssText = `left:${area.left + 10}px;top:${shore}px;width:${area.width - 20}px;height:${area.bottom - 8 - shore}px`
      tideCount.style.cssText = `left:${area.left + area.width / 2}px;top:${area.bottom}px`
    }
    return { places, side, left, top }
  }
  let layout: ReturnType<typeof measureBoard>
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
  function arrange(resized = false, ids: Iterable<number> = nodes.keys()): void {
    if (resized) layout = measureBoard()
    for (const id of ids) {
      const tile = pile.tiles[id]!, node = nodes.get(id)!
      const secret = pile.isSecret(tile)
      if (node.classList.contains('secret') && !secret && !calm()) node.firstElementChild!.animate([{ transform: 'rotateY(90deg)' }, { transform: 'scale(1.12)' }, { transform: 'none' }], { duration: 340 })
      node.classList.toggle('secret', secret)
      dress(node, tile)
      let label = (secret ? 'Parcel' : nameOf(tile.kind)) + placeTile(node, tile, resized)
      if (id === gilded && !secret) label = 'Golden ' + label
      if (node.getAttribute('aria-label') !== label) node.setAttribute('aria-label', label)
    }
    drawGull()
    drawTide()
    warnShelf()
  }
  function warnShelf(): void {
    shelf.classList.toggle('danger', playing && pile.shelf.length >= pile.places - 2)
    shelf.classList.toggle('last', playing && pile.shelf.length >= pile.places - 1)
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
    if (calm() || was === 'key') { old.remove(); return }
    // The lock waits for the key to arrive.
    void vanish(old, was === 'lock'
      ? [{ transform: 'none' }, { transform: 'rotate(-14deg) scale(1.15)', offset: 0.3 }, { transform: 'translateY(70%) rotate(30deg)', opacity: 0 }]
      : [{ transform: 'none', filter: 'brightness(1.6)' }, { transform: 'scale(1.12)', opacity: 0.8, offset: 0.35 }, { transform: 'translateY(16%) scale(.9)', opacity: 0 }],
    { duration: 460, delay: was === 'lock' ? KEY_MS : 0, fill: 'both' })
  }
  /** Sounds and light for what a move sets free. Call it before the tiles are drawn anew. */
  function release(freed: readonly Tile[], by: readonly Tile[]): void {
    const wrapOf = (t: Tile): string | undefined => nodes.get(t.id)?.dataset['wrap']
    const middle = (t: Tile): Spot => middleOf(nodes.get(t.id)!)
    if (freed.some((t) => wrapOf(t) === 'rope')) sound.cue('rope')
    const melted = freed.filter((t) => wrapOf(t) === 'ice')
    if (melted.length > 0) sound.cue('thaw')
    for (const t of melted) { const at = middle(t); scene.burst(at.x, at.y, 8, 0.5) }
    const locks = freed.filter((t) => wrapOf(t) === 'lock')
    if (locks.length > 0) sound.cue('unlock')
    const key = by.find((t) => wrapOf(t) === 'key')
    if (!key || calm()) return
    const from = middle(key)
    for (const t of locks) {
      const to = middle(t)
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
      const text = isHigh ? `Water falls in ${turnsIn}` : `High water in ${turnsIn}`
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
      if (sitting) {
        if (sitting.ariaLabel === label) return
        sitting.setAttribute('aria-label', label)
        sitting.querySelector('b')!.textContent = String(pile.gull)
      } else slot.append(h('span', { class: 'gull', role: 'img', 'aria-label': label }, sprite('gull', 56), h('b', { class: 'helper-count', text: String(pile.gull) })))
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
    coach.show()
    daily = false
    round++
    setPlaying(false)
    stopCoaching()
    clearTimeout(chainTimer)
    combo.hidden = true
    overlay.replaceChildren()
  }

  /** Fetches every picture of a level. It must be done before `start`, so no tile is ever blank. */
  const fetchFaces = async (next: Level): Promise<void> => {
    const { wish } = progress
    const urls = new Set(next.tiles.map((t) => faceOf(t.kind)))
    for (const tile of next.tiles) {
      const art = tile.wrap && WRAP_ART[tile.wrap]
      if (art) urls.add(art)
    }
    if (wish) urls.add(portraitUrl(wish.who)).add(findUrl(wish.find))
    await Promise.all([...urls].map(loadImage))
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
    place = PLACES[progress.place]!
    mood = moodOf(level.level)
    const look = looksOf(chapterOf(level.level)).fresh
    board.dataset['season'] = look
    root.dataset['sky'] = look
    sound.score(look, mood === 'normal' ? 'level' : 'hard', progress.told['hilda'] === 3)
    sound.visit(place.x * WORLD.width, place.y * WORLD.height)
    pile = saved ? Pile.restore(saved.pile) : new Pile(level)
    gilded = level.level % 7 === 0 ? (level.level * 37 + 5) % pile.tiles.length : -1
    shown = [...pile.shelf]
    leaving.clear()
    columns = Math.max(...pile.tiles.map((t) => t.x + 2)) / 2
    rows = Math.max(...pile.tiles.map((t) => t.y + 2)) / 2
    sets = saved?.sets ?? pile.setsLeft
    made = landed = saved?.landed ?? 0
    earned = saved?.earned ?? 0
    rescues = saved?.rescues ?? 0
    helped = saved?.helped ?? false
    chain = chainUntil = 0
  }
  function drawLevel(): void {
    table.classList.remove('gone')
    root.classList.remove('won')
    if (daily) title.replaceChildren(h('b', { text: 'Daily' }), h('small', { text: new Date(progress.daily.day).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' }) }))
    else title.replaceChildren(h('b', { text: place.name }), h('small', {}, h('span', { class: 'level-word', text: 'Level ' }), String(level.level), MOOD_NAME[mood] ? h('span', { class: `mood ${mood}`, text: MOOD_NAME[mood] }) : null))
    drawPurse()
    sound.prepare([...new Set(pile.tiles.map((t) => t.kind).filter((k) => k !== GIFT))])
    for (let i = 0; i < landed; i++) scene.settle(scene.spot(place, i, sets), place.size * BLOOM)
    nodes = new Map(pile.tiles.filter((t) => pile.lying.has(t.id) || shown.includes(t)).map((tile) => [tile.id, h('button', { type: 'button', class: 'tile', 'data-id': tile.id }, h('span', { class: 'face' }, faceFor(tile)))]))
    for (const [id, node] of nodes) mark(node, pile.tiles[id]!)
    nodes.get(gilded)?.classList.add('gilded')
    table.replaceChildren(...nodes.values(), water, tideCount)
    chip.element.disabled = daily
    if (daily) chip.element.hidden = true
    else chip.draw()
    buttons.clear()
    for (const name of daily ? [] : helpersAt(level.level)) {
      const helper = HELPERS[name]
      buttons.set(name, h('button', { type: 'button', class: `helper ${name}`, onclick: () => useHelper(name) },
        icon(name), h('span', { class: 'helper-name', text: helper.name }), h('b', { class: 'helper-count' })))
    }
    helperRow.replaceChildren(...buttons.values())
    if (daily) helperRow.append(h('span', { class: 'daily-goal', text: '10 points per free space after each set' }))
    drawHelpers()
  }
  function dropLayers(mine: number): number {
    const layers = Math.max(...pile.tiles.map((t) => t.z)) + 1
    const pause = Math.min(135, 480 / layers)
    const lift = innerHeight * .42
    const lying = pile.rest()
    const fall = (tile: Tile): void => {
      const node = nodes.get(tile.id)!
      node.classList.remove('to-come')
      if (calm()) return
      node.firstElementChild!.animate([{ transform: `translateY(-${lift}px) rotate(${(tile.id % 5) * 8 - 16}deg)`, opacity: 0 }, { transform: 'translateY(6px)', opacity: 1, offset: 0.75 }, { transform: 'none', opacity: 1 }],
        { duration: 305, delay: (tile.x + tile.y) * 5, fill: 'backwards', easing: 'cubic-bezier(.3,.7,.4,1)' })
    }
    // A slow phone paints each tile for 8 ms. If it gets them all at once, the box stays empty for a second.
    for (const tile of lying) nodes.get(tile.id)!.classList.add('to-come')
    for (let z = 0; z < layers; z++) {
      const drop = (): void => { if (mine === round) lying.filter((t) => t.z === z).forEach(fall) }
      if (z === 0) drop()
      else setTimeout(drop, z * pause)
      setTimeout(() => { if (mine === round) sound.cue('place') }, 230 + z * pause)
    }
    return 305 + (layers - 1) * pause + Math.max(0, ...lying.map(t => (t.x + t.y) * 5))
  }
  async function start(next: Level, saved: Game | null, challenge: boolean): Promise<void> {
    stop()
    daily = challenge
    const mine = round
    prepareLevel(next, saved)
    drawLevel()
    resize(850)
    keep()
    if (!calm()) {
      await wait(dropLayers(mine))
      if (mine !== round) return
    }
    // A saved full shelf goes straight to the rescue choices.
    if (pile.full) { void lose(); return }
    setPlaying(true)
    warnShelf()
    drawHelpers()
    introduce()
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
      nodes.get(tile.id)?.firstElementChild?.animate([{ transform: 'none' }, { transform: 'translateX(-5px)' }, { transform: 'translateX(5px)' }, { transform: 'none' }], { duration: 200 })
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
    if (pile.shelf.length === pile.places - 2) coach.suggest('shelf', 'Two spaces left. Look for a pair!', null, 'tight')
  }
  function tap(tile: Tile): void {
    if (!playing || shown.includes(tile)) return
    coach.clearLight()
    coach.wake()
    const lastPlace = pile.shelf.length === pile.places - 1
    const result = pile.pick(tile)
    if (!result.ok) { reject(tile, result.blockers); return }
    scene.tileTapped()
    if (!calm()) nodes.get(tile.id)?.firstElementChild?.animate([
      { transform: 'scale(.9)' }, { transform: 'translateY(-8%) scale(1.07)', offset: .42 }, { transform: 'none' },
    ], { duration: FLY_MS, easing: 'ease-out' })
    const last = shown.findLastIndex((t) => t.kind === tile.kind && !leaving.has(t))
    shown.splice(last < 0 ? shown.length : last + 1, 0, tile)
    release(result.loosened, [tile])
    if (result.matched.length > 0) matched(result.matched, tile, lastPlace)
    else shelfTip(tile.kind)
    after()
  }
  function after(): void {
    arrange()
    drawHelpers()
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
    if (!finale && !bonus) comboTip(multiplier)
    drawCombo(multiplier)
    buzz(chain > 2 ? 'combo' : 'set')
    setTimeout(() => { if (mine === round) void clear(tiles, times, { wished, finale, gift }) }, FLY_MS)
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
    await showMended(root, kind, `${all} of ${FINDS.length} finds mended`, stage)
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
      if (calm()) { node.remove(); return }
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
    if (!gift) pop(`+${times}`, at)
    coach.react(finale)
    if (!daily) void flyCoins(at, purse, party ? 3 : 1, stage, () => { if (mine === round && !pile.won) drawPurse() })
    if (wished) void shine(at, middleOf(chip.element)).then(() => {
      if (mine !== round) return
      chip.draw(wished)
      chip.bump()
      if (!isGranted(wished)) {
        if (playing && wished.made === wished.sets - 1) coach.suggest('wish', wishTip(wished), chip.element, 'wish-progress')
        return
      }
      for (const [id, node] of nodes) mark(node, pile.tiles[id]!)
      sound.cue('reveal')
      if (playing && progress.settings.tips) coach.show('wish', wishTip(wished))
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
    combo.replaceChildren(h('b', { text: `x${times}` }), ...(pearls ? [sprite('pearl', 24)] : []), h('span', { text: pearls ? `${progress.pearls || 3}/3` : CHEERS[times]! }), h('i', { style: `animation-duration:${COMBO_MS}ms` }))
    if (!calm()) combo.animate([{ transform: 'scale(.94)' }, { transform: 'none' }], { duration: 150 })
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
    sound.cue('undo')
    for (const t of pile.rest()) {
      const node = nodes.get(t.id)!
      mark(node, t)
      node.querySelector('img')!.src = heldUrl(faceOf(t.kind))!
      if (!calm()) node.firstElementChild!.animate([{ transform: 'rotateY(90deg) scale(.9)' }, { transform: 'none' }], { duration: 210 })
    }
  }
  function useHelper(name: Helper): void {
    if (!playing) return
    coach.show()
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
    await wait(420)
    if (mine !== round) return
    sound.cue('lost')
    if (!calm()) shelf.animate([{ transform: 'none' }, { transform: 'translateX(-9px)' }, { transform: 'translateX(8px)' }, { transform: 'translateX(-5px)' }, { transform: 'none' }], { duration: 380 })
    await wait(500)
    if (mine !== round) return
    drawHelpers()
    const left = pile.setsLeft
    if (daily) {
      showCard(ending, 'Daily challenge', calm(), h('h2', { text: 'The shelf is full' }),
        h('p', { text: `${plural(left, 'set')} left. Try the same board again for free.` }),
        wideButton('Try again', 'primary', () => lost(true)), wideButton('To my island', 'plain', goHome))
      return
    }
    offerRescue(left)
  }
  function offerRescue(left: number): void {
    const price = rescuePrice(level.level, rescues)
    const canRescue = (): boolean => progress.coins >= price
    const tip = price ? 'Check the price or retry for free.' : 'Put three back for free this time!'
    const eligible = !daily && price > 0 && rescues === (rescuePrice(level.level, 0) === 0 ? 1 : 0)
    const adAllowed = eligible && level.level > 10
    coach.suggest('rescue', eligible && platform.state.status === 'owned' ? 'Put three back for free this time!'
      : canRescue() ? tip : 'Try again for free. Look for pairs!')
    const mine = round
    let busy = false
    const retry = wideButton('Try again for free', canRescue() ? 'plain' : 'primary', () => {
      closeOffer?.()
      lost(false)
    })
    const pay = h('button', { type: 'button', class: 'plank primary', onclick: () => {
      if (!busy && canRescue() && !pay.hidden) rescue(price)
    } }, h('span', { text: price ? 'Put three back' : 'Put three back for free' }),
    price ? h('span', { class: 'goods' }, coin(), String(price)) : null)
    const free = wideButton('Put three back for free', 'primary', () => {
      if (!busy && eligible && platform.state.status === 'owned') rescue(0)
    })
    const watch = wideButton('Watch an ad to put three back', 'plain', async () => {
      if (!adAllowed || busy || watch.hidden || !platform.state.ready) return
      busy = true
      draw()
      const outcome = await platform.requestReward({ started: () => sound.suspend('ad'), ended: () => sound.release('ad') })
      if (mine !== round || !retry.isConnected) return
      busy = false
      if (outcome === 'granted') rescue(0)
      else draw()
    })
    function draw(): void {
      const owned = eligible && platform.state.status === 'owned'
      free.hidden = !owned
      pay.hidden = !canRescue() || owned
      watch.hidden = !adAllowed || !platform.state.ready || busy
      retry.disabled = pay.disabled = free.disabled = busy
      retry.classList.toggle('primary', !canRescue() && !owned)
      retry.classList.toggle('plain', canRescue() || owned)
    }
    draw()
    showCard(ending, 'The shelf is full', calm(),
      h('h2', { text: left <= 5 ? 'So close!' : 'The shelf is full' }),
      h('p', { text: (left <= 5 ? 'Only ' : '') + plural(left, 'set') + ' left.' }),
      free, pay, watch, retry)
    if (price > 0) {
      const unsubscribe = platform.observe(draw)
      closeOffer = () => {
        unsubscribe()
        closeOffer = undefined
        if (eligible) platform.action('clear')
      }
      if (adAllowed) platform.action('prepare')
    }
  }
  function rescue(price: number): void {
    closeOffer?.()
    rescues++
    helped = true
    progress.coins -= price
    drawPurse()
    ending.replaceChildren()
    coach.show()
    const back = pile.makeRoom(SET)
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
    const hidden = won || root.classList.contains('home') ? null : { x: b.left + RIM, y: b.top + RIM, width: b.width - 2 * RIM, height: b.height - 2 * RIM }
    if (innerWidth > innerHeight) return { open: { x: 0, y, width: b.left, height: (won ? innerHeight : shelf.getBoundingClientRect().top) - y }, hidden }
    const below = won ? ending.querySelector('.end-card')?.getBoundingClientRect().top ?? innerHeight * ABOVE_CARD : b.top
    return { open: { x: 0, y, width: innerWidth, height: Math.max(STRIP, below - y) }, hidden }
  }
  function resize(ms = 0): void {
    scene.resize(openings())
    if (root.classList.contains('home')) { scene.lookAtAll(ms); return }
    if (root.classList.contains('won')) scene.lookAtAll(ms)
    else scene.look(place, ms)
    table.classList.add('still')
    arrange(true)
    if (playing && level.level <= COACHED) stirred()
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

  return { cheer, reading, fetchFaces, start, stop, resize, frame: () => scene.open(openings()), drawPurse }
}
