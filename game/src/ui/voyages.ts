import { artUrl, findUrl, loadImage } from '../art/assets.ts'
import { COVE, PINEWOOD, viewOf, type Island } from '../content/archipelago.ts'
import { OTTO_NOTE } from '../content/pinewood.ts'
import { ISLES, looksOf, TREATS, chapterOf } from '../content/seasons.ts'
import type { Scene } from '../island/scene.ts'
import { explore } from './gestures.ts'
import { openPhoto } from './photo.ts'
import type { Progress } from '../save/progress.ts'
import type { Cue } from '../audio/audio.ts'
import { fragment, h, picture, plural } from './dom.ts'
import { sprite, wideButton } from './parts.ts'
import { openSheet } from './sheet.ts'

type Isle = (typeof ISLES)[number]
type Voyage = { progress: Progress; save: () => void; changed: () => void; cue: (name: Cue) => void }
const beach = [['message', 'Bottle'], ['chart', 'Map'], ['pearl', 'Pearl']] as const

/** A short, untimed hunt on each island. The entire reward is recorded with its postcard. */
export function visitIsland(isle: Isle, { progress, save, changed, cue }: Voyage): void {
  const claimed = progress.voyages.includes(isle.id)
  const gift = TREATS.find((t) => t.id === isle.gift)!
  const view = h('div', { class: 'islet' }, picture(artUrl(isle.id + '.webp'), 'waters'))
  const status = h('p', { class: 'islet-line', role: 'status' })
  const note = h('p')
  const sheet = openSheet({ title: isle.name, look: 'wide', content: [status, view, note] })
  function showPrize(): void {
    view.querySelectorAll('button').forEach((b) => b.remove())
    status.replaceChildren(sprite(isle.animal, 58), h('span', {}, h('b', { text: isle.family + ' at home' }), h('br'), gift.name), sprite(gift.id, 56))
    note.textContent = isle.note + (progress.level >= progress.pinewoodStart ? ' Your gift is in Gullberry Cove.' : '')
    const back = wideButton('Done', 'primary', sheet.close)
    note.after(back)
    back.focus({ preventScroll: true })
  }
  if (claimed) { showPrize(); return }
  const clues = [[14, 70], [76, 80], [49, 37], [25, 38], [86, 59], [44, 85]]
  const offset = ISLES.indexOf(isle)
  const targets: HTMLButtonElement[] = []
  let found = 0
  const prompt = (): void => {
    const [id, name] = beach[found]!
    targets[found]!.setAttribute('aria-current', 'step')
    status.replaceChildren(sprite(id, 44), h('b', { text: 'Tap the ' + name.toLowerCase() + ' in the picture' }), h('span', { text: `${found} of 3 found` }))
    note.textContent = `Find all three to bring the ${isle.family.toLowerCase()} home.`
  }
  for (const [i, spot] of clues.entries()) {
    const [x, y] = spot
    const index = (i + offset * 2) % clues.length
    const item = beach[index]
    const [id, name] = item ?? [['hat', 'Hat'], ['barrel', 'Barrel'], ['can', 'Watering can']][index - 3]!
    const button = h('button', { type: 'button', class: 'hidden-find', 'aria-label': name, style: `left:${x}%;top:${y}%`, onclick: () => {
      if (index !== found) { cue('reject'); note.textContent = 'Look for the ' + beach[found]![1].toLowerCase() + ' first.'; return }
      button.remove()
      cue('coin')
      found++
      if (found < beach.length) { prompt(); return }
      progress.voyages.push(isle.id)
      if (!progress.treats.includes(gift.id)) progress.treats.push(gift.id)
      save()
      changed()
      cue('win')
      showPrize()
    } }, item ? sprite(id, 48) : picture(findUrl(id)))
    if (item) targets[index] = button
    view.append(button)
  }
  prompt()
}

export function crossing(target: Island): HTMLElement {
  const panel = h('div', { class: 'crossing', role: 'status' },
    picture(COVE.chart, 'coast'), picture(PINEWOOD.chart, 'pines'), picture(PINEWOOD.ferry, 'ferry'),
    h('strong', { text: 'Sailing to ' + target.name }))
  document.body.append(panel)
  return panel
}

export function chart(options: Voyage & { scene: Scene; travel: (island: Island) => void }, voyages = false): void {
  const { progress, cue } = options
  cue('page')
  const boat = sprite('model-boat', 62)
  boat.classList.add('ship')
  const rows = ISLES.map((isle) => {
    const left = isle.wins + 1 - progress.level
    const status = h('small')
    const draw = (): void => {
      const complete = progress.voyages.includes(isle.id)
      button.classList.toggle('completed', complete)
      if (complete) status.textContent = 'Read postcard'
      else if (left > 0) status.textContent = plural(left, 'more win') + ' to sail'
      else status.textContent = 'Bring home the ' + isle.family.toLowerCase()
    }
    const button = h('button', { type: 'button', class: 'route', disabled: left > 0, onclick: () => {
      cue('splash')
      visitIsland(isle, { ...options, changed: () => { options.changed(); draw() } })
    } }, h('i', { class: `island-art ${isle.id}` }), h('span', { class: 'port' }, h('b', { text: isle.name }), status, left > 0 ? h('progress', { max: isle.wins, value: progress.level - 1, 'aria-label': isle.name }) : null))
    draw()
    return button
  })
  const viewed = options.scene.island
  const seasons = [...new Set(Array.from({ length: Math.min(10, chapterOf(viewOf(progress, viewed).local)) }, (_, i) => looksOf(i).fresh))]
  const home = h('button', { type: 'button', class: 'port-home', onclick: () => { sheet.close(); if (viewed !== COVE) options.travel(COVE) } },
    h('i', { class: 'island-art' }), h('b', { class: 'port', text: viewed === COVE ? 'Home' : 'Gullberry Cove' }))
  const sea = h('div', { class: 'sea' },
    fragment('<svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><path d="M25 86 C25 65 77 84 74 61 S22 65 25 39 S74 43 74 13" vector-effect="non-scaling-stroke"/></svg>'),
    ...['compass', 'chart-bird', 'chart-bird', 'shoal'].map(name => h('i', { class: 'engraving ' + name })), ...rows, home, boat)
  const ocean = h('div', { class: 'ocean' }, sea)
  const gestures = explore(ocean, sea)
  const reset = h('button', { type: 'button', class: 'map-zoom', 'aria-label': 'Zoom in or reset map',
    onclick: () => gestures.zoom(1.65), text: '+' })
  const out = h('button', { type: 'button', class: 'map-reset', 'aria-label': 'Reset map', onclick: () => gestures.reset(), text: '−' })
  const postcards = wideButton(seasons.length ? 'Postcards' : 'My island photo', 'primary', () => openPhoto(options.scene, undefined, [undefined, ...seasons]))
  postcards.prepend(h('i', { class: 'engraving prints' }))
  const marina = h('section', { class: 'marina' }, postcards)
  const left = progress.pinewoodStart - progress.level
  const status = progress.level < 91 ? 'Distant pines' : plural(left, 'more win') + ' to sail'
  function destination(island: Island, art: HTMLElement): HTMLButtonElement {
    const current = viewed === island
    const action = current ? 'You are here' : 'Visit'
    const label = island === PINEWOOD && left > 0 ? status : action
    return h('button', { type: 'button', class: 'destination', onclick: () => {
      if (island === PINEWOOD && left > 0) {
        const when = progress.level > 100 ? 'Finish this season in Gullberry Cove.' : 'The ferry returns after 100 wins.'
        openSheet({ title: island.name, look: 'note', content: [picture(PINEWOOD.chart, 'pine-preview'), h('p', { text: when + ' ' + plural(left, 'more win') + ' to sail.' })] })
        return
      }
      sheet.close()
      if (!current) { cue('ferry'); options.travel(island) }
    } }, art, h('span', { class: 'port' }, h('b', { text: island.name }), h('small', { text: label })))
  }
  const islands = h('div', { class: 'island-route' }, destination(COVE, picture(COVE.chart)))
  if (progress.level > 60) {
    islands.append(fragment('<svg aria-hidden="true" viewBox="0 0 100 100" preserveAspectRatio="none"><path d="M25 67 C22 43 78 57 75 29"/></svg>'),
      picture(PINEWOOD.ferry, 'chart-ferry'), destination(PINEWOOD, picture(PINEWOOD.chart, progress.level < 91 ? 'distant' : '')))
  }
  const letter = wideButton('Read Otto’s note', 'plain', () => openSheet({ title: 'A note from Otto', look: 'note', content: [h('p', { text: OTTO_NOTE })] }))
  const zoom = h('div', { class: 'zoom-buttons' }, reset, out)
  const tabs = h('div', { class: 'chart-tabs', role: 'group', 'aria-label': 'Sea chart' })
  const buttons = ['Islands', 'Voyages'].map((text, i) => h('button', { type: 'button', text, onclick: () => show(i === 1) }))
  tabs.append(...buttons)
  function show(trips: boolean): void {
    gestures.reset()
    buttons.forEach((b, i) => b.setAttribute('aria-pressed', String(trips === (i === 1))))
    islands.hidden = trips
    ocean.hidden = zoom.hidden = !trips
    letter.hidden = trips || left > 0
    marina.classList.toggle('island-photos', !trips)
  }
  const sheet = openSheet({ title: 'Sea chart', look: 'wide', content: [tabs, islands, ocean, zoom, letter, marina], onClose: gestures.close })
  show(voyages || progress.level < 91)
}

export function paintCottage({ progress, changed, save, cue }: Voyage): void {
  const { cottage } = progress
  const preview = h('canvas', { class: 'cottage-preview', role: 'img', 'aria-label': 'Cottage preview', width: 1536, height: 1024 })
  const paint = preview.getContext('2d', { willReadFrequently: true })!
  const art = Promise.all([loadImage(artUrl('ui/cottage.webp')), loadImage(artUrl('ui/samples.webp'))])
  async function refresh(): Promise<void> {
    const [house, samples] = await art
    if (!preview.isConnected) return
    paint.drawImage(house, 0, 0)
    // Keep daylight, wood grain and shadows from the painting. Only change the blue siding and terracotta tiles.
    const picture = paint.getImageData(0, 0, 1200, 770)
    const pixels = picture.data
    const wall = [[179, 49, 34], [0, 0, 0], [226, 164, 64]][cottage.walls]!
    const tile = [[0, 0, 0], [79, 84, 89], [72, 99, 56]][cottage.roof]!
    for (let y = 96; y < 770; y++) {
      for (let x = 132; x < 1196; x++) {
        const i = (y * 1200 + x) * 4
        const r = pixels[i]!, g = pixels[i + 1]!, b = pixels[i + 2]!
        const chimney = x > 431 && x < 577 && y < 191 && (x > 495 || y < 114 + (x - 431) * 1.15)
        const roof = cottage.roof && !chimney && y > 57 + x * .137 && x > 219 + y * .76 &&
          x < 1003 + (y - 198) && (y < 321 + x * .078 || (x > 493 && x < 610 && y < 397)) &&
          r > g + 16 && g > b
        const windowPane = (y > 405 && y < 630 && x > 274 && x < 406) ||
          (y > 453 && y < 650 && x > 916 && x < 1047)
        const siding = cottage.walls !== 1 && !windowPane && x < 1140 && y > 150 &&
          x > 290 - (y - 150) * .75 && (x < 470 || y > 380 || (x > 606 && x < 800 && y > 320)) &&
          b > r + 15 && b > g + 4
        if (!roof && !siding) continue
        const tone = roof ? tile : wall
        const light = roof ? r / 174 : b / 157
        const highlight = Math.max(0, (roof ? g - 120 : r - 28) * .88)
        for (let j = 0; j < 3; j++) pixels[i + j] = tone[j]! * light + highlight
      }
    }
    paint.putImageData(picture, 0, 0)
    if (cottage.flowers) {
      const w = samples.width / 3, h = samples.height / 3
      paint.drawImage(samples, w, h * 2, w, h, 220, 485, 225, 225)
      paint.drawImage(samples, w, h * 2, w, h, 863, 505, 225, 225)
    }
  }
  const update = (): void => { void refresh().catch(() => { preview.hidden = true }) }
  const choose = (title: string, names: string[], current: number, select: (i: number) => void): HTMLElement => {
    const row = h('div', { class: 'paint-box' })
    names.forEach((name, i) => {
      const button = wideButton(name, current === i ? 'primary' : 'plain', () => {
        select(i)
        for (const b of row.querySelectorAll('button')) {
          b.classList.toggle('primary', b === button)
          b.classList.toggle('plain', b !== button)
          b.setAttribute('aria-pressed', String(b === button))
        }
        cue('place')
        save()
        changed()
        update()
      })
      button.setAttribute('aria-pressed', String(i === current))
      button.setAttribute('aria-label', name)
      button.firstElementChild!.className = 'unseen'
      button.classList.add('swatch')
      button.style.setProperty('--swatch', (i * 50) + '% ' + (title === 'Walls' ? '0' : title === 'Roof' ? '50%' : '100%'))
      row.append(button)
    })
    return h('div', { class: 'materials' }, h('h3', { text: title }), row)
  }
  const sheet = openSheet({ title: 'Cottage colours', look: 'note', content: [preview,
    choose('Walls', ['Red', 'Sea blue', 'Honey'], cottage.walls, (n) => { cottage.walls = n }),
    choose('Roof', ['Clay', 'Slate', 'Pine'], cottage.roof, (n) => { cottage.roof = n }),
    choose('Window boxes', ['Plain', 'Roses'], Number(cottage.flowers), (n) => { cottage.flowers = n === 1 }),
  ], actions: [wideButton('Done', 'primary', () => sheet.close())] })
  update()
}
