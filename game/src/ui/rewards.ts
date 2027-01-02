import { findUrl } from '../art/assets.ts'
import type { Cue } from '../audio/audio.ts'
import { OBJECTS } from '../content/objects.ts'
import type { Spot } from '../island/camera.ts'
import { coinsIn, type Goody } from '../save/presents.ts'
import { MEND_COINS } from '../save/progress.ts'
import { buzz } from './buzz.ts'
import { announce, h, picture } from './dom.ts'
import { HELPERS } from './helpers.ts'
import { icon } from './icons.ts'
import { coin, sprite, vanish, wait } from './parts.ts'

export type Stage = { calm: () => boolean; cue: (name: Cue) => void }
export const centreOf = (b: DOMRect): Spot => ({ x: b.left + b.width / 2, y: b.top + b.height / 2 })
export const middleOf = (element: Element): Spot => { return centreOf(element.getBoundingClientRect()) }

const COIN_MS = 475
/** Coins fly from a spot to the purse. The purse shows the new sum when the first one lands. */
export async function flyCoins(from: Spot, purse: HTMLElement, count: number, { calm }: Stage, landed: () => void): Promise<void> {
  if (calm()) { landed(); return }
  const to = middleOf(purse.querySelector('img') ?? purse)
  const flights = Array.from({ length: count }, (_, i) => {
    const flying = h('span', { class: 'flying-coin', 'aria-hidden': 'true' }, coin())
    document.body.append(flying)
    const aside = (i - (count - 1) / 2) * 26
    return vanish(flying, [
      { transform: `translate(${from.x}px, ${from.y}px) scale(.5)`, opacity: 0 },
      { transform: `translate(${from.x + aside}px, ${from.y - 34 - (i % 3) * 14}px) scale(1.1)`, opacity: 1, offset: 0.3, easing: 'cubic-bezier(.5,0,.8,.5)' },
      { transform: `translate(${to.x}px, ${to.y}px) scale(.8)`, opacity: 1 },
    ], { duration: COIN_MS, delay: i * 55, fill: 'backwards' })
  })
  await flights[0]
  landed()
  if (!calm()) purse.animate([{ transform: 'none' }, { transform: 'scale(1.16)' }, { transform: 'none' }], { duration: 240, iterations: Math.min(3, count) })
  await Promise.all(flights)
}

export function tally(amount: number, { calm, cue }: Stage, prefix = '+'): HTMLElement {
  const node = h('b', { text: `${prefix}${amount}` })
  if (calm()) return node
  const begin = performance.now(), ms = Math.min(900, 300 + amount * 6)
  let ticks = 0
  const step = (now: number): void => {
    const share = calm() ? 1 : Math.min(1, Math.max(0, now - begin) / ms)
    node.textContent = `${prefix}${Math.round(amount * share)}`
    if (share * 5 > ticks) { ticks++; cue('coin') }
    if (share < 1 && node.isConnected) requestAnimationFrame(step)
    else node.textContent = `${prefix}${amount}`
  }
  // It starts once the card is there.
  requestAnimationFrame(step)
  return node
}

function goodyNode(goody: Goody): HTMLElement {
  const named = (image: Element, text: string, look = ''): HTMLElement => h('span', { class: `goody ${look}` }, h('span', { class: 'goody-art' }, image), h('b', { text }))
  switch (goody.kind) {
    case 'coins': return named(coin(), `+${goody.amount}`)
    case 'helper': return named(h('span', { class: `helper-badge ${goody.name}` }, icon(goody.name)), `${HELPERS[goody.name].name} +${goody.count}`)
    case 'treat': return named(sprite(goody.treat.id, 62), goody.treat.name, 'rare decoration')
    case 'animal': return named(sprite(goody.animal.id, 62), goody.animal.name, goody.animal.id === 'mallard' ? 'rare drake' : 'rare')
  }
}
const SHAKE_MS = 520
/** A closed crate that the player opens with a tap. What is inside jumps out. */
export function crate(goodies: readonly Goody[], purse: HTMLElement, stage: Stage, opened: () => void, drawPurse: () => void): HTMLElement {
  const { calm, cue } = stage
  const box = h('button', { type: 'button', class: 'crate', onclick: () => void open() }, h('i', { class: 'engraving unopened' }), h('b', { text: 'Open the present' }))
  const place = h('div', { class: 'crate-place' }, box)
  async function open(): Promise<void> {
    box.disabled = true
    buzz('open')
    cue('chest')
    if (!calm()) {
      cue('place')
      await box.firstElementChild!.animate([{ transform: 'none' }, { transform: 'rotate(-7deg) scale(1.05)' }, { transform: 'rotate(7deg) scale(1.1)' }, { transform: 'rotate(-7deg) scale(1.13)' }, { transform: 'scale(1.2, .82)' }], { duration: SHAKE_MS }).finished.catch(() => undefined)
    }
    if (!place.isConnected) return
    cue('reveal')
    const nodes = goodies.map(goodyNode)
    const empty = h('i', { class: 'engraving crate-empty' })
    place.replaceChildren(empty, h('div', { class: 'goodies' }, ...nodes))
    announce(`In the present: ${nodes.map((n) => n.textContent).join(', ')}.`)
    if (!calm()) {
      const from = middleOf(empty)
      const destinations = nodes.map(middleOf)
      empty.animate([{ transform: 'scale(1.2, .82)' }, { transform: 'scale(.92, 1.12)' }, { transform: 'none' }], { duration: 320 })
      for (let i = 0; i < 9; i++) {
        const gold = coin()
        empty.append(gold)
        const angle = Math.PI * i / 8
        const dx = Math.round(Math.cos(angle) * 88)
        gold.animate([{ transform: 'scale(.2)' }, { transform: 'translate(' + dx + 'px,' + (-40 - Math.sin(angle) * 85) + 'px) rotate(270deg)' },
          { transform: 'translate(' + dx * 1.3 + 'px,35px) rotate(540deg)', opacity: 0 }], { duration: 850, delay: i * 36, fill: 'both' }).onfinish = () => gold.remove()
      }
      nodes.forEach((n, i) => {
        const to = destinations[i]!
        n.animate([{ transform: `translate(${from.x - to.x}px, ${from.y - to.y}px) scale(.2)`, opacity: 0 }, { transform: 'translateY(-26px) scale(1.15)', opacity: 1, offset: 0.65 }, { transform: 'none' }], { duration: 520, delay: 80 + i * 110, fill: 'backwards', easing: 'ease-out' })
      })
      await wait(520 + nodes.length * 110)
      if (!place.isConnected) return
    }
    const amount = coinsIn(goodies)
    const from = amount > 0 ? middleOf(nodes[goodies.findIndex((g) => g.kind === 'coins')]!) : null
    opened()
    if (from) void flyCoins(from, purse, Math.min(8, Math.ceil(amount / 15)), stage, drawPurse)
  }
  return place
}

const MENDED_MS = 2700
/** A tap closes it, but not the one that was still on its way to a find. */
const TOO_SOON_MS = 450
/** The moment in which a worn find turns good as new. Play waits behind it. */
export function showMended(root: HTMLElement, find: string, sum: string, { calm, cue }: Stage, slowBoard: boolean): Promise<void> {
  const { name } = OBJECTS[find]!
  const layer = h('div', { class: 'mended' },
    h('div', { class: 'mended-find' }, h('i', { class: slowBoard ? 'still-glow' : 'rays' }), picture(findUrl(find), 'worn'), picture(findUrl(find, '-after'), 'new')),
    h('h2', { text: 'Good as new!' }), h('p', { text: name }),
    h('p', { class: 'earned' }, coin(), h('b', { text: `+${MEND_COINS}` })), h('small', { text: sum }))
  root.append(layer)
  announce(`${name} is good as new. ${MEND_COINS} coins.`)
  cue('reveal')
  buzz('mended')
  const begin = performance.now()
  return new Promise((done) => {
    const close = (): void => {
      clearTimeout(timer)
      removeEventListener('keydown', key, { capture: true })
      if (calm()) layer.remove()
      else void vanish(layer, [{ opacity: 1 }, { opacity: 0 }], { duration: 180, fill: 'forwards' })
      done()
    }
    const timer = setTimeout(close, MENDED_MS)
    const tap = (): void => { if (performance.now() - begin > TOO_SOON_MS) close() }
    // The find that has the focus below must not be taken by the same key.
    const key = (event: KeyboardEvent): void => { event.preventDefault(); event.stopImmediatePropagation(); tap() }
    layer.addEventListener('pointerdown', tap)
    addEventListener('keydown', key, { capture: true })
  })
}
