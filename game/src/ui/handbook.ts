import { findUrl, hasFrame, UI_URL } from '../art/assets.ts'
import { focusOn, h, picture } from './dom.ts'
import { icon } from './icons.ts'
import { CHAPTERS, LESSONS, RESULTS, type Topic } from './lessons.ts'
import { sprite, wideButton } from './parts.ts'
import { pip } from './pip.ts'
import { openSheet } from './sheet.ts'
import { portrait, wishTip } from './wish.ts'
import type { Progress } from '../save/progress.ts'
import { followBoard, preparePractice } from './practice.ts'

const samplePictures = { gift: UI_URL.closedCrate, open: UI_URL.openCrate, coin: UI_URL.coin }

/** Diagrams use the game's art, but never a live tile, helper or save. */
export function sample(name: string): HTMLElement {
  const [id, wrap] = name.split(':') as [string, string?]
  const tile = h('span', { class: 'sample', 'aria-hidden': 'true' })
  if (wrap) tile.classList.add('sample-' + wrap)
  if (id === '_') tile.classList.add('vacant')
  else if (id === 'magnet' || id === 'home' || id === 'trophy') tile.append(h('i', { class: 'sample-' + id }))
  else if (id === 'sound' || id === 'muted') tile.append(icon(id))
  else if (id.startsWith('person-')) tile.append(portrait(id.slice(7)))
  else if (id === 'person') tile.append(portrait('rosa'))
  else if (id === 'gift' || id === 'open' || id === 'coin') tile.append(picture(samplePictures[id]))
  else if (hasFrame(id)) tile.append(sprite(id, 46))
  else if (id.startsWith('x') || id.startsWith('+')) tile.textContent = id
  else tile.append(picture(findUrl(id, wrap === 'new' ? '-after' : '')))
  if (wrap) addWrap(tile, wrap)
  return tile
}

function addWrap(tile: HTMLElement, wrap: string): void {
  if (wrap === 'key' || wrap === 'ice' || wrap === 'lock') tile.append(picture(UI_URL[wrap], 'sample-wrap'))
  if (wrap === 'covered') tile.append(picture(findUrl('hat'), 'cover-hat'))
  if (wrap === 'parcel') tile.append(h('b', { text: '?' }))
}

const example = (topic: Topic, progress?: Progress): HTMLElement => {
  const wish = topic === 'wish' ? progress?.wish : null
  const lesson = wish ? { before: new Array(3).fill(wish.find + ':wish').join(' '), demo: LESSONS.wish.demo, after: `person-${wish.who} coin` } : LESSONS[topic]
  const strip = (items: string): HTMLElement => h('div', { class: 'sample-row' }, ...items.split(' ').map(sample))
  const before = strip(topic === 'magnet' ? 'jar jar jar' : lesson.before)
  if (topic === 'basics' || topic === 'shelf' || topic === 'daily') {
    const incoming = sample({ basics: 'bell', daily: 'jar', shelf: 'hat' }[topic])
    incoming.classList.add('incoming')
    before.querySelector('.vacant')!.append(incoming)
  }
  return h('div', { class: 'example example-' + topic },
    h('div', { class: 'demo-step' }, before, h('span', { text: lesson.demo })),
    h('div', { class: 'demo-step result' }, strip(lesson.after), h('strong', { text: RESULTS[topic] })))
}

function tileTopic(tile: HTMLElement): Topic {
  const wrap = tile.dataset['wrap']
  if (tile.ariaLabel?.endsWith('under water')) return 'tide'
  if (wrap === 'key' || wrap === 'lock') return 'lock'
  if (wrap === 'ice' || wrap === 'rope') return wrap
  if (tile.matches('.secret')) return 'parcel'
  if (tile.matches('.gilded')) return 'gold'
  if (tile.matches('.wished')) return 'wish'
  if (tile.matches('.gift')) return 'gifts'
  return tile.matches('.covered') ? 'covered' : 'basics'
}

/** A transparent sheet over the actual controls. Picking one cannot spend a helper or take a tile. */
function targets(): [HTMLElement, Topic][] {
  const game = document.querySelector<HTMLElement>('#game')!
  const items: [HTMLElement, Topic][] = []
  const add = (selector: string, topic: Topic): void => {
    for (const e of game.querySelectorAll<HTMLElement>(selector)) {
      if (e.checkVisibility({ visibilityProperty: true }) && e.getBoundingClientRect().width) items.push([e, topic])
    }
  }
  if (game.classList.contains('home')) {
    add('.chart-button', 'adventures')
    add('.logbook-button', 'records')
    add('.home-actions .corner:first-child', 'finds')
    add('.home-actions .corner:last-child', 'decorating')
    add('.home-actions .play', 'saving')
    add('.season', 'island')
  } else if (game.querySelector('.end-card')) {
    add('.to-home', 'saving')
    add('.crate', 'gifts')
    add('.place-choice', 'island')
    const ending = game.classList.contains('won') ? 'island' : 'rescue'
    add('.end-card', game.querySelector('.daily-score') ? 'daily' : ending)
  } else {
    add('.level-title', game.querySelector('.daily-score') ? 'daily' : 'island')
    add('.to-home', 'saving')
    add('.undo', 'undo')
    add('.magnet', 'magnet')
    add('.shuffle', 'shuffle')
    add('.tray-shelf', 'shelf')
    add('.gull', 'gull')
    add('.combo', 'combo')
    add('.tide-count', 'tide')
    for (const tile of game.querySelectorAll<HTMLElement>('.table:not(.gone) .tile:not(.shelved)')) {
      items.push([tile, tileTopic(tile)])
    }
  }
  add('.to-settings, .mute', 'settings')
  add('.wish-chip', 'wish')
  add('.purse', game.querySelector('.daily-score') ? 'daily' : 'combo')
  return items
}

type Options = { progress?: Progress; tour?: boolean; practise?: boolean }

export function openGuide(start?: Topic, { progress, tour: startTour = false, practise = false }: Options = {}): void {
  const tips = CHAPTERS.flatMap((c) => c.topics)
  const page = h('div', { class: 'guide-page' })
  const sheet = openSheet({ title: 'Island Guide', look: 'note', content: [page] })
  const dialog = page.closest('dialog')!
  const heading = dialog.querySelector('h2')!
  const top = (): void => {
    page.parentElement!.scrollTop = 0
    heading.tabIndex = -1
    focusOn(heading)
  }
  const link = (text: string, run: () => void): HTMLElement => h('button', { type: 'button', class: 'guide-link', text, onclick: run })
  let current: Topic | undefined
  let startX = 0, startY = 0
  page.addEventListener('pointerdown', e => { startX = e.x; startY = e.y })
  page.addEventListener('pointerup', e => {
    if (!current || page.querySelector('.rehearsal, .pip-pick') || (e.target as Element).closest('button, select')) return
    const dx = e.x - startX
    if (Math.abs(dx) < Math.max(50, Math.abs(e.y - startY) * 1.6)) return
    const next = tips[tips.indexOf(current) + (dx < 0 ? 1 : -1)]
    if (next) read(next)
  })
  function contents(): void {
    current = undefined
    heading.textContent = 'Island Guide'
    page.replaceChildren(
      h('div', { class: 'pip-intro' }, pip(), h('div', {}, h('h3', { text: 'Ask Skipper' }),
        h('p', { text: 'Choose a chapter or point to something on your screen.' }))),
      link('What is this?', pick),
      h('div', { class: 'guide-index' }, ...CHAPTERS.map((c) => h('button', {
        type: 'button', onclick: () => read(c.topics[0]!),
      }, sample(c.art), h('b', { text: c.name })))),
      h('p', { class: 'quiet', text: 'Swipe between tips. Replay them in Settings.' }))
    top()
  }
  function pick(): void {
    const field = h('div', { class: 'pip-pick' })
    page.replaceChildren(field)
    heading.textContent = 'Pick an item'
    const bar = dialog.querySelector<HTMLElement>('.sheet-head')!
    const place = (): void => {
      const pos = document.querySelector<HTMLElement>('#game.home .home-pip, #game:not(.home) .pip-line')!.getBoundingClientRect()
      bar.style.left = `${Math.max(4, Math.min(pos.left, innerWidth - bar.offsetWidth - 4))}px`
      bar.style.top = `${Math.max(4, Math.min(pos.top, innerHeight - bar.offsetHeight - 4))}px`
      field.replaceChildren()
      for (const [e, topic] of targets()) {
        const { left, top, width, height } = e.getBoundingClientRect()
        let z = e.matches('.end-card') ? 0 : 1
        if (e.matches('.tile')) z = Number(e.style.zIndex) + 1
        field.append(h('button', { type: 'button', 'aria-label': LESSONS[topic].title,
          class: topic === 'covered' || topic === 'basics' ? 'pip-target plain-tile' : 'pip-target', style: `left:${left + width / 2}px;top:${top + height / 2}px;width:${width}px;height:${height}px;z-index:${z}`,
          onclick: () => read(topic) }))
      }
    }
    const stop = followBoard(field, place)
    field.addEventListener('click', (e) => { if (e.target !== field) stop() })
    top()
  }
  function read(topic: Topic, run = false): void {
    current = topic
    const lesson = LESSONS[topic]
    const preview = preparePractice(topic, progress?.game, page, sheet.close, () => read(topic))
    if (run && preview) return preview()
    const art = h('div', {}, example(topic, progress))
    heading.textContent = 'Island Guide'
    const position = tips.indexOf(topic) + 1
    const nav = h('div', { class: 'guide-nav' }, link('All pages', contents),
      h('b', { text: position + ' / ' + tips.length }),
      h('progress', { 'aria-label': 'Guide progress', max: tips.length, value: position }))
    const step = (direction: 'previous' | 'next', target?: Topic): HTMLElement =>
      h('button', { type: 'button', class: 'round', 'aria-label': direction === 'previous' ? 'Previous tip' : 'Next tip',
        disabled: !target, onclick: () => { if (target) read(target) } }, icon(direction))
    const description = topic === 'wish' && progress?.wish ? wishTip(progress.wish) : lesson.tip
    const skipper = h('i', { class: 'pip lesson-skipper', 'aria-hidden': 'true' })
    skipper.style.backgroundPosition = ((position - 1) % 5 * 25) + '% ' + (Math.floor((position - 1) / 5) * 20) + '%'
    const replay = (): void => {
      if (!preview) see.firstElementChild!.textContent = 'Try it'
      art.replaceChildren(example(topic, progress))
      art.scrollIntoView({ block: 'nearest' })
    }
    const tryExample = (): void => {
      const board = art.querySelector<HTMLElement>('.example')!
      board.classList.add('trying')
      const caption = board.querySelector('.demo-step > span')!
      caption.textContent = lesson.action
      see.firstElementChild!.textContent = 'Restart'
      const target = board.querySelector<HTMLElement>('.sample-row > :is(.sample-key, .sample:has(.incoming), .sample:last-child)')!
      target.removeAttribute('aria-hidden')
      const tap = h('button', { type: 'button', class: 'try-sample', 'aria-label': lesson.action,
        onclick: () => {
          target.setAttribute('aria-hidden', 'true')
          tap.remove()
          caption.textContent = lesson.demo
          board.classList.remove('trying')
          board.classList.add('solved')
          see.firstElementChild!.textContent = 'Try again'
          board.querySelector('.result')!.setAttribute('role', 'status')
          focusOn(see)
        } })
      target.append(tap)
      focusOn(tap)
    }
    const see = wideButton(preview ? 'Try for free' : 'Try it', 'primary', preview ?? (() => { replay(); tryExample() }))
    const actions = h('div', { class: 'guide-buttons' }, step('previous', tips[position - 2]), see, step('next', tips[position]))
    const links = h('div', { class: 'lesson-links' }, link('Close guide', sheet.close))
    const more = h('details', { class: 'lesson-info' }, h('summary', { text: 'Learn more' }), h('p', { text: lesson.text }))
    links.append(more, link('Show demo', replay))
    page.replaceChildren(nav, h('div', { class: 'pip-intro' }, skipper, h('div', {},
      h('h3', { text: lesson.title }), h('p', { text: description }))), art, actions, links)
    top()
  }
  if (start || startTour) read(start ?? tips[0]!, practise)
  else contents()
}
