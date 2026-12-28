import { atlasStyle, findUrl, UI_URL } from '../art/assets.ts'
import { GIFT } from '../puzzle/rules.ts'
import { focusOn, h, picture } from './dom.ts'

export const faceOf = (kind: string): string => kind === GIFT ? UI_URL.closedCrate : findUrl(kind)
export const coin = (): HTMLImageElement => picture(UI_URL.coin)
export const wait = (ms: number): Promise<void> => new Promise((done) => setTimeout(done, ms))
/** Plays the last movement of something and then takes it away, also when the movement is cut short. `part` is what moves, if not all of it. */
export async function vanish(node: HTMLElement, frames: Keyframe[], timing: KeyframeAnimationOptions, part: Element = node): Promise<void> {
  await part.animate(frames, timing).finished.catch(() => undefined)
  node.remove()
}
export const sprite = (name: string, box: number): HTMLElement => h('span', { class: 'sprite', style: atlasStyle(name, box), 'aria-hidden': 'true' })
export const wideButton = (text: string, look: 'primary' | 'plain' | 'danger', run: () => void): HTMLButtonElement =>
  h('button', { type: 'button', class: `plank ${look}`, onclick: run }, h('span', { text }))

/** A row of steps that leads to a present. */
export const presentSteps = (done: number, of: number): HTMLElement =>
  h('div', { class: 'gift-steps', role: 'img', 'aria-label': `${done} of ${of} steps to a present` }, ...Array.from({ length: of }, (_, i) =>
    h('span', { class: `step ${i < done ? 'done' : ''}` }, i === of - 1 ? picture(UI_URL.closedCrate) : h('b', { text: String(i + 1) }))))

export function showCard(place: HTMLElement, label: string, calm: boolean, ...content: (Node | null)[]): void {
  const card = h('div', { class: 'end-card', role: 'dialog', 'aria-label': label }, ...content)
  place.replaceChildren(card)
  if (!calm) card.animate([{ transform: 'translateY(60px) scale(.85)', opacity: 0 }, { transform: 'translateY(-6px) scale(1.02)', opacity: 1, offset: 0.7 }, { transform: 'none' }], { duration: 420, easing: 'ease-out' })
  focusOn(card.querySelector<HTMLElement>('.crate, .plank:not([hidden]), .place-choice'))
}
