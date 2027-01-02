import type { Sound } from '../audio/audio.ts'
import { GOLDEN_SAIL, findUrl } from '../art/assets.ts'
import { onLand, shareOf, WILDLIFE, type Point } from '../content/island.ts'
import { COVE, PINEWOOD, route } from '../content/archipelago.ts'
import { landmarkAt, middleOf, type LandmarkDef } from '../content/landmarks.ts'
import { OBJECTS } from '../content/objects.ts'
import { PEOPLE } from '../content/people.ts'
import { ISLES, TREATS, type Treat } from '../content/seasons.ts'
import type { Size, Spot } from '../island/camera.ts'
import type { Scene } from '../island/scene.ts'
import { CHOICE_FROM, mayChoose, spotOf } from '../save/places.ts'
import type { Progress } from '../save/progress.ts'
import { toldBy } from '../save/wishes.ts'
import { focusOn, h } from './dom.ts'
import { Guide } from './guide.ts'
import { wideButton } from './parts.ts'

type Options = {
  root: HTMLElement; scene: Scene; sound: Sound; progress: Progress; save: () => void; calm: () => boolean
  /** Something else lies over the island. */
  busy: () => boolean
  /** The place of the next level has changed, or a thing has been moved. */
  finishShopping: () => void; shop: () => void; chart: () => void; changed: () => void; tapped: (id: string) => void
}
type Touch = { place: (treat: Treat) => void; hint: () => void; leave: () => void }

/** The top of something on the screen, and where its lower edge is. */
type Top = Spot & { below: number }

/** A finger that moves less than this has tapped. */
const STILL = 10
const BUBBLE_MS = 4200
/** The room that the first hint takes above the hand. */
const HINT = { width: 270, height: 130 }
const HAND = { width: 60, height: 70 }
/** Bubbles keep this far from the edge of the screen. */
const EDGE = 10
const STEP = 8
const KEYS: Readonly<Record<string, Point>> = { ArrowLeft: [-STEP, 0], ArrowRight: [STEP, 0], ArrowUp: [0, -STEP], ArrowDown: [0, STEP] }
const LEARNT = 'island'

/** Fingers on the island itself: it can be dragged, everyone and everything on it answers a tap, and things from the shop can be moved. */
export function createTouch({ root, scene, sound, progress, save, calm, busy, changed, shop, chart, tapped, finishShopping }: Options): Touch {
  const layer = h('div', { class: 'touch-layer' })
  const guide = new Guide(layer, calm)
  root.append(layer)
  let timer: ReturnType<typeof setTimeout> | undefined
  let moving: { treat: Treat; at: Point; sign: HTMLElement } | null = null
  let second: { id: number; x: number; y: number } | null = null
  let finger: { id: number; from: Point; last: Point; still: boolean; carries: Point | null } | null = null

  const onScreen = (at: Point): Spot => { const { x, y } = shareOf(at); return scene.toScreen(x, y) }
  function quiet(): void {
    clearTimeout(timer)
    guide.hide()
    layer.querySelector('.bubble')?.remove()
  }
  /** The left edge of something around this point that stays on the screen. */
  const leftOf = (x: number, { width }: Size): number => Math.min(innerWidth - width - EDGE, Math.max(EDGE, x - width / 2))
  /** Whether something of this size here is on the screen and leaves all signs and buttons in sight. */
  function clear([left, top]: Point, { width, height }: Size): boolean {
    const signs = [...root.querySelectorAll('.home-signs > *, .level-tools > *, .home-actions > *, .chart-button, .logbook-button, .home-pip')].map((e) => e.getBoundingClientRect())
    return top >= EDGE && top + height <= innerHeight - EDGE && left >= EDGE && left + width <= innerWidth - EDGE && !signs.some((r) => r.width > 0 && r.right > left && r.left < left + width && r.bottom > top && r.top < top + height)
  }
  /** A few words above something on the screen, below it or beside the signs when there is no room. */
  function say(at: Top, name: string, words: string, button?: { label: string; run: () => void }): HTMLElement {
    quiet()
    const node = h('div', { class: 'bubble', role: 'status' }, h('b', { text: name }), h('span', { text: words }),
      button && h('button', { type: 'button', class: 'bubble-button', text: button.label, onclick: () => { quiet(); button.run() } }))
    layer.append(node)
    const size = node.getBoundingClientRect()
    const left = leftOf(at.x, size), above = at.y - size.height - 14
    const signs = [...root.querySelectorAll('.home-signs > *')].map((e) => e.getBoundingClientRect())
    const beside = signs[0]!.right + EDGE, under = Math.max(...signs.map((r) => r.bottom)) + EDGE
    const places: Point[] = [[left, above], [left, at.below], [beside, above], [beside, EDGE], [left, under]]
    const [x, y] = places.find((p) => clear(p, size)) ?? [left, Math.max(EDGE, above)]
    node.style.left = `${x}px`
    node.style.top = `${y}px`
    if (!calm()) node.animate([{ transform: 'translateY(12px) scale(.7)', opacity: 0 }, { transform: 'none' }], { duration: 200, easing: 'ease-out' })
    const dismissLater = (): void => { timer = setTimeout(quiet, BUBBLE_MS) }
    if (button) {
      node.addEventListener('focusin', () => clearTimeout(timer))
      node.addEventListener('focusout', dismissLater)
    }
    dismissLater()
    return node
  }

  function answer(sprite: string): void {
    const top = scene.placeOf(sprite)!
    scene.poke(sprite)
    const treat = TREATS.find((t) => t.id === sprite)
    if (treat) {
      sound.cue('place')
      let source = 'From the shop'
      if ('reward' in treat) source = treat.reward === 'voyage' ? 'Voyage reward' : 'Logbook award'
      say(top, treat.name, source, { label: 'Move', run: () => place(treat) })
      return
    }
    const animal = WILDLIFE.find((a) => a.id === sprite)
    scene.burst(top.x, top.y + 12, 10, 0.5)
    if (animal) { sound.answer(animal.id); say(top, animal.name, animal.returns); return }
    if (sprite === GOLDEN_SAIL) { sound.cue('ship'); say(top, 'Golden Sail', 'Your Premium boat has found a home here.'); return }
    if (sprite === 'merchant') { sound.cue('ship'); shop(); return }
    if (sprite === 'whale') { sound.cue('splash'); say(top, 'A passing whale', 'A tail, a splash and a little wave.'); return }
    if (sprite === 'message' || sprite === 'pearl') return beachTreasure(sprite, top)
    const visitor = ISLES.find((i) => i.animal === sprite)
    if (visitor) { sound.cue('chirp'); say(top, visitor.family, 'Home from ' + visitor.name + '.'); return }
    if (scene.island === COVE) answerStory(sprite, top)
  }
  function beachTreasure(sprite: string, top: Top): void {
    if (progress.beachLevel === progress.level) return
    progress.records.chests++
    progress.beachLevel = progress.level
    progress.coins += 5
    save()
    changed()
    sound.cue('pearl')
    if (sprite === 'message') say(top, 'A letter from Otto', 'Five coins and an invitation to sail!', { label: 'Open map', run: chart })
    else say(top, 'A pearl on the beach', 'Five coins tucked inside the shell.')
  }
  function answerStory(sprite: string, top: Top): void {
    const person = PEOPLE.find((p) => p.id === sprite)
    const story = person ? toldBy(person, progress.told).at(-1)! : PEOPLE.flatMap((p) => p.stories).find((s) => findUrl(s.find, '-after') === sprite)!
    if (!person && story.find === 'radio') {
      const { name, ready } = sound.tuneRadio(progress.told['hilda'] === 3)
      const bubble = say(top, 'Rosa’s radio', ready ? 'Tuning in to ' + name + '…' : name)
      void ready?.then(playing => {
        if (bubble.isConnected) say(top, 'Rosa’s radio', playing ? name : 'Station unavailable')
      })
      return
    }
    sound.answer(story.find)
    if (person) say(top, person.name, story.thanks)
    else say(top, OBJECTS[story.find]!.name, OBJECTS[story.find]!.story)
  }
  function visit(landmark: LandmarkDef, at: Point): void {
    const { name, place: index, words, area: [left, top, right, bottom] } = landmark
    const grey = scene.isGrey(middleOf(landmark.area))
    // The smoke stays in sight.
    const start = onScreen([(left + right) / 2, top]), spot = { x: start.x, y: Math.min(start.y + (landmark.smoke ? -30 : 10), at[1] - 20), below: onScreen([left, bottom]).y + 6 }
    if (grey) sound.cue('bench')
    else { sound.answer(landmark.sound); scene.wake(landmark) }
    const next = scene.island === route(progress).island && (progress.level !== progress.pinewoodStart || index < 2)
      && mayChoose(progress) && !progress.done.includes(index) && progress.place !== index
    const missing = progress.place === index ? 'The next level brings it back to life.' : 'Nobody has been here for a long time.'
    say(spot, name, grey ? missing : words,
      next ? { label: 'Next level here', run: () => { progress.place = index; save(); sound.cue('place'); changed(); say(spot, name, 'The next level is played here.') } } : undefined)
  }
  function tap(x: number, y: number): void {
    const at = scene.toWorld(x, y)
    sound.visit(...at, scene.island === PINEWOOD)
    const sprite = scene.hit(x, y), landmark = landmarkAt(at, scene.island.landmarks)
    quiet()
    if (sprite) { tapped(sprite); answer(sprite) }
    else if (landmark) { tapped(landmark.id); visit(landmark, [x, y]) }
    else {
      if (!calm()) {
        const ripple = h('span', { class: 'island-ripple', style: `left:${x}px;top:${y}px` })
        layer.append(ripple)
        ripple.animate([{ scale: '0.2', opacity: 1 }, { scale: '1.6', opacity: 0 }], { duration: 460 }).finished.then(() => ripple.remove()).catch(() => ripple.remove())
      }
      return
    }
    learnt()
  }
  function learnt(): void { if (!progress.seen.includes(LEARNT)) { progress.seen.push(LEARNT); save() } }

  function place(treat: Treat): void {
    leave()
    const at = spotOf(treat, progress.spots)
    const done = wideButton('Done', 'primary', () => { const { treat: { id } } = moving!; leave(); scene.lookAtAll(700); scene.poke(id); sound.cue('coin'); changed(); finishShopping() })
    const sign = h('p', { class: 'sign cream', role: 'status' })
    moving = { treat, at, sign }
    tellHow()
    done.addEventListener('keydown', (event) => {
      const step = KEYS[event.key]
      if (!step || !moving) return
      event.preventDefault()
      put([moving.at[0] + step[0], moving.at[1] + step[1]])
      drop()
    })
    layer.append(h('div', { class: 'moving' }, sign, done))
    root.classList.add('moving-thing')
    scene.choose(treat.id)
    scene.lookClose(at)
    focusOn(done)
  }
  function tellHow(): void { if (moving) moving.sign.textContent = `${moving.treat.name}: drag it where you like` }
  function put(at: Point): void { if (moving) { moving.at = at; scene.put(moving.treat.id, at) } }
  /** It stays on dry land only. From the water it goes back to where it stood. */
  function drop(): void {
    if (!moving) return
    const { treat, at } = moving
    if (onLand(at)) { progress.spots[treat.id] = at; save(); sound.cue('place'); tellHow(); return }
    put(spotOf(treat, progress.spots))
    sound.cue('reject')
    moving.sign.textContent = 'It would float away! Try dry land.'
  }
  /** Ends whatever is going on here, for another screen. */
  function leave(): void {
    quiet()
    if (moving && finger?.carries) put(spotOf(moving.treat, progress.spots))
    moving = null
    second = null
    finger = null
    scene.choose(null)
    root.classList.remove('moving-thing')
    layer.replaceChildren()
  }

  /** Shows once that the island answers. */
  function hint(): void {
    if (!progress.settings.tips || progress.level < CHOICE_FROM || progress.seen.includes(LEARNT) || busy() || moving) return
    // A living house near the middle of the screen, where the words and the hand have room.
    const middles = scene.island.landmarks.map(({ area }) => middleOf(area)).filter((m) => !scene.isGrey(m)).map(onScreen)
    const far = ({ x, y }: Spot): number => Math.hypot(x - innerWidth / 2, y - innerHeight / 2)
    const short = innerHeight < 420
    const box = short ? { width: 220, height: 104 } : HINT
    middles.sort((a, b) => far(a) - far(b))
    const near = middles.filter(({ x, y }) => x > 0 && x < innerWidth && clear([leftOf(x, box), y - box.height], box))
    const at = near.find(({ x, y }) => clear([leftOf(x, HAND), y], HAND)) ?? near[0] ??
      middles.find(({ x, y }) => x > 0 && x < innerWidth && clear([leftOf(x, HAND), y], HAND))
    if (!at) return
    say({ x: at.x, y: at.y - 20, below: at.y }, 'Tap the island!', short ? 'Try a house or animal.' : 'Houses, animals and people answer.')
    clearTimeout(timer)
    guide.tap(new DOMRect(at.x - 10, at.y - 10, 20, 20))
  }

  const over = (event: PointerEvent): boolean => !root.classList.contains('home') || busy() || (event.target instanceof Element && event.target.closest('button, dialog, .bubble') !== null)
  addEventListener('pointerdown', (event) => {
    if (over(event) || event.button !== 0) return
    if (finger) {
      if (!moving && !second) {
        second = { id: event.pointerId, x: event.x, y: event.y }
        finger.still = false
        quiet()
      }
      return
    }
    const from: Point = [event.clientX, event.clientY]
    let carries: Point | null = null
    if (moving) {
      const { treat, at } = moving
      if (scene.hit(...from) === treat.id) {
        const [x, y] = scene.toWorld(...from)
        carries = [at[0] - x, at[1] - y]
      }
    }
    finger = { id: event.pointerId, from, last: from, still: true, carries }
  })
  addEventListener('pointermove', (event) => {
    if (finger && second && (event.pointerId === finger.id || event.pointerId === second.id)) {
      const first = event.pointerId === finger.id
      const [x, y] = first ? [second.x, second.y] : finger.last
      const [oldX, oldY] = first ? finger.last : [second.x, second.y]
      scene.pinch(x, y, Math.hypot(event.x - x, event.y - y) / Math.max(1, Math.hypot(oldX - x, oldY - y)))
      if (first) finger.last = [event.x, event.y]
      else second = { id: event.pointerId, x: event.x, y: event.y }
      return
    }
    if (event.pointerId !== finger?.id) {
      if (event.pointerType === 'mouse') point(event)
      return
    }
    const { clientX: x, clientY: y } = event
    if (finger.still && Math.hypot(x - finger.from[0], y - finger.from[1]) < STILL) return
    finger.still = false
    if (finger.carries) { const [wx, wy] = scene.toWorld(x, y); put([wx + finger.carries[0], wy + finger.carries[1]]) }
    else { quiet(); scene.pan(x - finger.last[0], y - finger.last[1]); sound.visit(...scene.toWorld(innerWidth / 2, innerHeight / 2), scene.island === PINEWOOD) }
    finger.last = [x, y]
  })
  addEventListener('pointerup', (event) => {
    if (event.pointerId === second?.id) { second = null; return }
    if (event.pointerId !== finger?.id) return
    second = null
    const { still, carries, from } = finger
    finger = null
    if (moving) {
      if (still && !carries) put(scene.toWorld(...from))
      if (carries ? !still : still) drop()
    } else if (still && !root.querySelector('.scenic')) tap(...from)
  })
  addEventListener('pointercancel', (event) => {
    if (event.pointerId === second?.id) { second = null; return }
    if (event.pointerId !== finger?.id) return
    second = null
    finger = null
    if (moving) put(spotOf(moving.treat, progress.spots))
  })
  function point(event: PointerEvent): void {
    const answers = !over(event) && (scene.hit(event.clientX, event.clientY) !== null || (!moving && landmarkAt(scene.toWorld(event.clientX, event.clientY), scene.island.landmarks) !== undefined))
    root.classList.toggle('answers', answers)
  }

  return { place, hint, leave }
}
