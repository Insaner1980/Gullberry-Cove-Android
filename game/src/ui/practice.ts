import { UI_URL } from '../art/assets.ts'
import { OBJECTS } from '../content/objects.ts'
import { beside, GIFT, Pile, type Tile } from '../puzzle/rules.ts'
import type { Game } from '../save/progress.ts'
import { focusOn, h, picture, plural } from './dom.ts'
import { LESSONS, type Topic } from './lessons.ts'
import { faceOf } from './parts.ts'
import { centreOf } from './rewards.ts'
import { pip } from './pip.ts'

export const canPractise = (topic: Topic): boolean => ['magnet', 'undo', 'shuffle', 'ice', 'rope', 'lock', 'gull', 'tide', 'parcel'].includes(topic)

type Activity = {
  target: HTMLElement
  marks: HTMLElement[]
  exampleKey?: boolean
  step: string
  result: string
  play: (layer: HTMLElement) => void
}

const face = (tile: Tile): HTMLImageElement => picture(faceOf(tile.kind))
const node = (tile: Tile): HTMLElement => document.querySelector<HTMLElement>(`.tile[data-id="${tile.id}"]`)!
const at = (el: HTMLElement): DOMRect => el.getBoundingClientRect()
function cover(el: HTMLElement, target: HTMLElement): void {
  const box = at(target)
  el.style.cssText = `left:${box.x}px;top:${box.y}px;width:${box.width}px;height:${box.height}px`
}

/** All moving pieces are copies in the dialog. Even an interrupted preview leaves the game untouched. */
function fly(layer: HTMLElement, tile: Tile, from: DOMRect, to: { x: number; y: number }, vanish = false): void {
  const start = centreOf(from)
  const ghost = h('span', { class: 'sample practice-tile' + (vanish ? ' match' : ''), 'aria-hidden': 'true' }, face(tile))
  ghost.style.cssText = `left:${to.x}px;top:${to.y}px;--dx:${start.x - to.x}px;--dy:${start.y - to.y}px;width:${Math.max(32, from.width)}px`
  layer.append(ghost)
}

function clearSlot(layer: HTMLElement, tile: Tile): void {
  const empty = h('span', { class: 'practice-empty' })
  cover(empty, node(tile))
  layer.append(empty)
}

function reveal(layer: HTMLElement, tile: Tile): void {
  const copy = h('span', { class: 'sample practice-reveal' }, face(tile))
  cover(copy, node(tile))
  layer.append(copy)
}

/** Reuse the game's own choices on a detached pile. Never call a live button or the game's random generator. */
function activity(topic: Topic, pile: Pile): Activity | undefined {
  const helper = document.querySelector<HTMLElement>(`.helper.${topic}`)
  if (topic === 'magnet' && helper) return magnetDemo(pile, helper)
  if (topic === 'undo' && helper) return undoDemo(pile, helper)
  if (topic === 'shuffle' && helper) return shuffleDemo(pile.free(), helper)
  if (topic === 'tide' && pile.hasTide) return tideDemo(pile)
  if (topic === 'lock') return lockDemo(pile)
  if (topic === 'parcel') return parcelDemo(pile)
  if (topic === 'ice' || topic === 'rope' || topic === 'gull') return setDemo(pile, topic)
}

function magnetDemo(pile: Pile, helper: HTMLElement): Activity | undefined {
  const shelf = [...pile.shelf]
  const { taken } = pile.magnet()
  if (taken.length !== 3) return
  const here = taken.filter((t) => shelf.includes(t))
  const slot = document.querySelectorAll<HTMLElement>('.tray-shelf .slot')[here.length ? shelf.indexOf(here[0]!) : shelf.length]!
  const name = taken[0]!.kind === GIFT ? 'present' : OBJECTS[taken[0]!.kind]!.name.toLowerCase()
  return {
    target: helper, marks: here.map(node),
    step: here.length === 2 ? `Two ${name} tiles are on the shelf. Tap Magnet to pull in the third.` : 'Tap Magnet to complete a set, even from under other tiles.',
    result: 'Three matched! Your real tiles, coins and helpers are unchanged.',
    play: (layer) => {
      const to = centreOf(at(slot))
      for (const tile of taken) {
        const item = node(tile)
        fly(layer, tile, at(item.matches('.covered') ? helper : item), to, true)
      }
      for (const tile of here) clearSlot(layer, tile)
    },
  }
}

function undoDemo(pile: Pile, helper: HTMLElement): Activity | undefined {
  const last = pile.undo()
  if (!last) return
  const item = node(last)
  return {
    target: helper, marks: [item], step: 'Tap Undo to return the last tile to its place.',
    result: 'The last space is free again. Completed sets stay complete.',
    play: (layer) => {
      clearSlot(layer, last)
      fly(layer, last, at(item), { x: Number.parseFloat(item.style.getPropertyValue('--return-x')), y: Number.parseFloat(item.style.getPropertyValue('--return-y')) })
    },
  }
}

function shuffleDemo(free: Tile[], helper: HTMLElement): Activity | undefined {
  const a = free[0], b = free.find((t) => t.kind !== a?.kind)
  if (!a || !b) return
  return {
    target: helper, marks: [node(a), node(b)], step: 'Tap Shuffle. Watch the two glowing pictures in the pile.',
    result: 'The pictures can move. The pile keeps its shape and the shelf stays put.',
    play: (layer) => {
      fly(layer, a, at(node(a)), centreOf(at(node(b))))
      fly(layer, b, at(node(b)), centreOf(at(node(a))))
    },
  }
}

function tideDemo(pile: Pile): Activity {
  const wet = pile.rest().filter((t) => t.y >= pile.shore)
  const counter = document.querySelector<HTMLElement>('.tide-count')!
  return {
    target: counter, marks: wet.filter((t) => pile.isOpen(t)).map(node),
    step: `Tap the wave counter to see the water ${pile.isHigh ? 'fall' : 'rise'} after ${plural(pile.turnsIn, 'move')}.`,
    result: pile.isHigh ? 'The bottom row is available again.' : 'For three moves, take tiles above the water.',
    play: (layer) => {
      if (pile.isHigh) wet.filter((t) => pile.isOpen(t)).forEach((t) => reveal(layer, t))
      else {
        const water = h('span', { class: 'practice-water' })
        cover(water, document.querySelector<HTMLElement>('.tide')!)
        layer.append(water)
      }
    },
  }
}

function lockDemo(pile: Pile): Activity | undefined {
  const key = pile.free().find((t) => t.wrap === 'key')
  const locks = pile.rest().filter((t) => t.wrap === 'lock' && pile.isOpen(t))
  if (!locks.length) return
  return {
    target: key ? node(key) : node(locks[0]!), marks: locks.map(node), exampleKey: !key,
    step: key ? 'Tap the tile with the golden key to open every lock.' : 'The real key is covered. Tap this practice key to unlock the glowing tiles.',
    result: 'All locks open at once. There’s no need to finish a set first.',
    play: (layer) => { for (const lock of locks) reveal(layer, lock) },
  }
}

function parcelDemo(pile: Pile): Activity | undefined {
  const parcel = pile.rest().find((t) => pile.isSecret(t) && pile.blockers(t).length === 1 && pile.isFree(pile.blockers(t)[0]!))
  if (!parcel) return
  const top = pile.blockers(parcel)[0]!
  return {
    target: node(top), marks: [node(parcel)], step: 'Tap the tile covering this sample parcel.',
    result: 'The last tile is gone, so the parcel opens. This example holds a bell. Yours is still a surprise!',
    play: (layer) => reveal(layer, { ...parcel, kind: 'bell' }),
  }
}

const setResults = {
  ice: 'A tile in the set touched the ice. Now the frozen tile is free.',
  rope: 'One set unties every exposed rope.',
  gull: 'Each set lowers the number by one. At zero the gull leaves.',
}

function setDemo(pile: Pile, topic: keyof typeof setResults): Activity | undefined {
  const free = pile.free()
  const held = pile.rest().find((t) => t.wrap === topic && pile.isOpen(t) && (topic !== 'ice' || free.some((s) => beside(s, t))))
  const gull = topic === 'gull' ? document.querySelector<HTMLElement>('.tray-shelf .gull') : null
  const mark = held ? node(held) : gull
  const start = free.find((t) => topic !== 'ice' || (held && beside(t, held)))
  if (!mark || !start) return
  const ice = topic === 'ice'
  return {
    target: node(start), marks: [mark],
    step: ice ? 'Tap the glowing neighbour to see a set melt the ice.' : `Tap the glowing tile to see how a set helps with the ${topic}.`,
    result: setResults[topic],
    play: (layer) => {
      const box = at(node(start))
      const others = [...pile.shelf, ...free].filter((t) => t.kind === start.kind && t.id !== start.id)
      fly(layer, start, box, centreOf(box), true)
      for (const [i, offset] of [-1, 1].entries()) {
        const source = others[i] ? at(node(others[i])) : new DOMRect(box.x + offset * box.width, box.y, box.width, box.height)
        fly(layer, start, source, centreOf(box), true)
      }
      if (held) reveal(layer, held)
      else {
        const count = h('b', { class: 'practice-count', text: pile.gull > 1 ? String(pile.gull - 1) : 'Free' })
        cover(count, mark)
        layer.append(count)
      }
    },
  }
}

/** Only an unblocked, relevant action gets a live preview. Other cases use the handbook's illustrated example. */
export function preparePractice(topic: Topic, game: Game | null | undefined, page: HTMLElement, close: () => void, back: () => void): (() => void) | undefined {
  if (!game || !canPractise(topic) || !document.querySelector('#game:not(.home, .won) .board[aria-busy="false"]') || document.querySelector('.daily-score')) return
  const demo = activity(topic, Pile.restore(game.pile))
  if (demo) return () => practice(topic, demo, page, close, back)
}

function practice(topic: Topic, demo: Activity, page: HTMLElement, close: () => void, back: () => void): void {
  const layer = h('div', { class: 'rehearsal' })
  const title = h('h3', { text: 'Free practice' })
  const words = h('p', { role: 'status', text: demo.step })
  const replay = h('button', { type: 'button', text: 'Replay', hidden: true, onclick: reset })
  const info = h('button', { type: 'button', text: 'Guide', onclick: () => { stop(); back() } })
  const done = h('button', { type: 'button', class: 'finish-practice', text: 'Got it!', onclick: close })
  const note = h('div', { class: 'practice-note' }, pip(), title, words, h('div', { class: 'practice-actions' }, info, replay, done))
  page.replaceChildren(layer)
  const button = h('button', { type: 'button', class: 'practice-tap', 'aria-label': 'Practise ' + LESSONS[topic].title, onclick: () => {
    button.disabled = true
    layer.querySelectorAll('.practice-ring').forEach((el) => el.remove())
    demo.play(layer)
    void Promise.allSettled(layer.getAnimations({ subtree: true }).filter((a) => a.effect?.getComputedTiming().endTime !== Infinity).map((a) => a.finished)).then(() => {
      if (!layer.isConnected || !button.disabled) return
      note.classList.add('cheering')
      title.textContent = 'Well done!'
      done.textContent = 'Got it!'
      words.textContent = demo.result
      info.hidden = true
      replay.hidden = false
      focusOn(done)
    })
  } })
  if (demo.target.matches('.helper')) button.classList.add('practice-helper')
  if (demo.exampleKey) {
    button.classList.add('practice-key')
    button.append(picture(UI_URL.key))
  }
  function reset(): void {
    layer.replaceChildren(note)
    done.textContent = 'Exit practice'
    note.classList.remove('cheering')
    title.textContent = 'Free practice'
    words.textContent = demo.target.matches('.helper') ? `${demo.step} You keep all your helpers.` : demo.step
    info.hidden = false
    replay.hidden = true
    button.disabled = false
    for (const item of demo.marks) {
      const ring = h('span', { class: 'practice-ring' })
      cover(ring, item)
      layer.append(ring)
    }
    if (demo.exampleKey) {
      const box = at(demo.target)
      const board = at(document.querySelector<HTMLElement>('.board')!)
      const left = box.x < centreOf(board).x ? box.right + 18 : box.left - 76
      button.style.cssText = `left:${left}px;top:${box.y}px`
    } else if (button.classList.contains('practice-helper')) {
      const box = at(demo.target)
      const badge = at(demo.target.querySelector<HTMLElement>('.helper-count')!)
      const top = Math.min(box.top, badge.top) - 4
      button.style.cssText = `left:${box.left - 4}px;top:${top}px;width:${Math.max(box.right, badge.right) - box.left + 8}px;height:${box.bottom - top + 5}px`
    } else {
      cover(button, demo.target)
      const box = at(demo.target)
      if (box.height < 44) button.style.top = `${centreOf(box).y - 22}px`
    }
    layer.append(button)
    focusOn(button)
  }
  const stop = followBoard(layer, reset)
}

/** A rotation can lay out the board more than once at the same viewport size. */
export function followBoard(layer: HTMLElement, update: () => void): () => void {
  const resize = new ResizeObserver(() => {
    requestAnimationFrame(() => { if (layer.isConnected) update() })
  })
  const game = document.querySelector('#game')!
  game.classList.add('guide-overlay')
  resize.observe(game)
  resize.observe(document.querySelector('.board')!)
  const dialog = layer.closest('dialog')!
  const stop = (): void => {
    resize.disconnect()
    game.classList.remove('guide-overlay')
    dialog.removeEventListener('close', stop)
  }
  dialog.addEventListener('close', stop)
  return stop
}
