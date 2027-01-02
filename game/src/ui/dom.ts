import { heldUrl, hold, persist } from '../art/assets.ts'

type Child = Node | string | null | undefined
type Props = Record<string, string | number | boolean | undefined | ((event: never) => void)>

/** Creates an element. Functions such as `onclick` become listeners, `text` sets the content, everything else is an attribute. */
export function h<K extends keyof HTMLElementTagNameMap>(tag: K, props: Props = {}, ...children: Child[]): HTMLElementTagNameMap[K] {
  const element = document.createElement(tag)
  for (const [name, value] of Object.entries(props)) {
    if (value === undefined || value === false) continue
    if (typeof value === 'function') element.addEventListener(name.slice(2), value as EventListener)
    else if (name === 'text') element.textContent = String(value)
    else element.setAttribute(name, value === true ? '' : String(value))
  }
  for (const child of children) if (child !== null && child !== undefined) element.append(child)
  return element
}

export function fragment(html: string): Element {
  const template = document.createElement('template')
  template.innerHTML = html
  return template.content.firstElementChild!
}

/** A picture from the memory. One that is not there yet appears when it has come. */
export function picture(url: string, className = ''): HTMLImageElement {
  const src = heldUrl(url)
  const image = h('img', { src, class: className, alt: '', draggable: 'false' })
  if (!src) {
    // The first request starts before insertion. Only a picture still on the page needs retries.
    let first = true
    void persist(async () => {
      if (!first && !image.isConnected) return
      first = false
      await hold(url)
      image.src = heldUrl(url)!
    })
  }
  return image
}

export const nextFrame = (): Promise<void> => new Promise((done) => requestAnimationFrame(() => done()))

/** Long enough for any phone. Without it a picture that never arrives would keep the player waiting for ever. */
const UNSEEN = 3000
/** Settles when this picture is on the screen. Call it before the picture is put on the page. The browser tells
 * when a frame with the picture in it is handed over, which can be many frames after the page was changed. */
export async function onScreen(picture: HTMLImageElement): Promise<void> {
  let reports: PerformanceObserver | undefined
  if (PerformanceObserver.supportedEntryTypes.includes('element')) {
    picture.setAttribute('elementtiming', 'awaited')
    await new Promise<void>((done) => {
      reports = new PerformanceObserver((list) => { if (list.getEntries().some((entry) => (entry as PerformanceEntry & { element?: Element | null }).element === picture)) done() })
      reports.observe({ type: 'element' })
      setTimeout(done, UNSEEN)
    })
    reports?.disconnect()
  }
  // The phone still draws that frame after it has been handed over. A frame can't begin before that is done.
  await nextFrame()
  await nextFrame()
}

/** How long the player must have left the screen alone, in milliseconds, before work that could hold it up. */
export const REST = 1500
export const rest = (): Promise<void> => new Promise((done) => {
  const touches = ['pointerdown', 'pointerup', 'keydown'] as const
  const finish = (): void => { for (const touch of touches) removeEventListener(touch, again, { capture: true }); done() }
  let timer = setTimeout(finish, REST)
  const again = (): void => { clearTimeout(timer); timer = setTimeout(finish, REST) }
  for (const touch of touches) addEventListener(touch, again, { capture: true, passive: true })
})

let keysUsed = false
addEventListener('keydown', () => { keysUsed = true }, { capture: true })
addEventListener('pointerdown', () => { keysUsed = false }, { capture: true })
/** Moves the focus for keys and screen readers. Its ring is only drawn for a player who uses keys. */
export function focusOn(element: HTMLElement | null): void {
  element?.focus(keysUsed ? { preventScroll: true } : { preventScroll: true, focusVisible: false })
}

let live: HTMLElement | null = null
/** Speaks a short sentence to screen readers. */
export function announce(text: string): void {
  if (!live) {
    live = h('div', { class: 'unseen', role: 'status', 'aria-live': 'polite' })
    document.body.append(live)
  }
  live.textContent = ''
  const target = live
  requestAnimationFrame(() => { target.textContent = text })
}

export const plural = (count: number, one: string): string => `${count} ${one}${count === 1 ? '' : 's'}`
