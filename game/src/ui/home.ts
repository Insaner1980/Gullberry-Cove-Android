import { platform } from '#platform'
import type { Scene } from '../island/scene.ts'
import type { Cue } from '../audio/audio.ts'
import { icon } from './icons.ts'
import { spotOf } from '../save/places.ts'
import { premiumOffer } from './settings.ts'
import { GOLDEN_SAIL, findUrl } from '../art/assets.ts'
import { OBJECTS } from '../content/objects.ts'
import { focusOn, h, picture, plural } from './dom.ts'
import { COVE, PINEWOOD, route as activeRoute, type Island } from '../content/archipelago.ts'
import { ask, openSheet, type Sheet } from './sheet.ts'
import { coin, presentSteps, showCard, sprite, wideButton } from './parts.ts'
import { crate } from './rewards.ts'
import { createWishChip, portrait, quote, wishTip } from './wish.ts'
import { CHAPTER, FINDS, findsAt, levelOfFind } from '../puzzle/levels.ts'
import { SET } from '../puzzle/rules.ts'
import { PEOPLE } from '../content/people.ts'
import { dayPresent, unpack } from '../save/presents.ts'
import { AS_NEW, MEND_COINS, today, WEEK, type Progress } from '../save/progress.ts'
import { isGranted, toldBy } from '../save/wishes.ts'
import { animalCount, animalTotal, awards } from '../save/records.ts'
import { createCoach } from './coach.ts'
import { openLogbook } from './logbook.ts'
import { chart, crossing, paintCottage, visitIsland } from './voyages.ts'
import { animalsAt, HAMMOCK, inPort, ISLES, LOOK_TEXT, SHOP, TREATS, type Treat } from '../content/seasons.ts'

const PRESENTS_FROM = 4

type Home = { crossing: typeof crossing; tips: () => void; point: () => void; tapped: (id: string) => void; element: HTMLElement; draw: () => void; offerPresent: () => void; openShop: () => void; chart: () => void }
type Options = { travel: (island: Island, shop?: boolean) => void; finishShopping: () => void; scene: Scene; progress: Progress; save: () => void; ending: HTMLElement; purse: HTMLElement; calm: () => boolean; play: () => void; challenge: () => void; place: (treat: Treat) => void; changed: () => void; cue: (name: Cue) => void }

type Card = { image: HTMLElement; name: string; note?: HTMLElement; asNew?: boolean; disabled?: boolean; run: () => void }
const card = ({ image, name, note, asNew = false, disabled = false, run }: Card): HTMLElement =>
  h('button', { type: 'button', class: `album-find ${asNew ? 'as-new' : ''}`, disabled, onclick: run }, image, h('b', { text: name }), note)
/** The place of one that is not there yet, and when it comes. */
const unknown = (when: string): HTMLElement => h('div', { class: 'album-find unknown' }, h('b', { text: '?' }), h('small', { text: when }))

/** The island itself: go on with the game, look at the finds and buy things for the island. */
export function createHome({ travel, finishShopping, scene, progress, save, ending, purse, calm, play, challenge, place, changed, cue }: Options): Home {
  const coach = createCoach(progress, save, calm)
  const season = h('div', { class: 'sign teal season' })
  const actions = h('div', { class: 'home-actions' })
  const chip = createWishChip(progress, calm, () => cue('page'))
  const voyage = { scene, travel, progress, save, cue, changed: () => { changed(); draw() } }
  const route = h('button', { type: 'button', class: 'chart-button', 'aria-label': 'Map. Sea chart and island trips', onclick: () => chart(voyage) }, h('i', { class: 'painted map-art' }), h('span', { text: 'Map' }))
  const prizeCount = h('span', { class: 'prize-count', 'aria-hidden': 'true' })
  const book = h('button', { type: 'button', class: 'logbook-button', title: 'Daily challenge, records and awards',
    onclick: () => openLogbook({ ...voyage, challenge }) }, h('i', { class: 'painted chest-art' }), h('span', { text: 'Logbook' }), prizeCount)
  const expand = h('button', { type: 'button', class: 'island-expand round', 'aria-label': 'View island', onclick: () => {
    const full = element.classList.toggle('scenic')
    expand.setAttribute('aria-label', full ? 'Show controls' : 'View island')
    if (!full) scene.lookAtAll(400, progress.place)
  } }, icon('view'))
  const element = h('section', { class: 'home-screen', 'aria-label': 'Your island' }, h('div', { class: 'home-signs' }, season, chip.element), coach.element, actions, expand)
  // Keep the beach find and its hint ring clear of the actual button row.
  const shore = new ResizeObserver(() => {
    if (window.Cove) {
      // Android WebView applies text zoom even to viewport-based font sizes.
      const html = document.documentElement
      const style = getComputedStyle(html), size = parseFloat(style.fontSize)
      html.classList.toggle('zoomed', size >= 26)
      // Only the zoom of the system is taken back, not the larger text that the player chose in the game.
      html.style.setProperty('--text-fit', String(Math.min(1, 16 * Number(style.getPropertyValue('--text-scale')) / size)))
    }
    if (actions.offsetHeight) scene.setShoreLimit(actions.getBoundingClientRect().top)
  })
  shore.observe(actions)
  shore.observe(element)
  // The shared coin counter also resizes when Android changes text zoom during play.
  if (window.Cove) shore.observe(purse)

  element.addEventListener('click', (event) => {
    if (event.target instanceof Element && event.target.closest('.chart-button, .logbook-button, .wish-chip, .corner.pip-light')) coach.show()
  })

  // Follow the same on-screen positions as island taps, including after a pan.
  const ring = h('span', { class: 'island-ring', 'aria-hidden': 'true' })
  let marked = ''
  function mark(id: string): void {
    marked = id
    ring.classList.toggle('shore', id === 'pearl' || id === 'message')
    coach.element.querySelector('.pip-note')!.append(ring)
  }
  function tapped(id: string): void {
    if (ring.isConnected && id === marked) coach.show()
  }
  function point(): void {
    if (!ring.isConnected || element.inert) return
    const spot = scene.tipSpot(marked)
    if (!spot) { ring.hidden = true; ring.style.transform = ''; return }
    let edge = 0
    let x = Math.round(spot.x)
    if (spot.x < 0) { edge = 1; x = 22 }
    if (spot.x > innerWidth) { edge = -1; x = innerWidth - 22 }
    const y = edge ? Math.round(innerHeight / 2) : Math.round(spot.y)
    const size = Math.max(48, Math.ceil(spot.box) + 6) + 'px'
    const transform = `translate(${x}px, ${y}px) translate(-50%, -50%) rotate(${edge * 90}deg)`
    if (ring.style.transform === transform && ring.style.width === size) return
    // A control can cover the shore on a short phone. Never point at that control.
    const hit = document.elementFromPoint(x, y)
    ring.hidden = !!hit?.closest('.home-actions button, .level-tools button, .home-signs button, .chart-button, .logbook-button')
    ring.classList.toggle('at-edge', !!edge)
    ring.classList.toggle('lower', y > innerHeight * 0.62)
    ring.style.width = size
    ring.style.transform = transform
  }

  function tips(): void {
    coach.show()
    if (!progress.settings.tips) return
    const { level, seen } = progress
    // Keep the first hint about tapping houses on its own.
    if (level >= 3 && !seen.includes('island')) return
    if (suggestReward(level)) return
    if (level > 1 && coach.suggest('records', 'Tap Logbook for challenges and prizes.', book, 'logbook')) return
    if (progress.wish && coach.suggest('wish', wishTip(progress.wish), chip.element, 'wish-island')) return
    if (level > 1 && coach.suggest('saving', 'Saved! Continue anytime.')) return
    suggestIsland(level)
  }

  function suggestReward(level: number): boolean {
    const wish = progress.wish
    if (wish && wish.made > 0 && coach.suggest('wish', wishTip(wish), isGranted(wish) ? actions.querySelector('.play') : chip.element, 'wish-progress')) return true
    if (awards(progress).some((a) => a.ready) && coach.suggest('records', 'Tap Logbook to collect your prize.', book, 'collect')) return true
    const island = ISLES.find((i) => level > i.wins && !progress.voyages.includes(i.id))
    if (!island) return false
    return coach.invite('trip-' + island.id, `Bring the ${island.family.toLowerCase()} home!`, `Visit ${island.name}`, () => {
      focusOn(route)
      cue('splash')
      visitIsland(island, voyage)
    })
  }

  function suggestIsland(level: number): void {
    if (scene.island === PINEWOOD && inPort(level) && coach.suggest('secrets', 'The trading boat is in Gullberry Cove!', route, 'boat', 'merchant')) return
    if (scene.island === COVE && inPort(level) && coach.suggest('secrets', 'The trading boat is in port!', null, 'boat', 'merchant')) return
    const treasure = level % 3 ? 'pearl' : 'message'
    if (scene.island === activeRoute(progress).island && level > 1 && progress.beachLevel !== level && coach.suggest('secrets', 'Tap the ' + (treasure === 'pearl' ? 'shell' : 'bottle') + ' on the beach for 5 coins.', null, 'shore', treasure)) return mark(treasure)
    if (scene.island === PINEWOOD) return
    if (progress.told['rosa'] && coach.suggest('secrets', 'Tap Rosa’s radio to change the music.', null, 'radio', 'radio')) return mark(findUrl('radio', '-after'))
    suggestDecoration(level)
  }

  function suggestDecoration(level: number): void {
    if ((level > CHAPTER || progress.done.includes(5)) && coach.suggest('decorating', 'Try Cottage colours in Shop.', actions.lastElementChild, 'cottage', 'rose')) return
    if (level > CHAPTER && coach.suggest('secrets', 'Tap the lighthouse to hear its horn.', null, 'beam')) return mark('lighthouse')
    if (progress.treats[0] && coach.suggest('decorating', 'Tap a decoration to move it.', null, 'move')) mark(progress.treats[0])
  }

  function draw(): void {
    chip.draw()
    const prizes = awards(progress).filter((a) => a.ready).length
    book.classList.toggle('ready', prizes > 0)
    prizeCount.hidden = !prizes
    prizeCount.replaceChildren(icon('trophy'), String(prizes))
    book.setAttribute('aria-label', 'Logbook. Daily challenge, records and awards' + (prizes ? `. ${plural(prizes, 'award')} ready` : ''))
    const active = activeRoute(progress)
    const visiting = scene.island !== active.island
    const done = progress.done.length
    season.dataset['season'] = active.fresh
    const goal = 'Restore ' + LOOK_TEXT[active.fresh].name.toLowerCase()
    season.replaceChildren(h('small', { text: 'Pinewood', hidden: scene.island !== PINEWOOD }), h('b', { text: goal }),
      h('div', { class: 'season-count' }, h('span', { text: `${done}/${CHAPTER}`, 'aria-hidden': 'true' }), h('div', { class: 'dots', role: 'img', 'aria-label': `${done} of ${CHAPTER} places` }, ...Array.from({ length: CHAPTER }, (_, i) => h('i', { class: i < done ? 'done' : '' })))))
    if (visiting) season.replaceChildren(h('b', { text: 'Gullberry Cove' }), h('small', { text: 'Visiting' }))
    const left = progress.game ? (progress.game.pile.lying.length + progress.game.pile.shelf.length) / SET : 0
    const begun = progress.game !== null && (progress.game.landed > 0 || progress.game.pile.shelf.length > 0)
    actions.replaceChildren(
      h('button', { type: 'button', class: 'corner', onclick: openFinds }, h('i', { class: 'painted glass-art' }), h('span', { text: 'Finds' })), route,
      h('button', { type: 'button', class: 'plank primary play', onclick: play }, h('span', {}, h('b', { text: begun ? `Continue level ${progress.level}` : `Play level ${progress.level}` }), h('small', { text: visiting ? 'on Pinewood' : begun ? `${plural(left, 'set')} left` : active.island.places[progress.place]!.name }))),
      book, h('button', { type: 'button', class: 'corner', onclick: openShop }, h('i', { class: 'painted shop-art' }), h('span', { text: 'Shop' })))
  }

  function openFinds(): void {
    cue('page')
    const known = findsAt(progress.level)
    const animals = animalsAt(progress.level)
    const album = h('div', { class: 'album specimens' })
    const summary = h('div', { class: 'collection-progress' })
    const pages = h('div', { class: 'album-pages' })
    const tabs = h('div', { class: 'book-pages', role: 'group', 'aria-label': 'Collections' })
    const groups = ['Items', 'Islanders', 'Animals']
    const buttons = groups.map((text, i) => h('button', { type: 'button', text, onclick: () => show(i, 0) }))
    tabs.append(...buttons)
    openSheet({ title: 'Finds', look: 'wide', content: [tabs, summary, h('div', { class: 'album-window' }, album), pages] })
    function show(section: number, page: number): void {
      const first = page * 12
      const visitors = ISLES.filter(i => progress.voyages.includes(i.id))
      const total = [FINDS.length, PEOPLE.length, animalTotal][section]!
      const count = [known, PEOPLE.filter(who => toldBy(who, progress.told).length).length, animalCount(progress)][section]!
      buttons.forEach((b, i) => b.setAttribute('aria-pressed', String(i === section)))
      const restored = FINDS.filter(id => (progress.finds[id] ?? 0) >= AS_NEW).length
      const label = section === 0 ? `${known} of ${total} unlocked, ${restored} restored` : `${count} of ${total} ${section === 2 ? 'found' : 'met'}`
      summary.replaceChildren(h('progress', { max: total || 1, value: count, 'aria-label': groups[section] }), h('b', { text: label }))
      album.replaceChildren()
      if (section === 1 && count === 0) album.append(h('p', { class: 'album-hint', text: 'Complete wishes to bring islanders home.' }))
      if (section === 0) {
        for (const [i, id] of FINDS.slice(first, first + 12).entries()) {
          if (first + i >= known) { album.append(unknown('Level ' + levelOfFind(first + i))); continue }
          const find = OBJECTS[id]!, sets = progress.finds[id] ?? 0, asNew = sets >= AS_NEW
          const image = (): HTMLElement => picture(findUrl(id, asNew ? '-after' : ''))
          const item = card({ image: image(), name: find.name, note: h('small', { text: asNew ? 'Restored' : sets + '/' + AS_NEW }), asNew,
            run: () => openNote(find.name, image(), h('p', { text: find.story }), h('p', { text: find.fact }), h('b', { text: asNew ? `Restored! You earned ${MEND_COINS} coins.` : `Match ${AS_NEW} sets to restore it and earn ${MEND_COINS} coins.` })) })
          item.querySelector('b')!.className = 'unseen'
          album.append(item)
        }
      } else if (section === 1) {
        for (const who of PEOPLE.slice(first, first + 12)) {
          const told = toldBy(who, progress.told)
          album.append(!told.length ? unknown(count ? 'Not here yet' : '') : card({ image: portrait(who.id), name: who.name,
            note: h('small', { text: told.length + '/' + who.stories.length + ' stories' }), asNew: told.length === who.stories.length,
            run: () => openNote(who.name, portrait(who.id), h('p', { class: 'quiet', text: who.trade }), ...told.map(s => quote(s.thanks))) }))
        }
      } else {
        const all = [...animals.map(a => ({ id: a.id, name: a.name, story: a.returns, fact: a.fact })),
          ...visitors.map(i => ({ id: i.animal, name: i.family, story: i.name, fact: i.note }))]
        for (const a of all.slice(first, first + 12)) album.append(card({ image: sprite(a.id, 72), name: a.name, run: () => openCloseUp(a, sprite(a.id, 150)) }))
        if (page > 0 && first + 12 >= count && count < total) {
          album.append(h('p', { class: 'album-hint', text: plural(total - count, 'more animal') + ' to discover' }))
        }
        if (!all.length) album.append(h('div', { class: 'album-hint first-animal' },
          sprite('gull', 96), h('p', { text: 'Win five levels to welcome your first animal.' })))
      }
      const last = Math.max(1, Math.ceil((section === 2 ? count : total) / 12))
      pages.hidden = last === 1
      const turn = (step: number): void => {
        cue('page')
        show(section, page + step)
        focusOn(pages.querySelector<HTMLElement>('button:not(:disabled)'))
      }
      pages.replaceChildren(h('button', { type: 'button', class: 'round', 'aria-label': 'Previous page', disabled: !page, onclick: () => turn(-1) }, icon('previous')),
        h('b', { role: 'status' }, h('span', { text: 'Page ' }), `${page + 1} of ${last}`),
        h('button', { type: 'button', class: 'round', 'aria-label': 'Next page', disabled: page + 1 >= last, onclick: () => turn(1) }, icon('next')))
      album.scrollTop = 0
      album.closest('.sheet-body')!.scrollTop = 0
    }
    show(0, 0)
  }
  /** The story of one find or animal, and something good to know. */
  function openCloseUp({ name, story, fact }: { name: string; story: string; fact: string }, image: HTMLElement): void {
    openNote(name, image, h('p', { text: story }), h('p', {}, h('b', { text: 'Good to know: ' }), fact))
  }
  function openNote(title: string, ...content: HTMLElement[]): void {
    cue('page')
    openSheet({ title, look: 'note', content: [h('div', { class: 'close-up' }, ...content)] })
  }
  function openShop(): void {
    cue('page')
    if (scene.island === PINEWOOD) {
      ask('Cove shop', 'The shop decorates Gullberry Cove. Your game will wait here on Pinewood.', [
        { label: 'Visit Cove shop', look: 'primary', run: () => travel(COVE, true) },
      ])
      return
    }
    let placing = false
    const merchant = inPort(progress.level) && !progress.treats.includes(HAMMOCK.id)
    const stock = [...SHOP, ...TREATS.slice(SHOP.length).filter((t) => progress.treats.includes(t.id))]
    if (merchant) stock.unshift(HAMMOCK)
    let selected = stock.find(t => !progress.treats.includes(t.id)) ?? stock[0]!
    const preview = wideButton('Preview', 'primary', () => inspect(selected))
    const previewName = h('small', { text: selected.name })
    preview.firstElementChild!.append(previewName)
    function inspect(t: Treat): void {
      if ('reward' in t) return
      const photo = h('canvas')
      const [x, y] = spotOf(t, progress.spots)
      const image = h('div', { class: 'shop-preview' }, photo)
      const buy = wideButton('Buy for ' + t.price + ' coins', 'primary', () => {
        if (progress.coins < t.price || progress.treats.includes(t.id)) return
        placing = true
        detail.close()
        sheet.close()
        progress.coins -= t.price
        progress.treats.push(t.id)
        save()
        cue('coin')
        changed()
        draw()
        place(t)
      })
      const note = h('p')
      const unsubscribe = platform.observe(() => {
        buy.disabled = t.price > progress.coins
        note.textContent = buy.disabled ? 'Not enough coins' : 'You can move it after purchase.'
      })
      const detail = openSheet({ title: t.name, look: 'wide', content: [image, note], onClose: unsubscribe,
        actions: [wideButton('Back', 'plain', () => detail.close()), buy] })
      void scene.postcard(photo, undefined, { sprite: t.id, at: [x, y], size: t.size, moves: 'sway' }).then(() => {
        for (const [edge, point] of [['left', x / photo.width], ['top', y / photo.height]] as const) {
          const offset = Math.max(-300, Math.min(0, 50 - point * 400))
          photo.style[edge] = offset + '%'
          image.style.setProperty('--' + edge, offset + point * 400 + '%')
        }
        photo.dataset['preview'] = t.id
      }).catch(() => { photo.hidden = true })
    }
    // The full sprite must scale with the available shelf space, including after rotation.
    const product = (id: string, size: number): HTMLElement =>
      h('span', { class: 'product', style: '--box:' + size + 'px' }, sprite(id, size))
    const thumbnail = product(selected.id, 44)
    thumbnail.setAttribute('aria-hidden', 'true')
    preview.prepend(thumbnail)
    const selectedArt = h('div', { class: 'selected-art', 'aria-hidden': 'true' }, product(selected.id, 160))
    const shortfalls: { label: HTMLElement; price: number }[] = []
    const things = stock.map((t) => {
      const owned = 'reward' in t || progress.treats.includes(t.id)
      const note = owned ? h('small', { text: '✓ Move it' }) : h('small', { class: 'goods' }, coin(), String(t.price))
      if (!owned) {
        const label = h('span', { class: 'shortfall' })
        shortfalls.push({ label, price: t.price })
        note.append(label)
      }
      const item = card({ image: product(t.id, 96), name: t.name, note, asNew: owned, run: () => {
        if (owned) { placing = true; sheet.close(); place(t); return }
        selected = t
        previewName.textContent = t.name
        thumbnail.replaceChildren(sprite(t.id, 44))
        selectedArt.replaceChildren(product(t.id, 160))
        for (const b of things) if (b.hasAttribute('aria-pressed')) b.setAttribute('aria-pressed', String(b === item))
        inspect(t)
      } })
      if (merchant && t === HAMMOCK) item.append(h('span', { class: 'boat-special' }, h('span', { text: 'Merchant’s ' }), 'special'))
      if (!owned) item.setAttribute('aria-pressed', String(t === selected))
      return item
    })
    preview.hidden = progress.treats.includes(selected.id)
    const balance = h('span')
    const stopBalance = platform.observe(() => {
      balance.textContent = String(progress.coins)
      for (const { label, price } of shortfalls) {
        label.hidden = price <= progress.coins
        label.textContent = label.hidden ? '' : `${plural(price - progress.coins, 'coin')} short`
      }
    })
    if (window.Cove) {
      const offer = card({
        image: h('span', { class: 'product' }, picture(GOLDEN_SAIL, 'golden-sail')),
        name: 'Golden Sail', note: h('small', { text: 'Included with Premium' }),
        run: () => {
          const { premium, privacy, unsubscribe } = premiumOffer()
          openSheet({ title: 'Premium', look: 'note', content: [premium, privacy], onClose: unsubscribe })
        },
      })
      things.splice(1, 0, offer)
    }
    const sheet: Sheet = openSheet({ title: 'For your island', look: 'wide', content: [
      h('p', { class: 'goods wallet' }, coin(), balance),
      ...(progress.level > CHAPTER || progress.done.includes(5) ? [wideButton('Cottage colours', 'plain', () => paintCottage(voyage))] : []),
      selectedArt, h('div', { class: 'album stock' }, ...things),
    ], actions: preview.hidden ? [] : [preview], onClose: () => { stopBalance(); if (!placing) finishShopping() } })
  }
  function offerPresent(): void {
    const day = today()
    if (progress.level < PRESENTS_FROM || progress.day >= day) return
    const goodies = dayPresent(progress.days)
    const row = presentSteps((progress.days % WEEK) + 1, WEEK)
    const thanks = wideButton('To my island', 'primary', () => { ending.replaceChildren(); tips() })
    const box = crate(goodies, purse, { calm, cue }, () => {
      progress.day = today()
      progress.days++
      unpack(progress, goodies)
      save()
      box.after(thanks)
      focusOn(thanks)
      draw()
    }, changed)
    showCard(ending, 'A present for today', calm(), h('h2', { text: 'A present for today' }), row, box)
  }
  return { crossing, element, tips, point, tapped, draw, offerPresent, openShop, chart: () => chart(voyage, true) }
}
