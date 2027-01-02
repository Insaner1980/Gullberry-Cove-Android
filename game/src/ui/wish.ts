import { artUrl, findUrl } from '../art/assets.ts'
import { OBJECTS } from '../content/objects.ts'
import type { PersonDef } from '../content/people.ts'
import type { Progress } from '../save/progress.ts'
import { isGranted, personOf, wishReward, wordsOf, type Wish } from '../save/wishes.ts'
import { h, picture } from './dom.ts'
import { openSheet } from './sheet.ts'

export const portraitUrl = (id: string): string => artUrl(`people/${id}.webp`)
export const portrait = (id: string): HTMLElement => h('span', { class: 'portrait' }, picture(portraitUrl(id)))
const dots = ({ made, sets }: Wish): HTMLElement => h('span', { class: 'dots' }, ...Array.from({ length: sets }, (_, i) => h('i', { class: i < made ? 'done' : '' })))
const need = (wish: Wish): HTMLElement => h('span', { class: 'need' }, picture(findUrl(wish.find)), h('span', {}, h('b', { text: OBJECTS[wish.find]!.name }), dots(wish)))
const countOf = (wish: Wish): string => (isGranted(wish) ? 'all found' : `${wish.made} of ${wish.sets} sets`)

export function wishTip(wish: Wish): string {
  const name = OBJECTS[wish.find]!.name.toLowerCase()
  const reward = `Win the level to earn ${wishReward(wish)} coins.`
  if (isGranted(wish)) return `${personOf(wish.who).name}’s order is ready! ${reward}`
  const left = wish.sets - wish.made
  return `${wish.made} of ${wish.sets} sets for ${personOf(wish.who).name}. ` +
    (left === 1 ? `Match 3 more ${name} tiles. ${reward}` : `Match 3 ${name} tiles to add one set. ${left} sets left.`)
}

/** A small sign that shows who asks for what, and how far it is. A tap tells more. */
type WishChip = { element: HTMLButtonElement; draw: (wish?: Wish | null) => void; bump: () => void }
export function createWishChip(progress: Progress, calm: () => boolean, opened: () => void): WishChip {
  const element = h('button', { type: 'button', class: 'wish-chip' })
  const draw = (wish = progress.wish): void => {
    element.onclick = wish && (() => { opened(); openWish(progress, wish) })
    element.hidden = !wish
    if (!wish) return
    element.classList.toggle('ready', isGranted(wish))
    element.setAttribute('aria-label', `${personOf(wish.who).name} asks for ${OBJECTS[wish.find]!.name}: ${countOf(wish)}`)
    element.replaceChildren(portrait(wish.who), h('span', { class: 'chip-need' }, picture(findUrl(wish.find)), h('b', { text: `${wish.made}/${wish.sets} sets` })))
  }
  return { element, draw, bump: () => { if (!calm()) element.animate([{ transform: 'none' }, { transform: 'scale(1.18) rotate(-3deg)' }, { transform: 'none' }], { duration: 320 }) } }
}

export const speaker = ({ id, name, trade }: PersonDef, title = name): HTMLElement =>
  h('div', { class: 'speaker', 'data-person': id }, portrait(id), h('div', {}, h('h2', { text: title }), h('small', { text: title === name ? trade : `${name}, ${trade}` })))
export const quote = (words: string): HTMLElement => h('p', { class: 'quote', text: `“${words}”` })

function openWish(progress: Progress, wish: Wish): void {
  openSheet({ title: 'A wish', look: 'note', content: [
    speaker(personOf(wish.who)), quote(wordsOf(wish, progress).ask), need(wish),
    h('progress', { max: wish.sets, value: wish.made, 'aria-label': countOf(wish) }),
    h('p', { class: 'quiet', text: wishTip(wish) }),
  ] })
}
/** The wish on the card at the end of a level. A new one is told in full. */
export function wishRow(progress: Progress): HTMLElement | null {
  const { wish } = progress
  if (!wish) return null
  return h('div', { class: 'wish-row' }, portrait(wish.who), h('div', {}, wish.made === 0 ? h('p', { text: wordsOf(wish, progress).ask }) : null, need(wish), h('span', { class: 'unseen', text: countOf(wish) })))
}
