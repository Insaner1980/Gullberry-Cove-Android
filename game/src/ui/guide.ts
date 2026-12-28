import { fragment, h } from './dom.ts'

/** A white glove pointing up. The tip of the finger is at 20, 4. */
const GLOVE = `<svg viewBox="0 0 56 64" aria-hidden="true"><path d="M15.5 34V8.5a4.6 4.6 0 0 1 9.2 0V25c.6-4.6 8.6-4.4 8.8.6 1.4-3.6 8.2-3 8.4 1.6 1.8-2.6 7.6-1.6 7.6 2.8v12.2C49.5 53 43 60 33 60h-3.4c-6 0-9.6-2.6-12.8-7.6L7.400 38.600c-2.4-3.8 2.4-8 5.6-4.8z" fill="#fff" stroke="#173a40" stroke-width="3" stroke-linejoin="round"/><path d="M24.700 25v8M33.500 26.500V34M41.900 28.500V35" fill="none" stroke="#173a40" stroke-width="2.200" stroke-linecap="round"/></svg>`
const TIP = { x: 20 / 56, y: 4 / 64 }

/** The helping hand: taps one place again and again until the player does something. */
export class Guide {
  private readonly layer: HTMLElement
  private readonly calm: () => boolean
  private node: HTMLElement | null = null
  constructor(layer: HTMLElement, calm: () => boolean) { this.layer = layer; this.calm = calm }

  tap(at: DOMRect): void {
    this.hide()
    if (at.width === 0) return
    const glove = h('span', { class: 'guide-glove' }, fragment(GLOVE))
    const node = h('div', { class: 'guide', 'aria-hidden': 'true' }, glove)
    this.layer.append(node)
    this.node = node
    glove.style.left = `${-TIP.x * glove.offsetWidth}px`
    glove.style.top = `${-TIP.y * glove.offsetHeight}px`
    node.style.transform = `translate(${at.left + at.width / 2}px, ${at.top + at.height * 0.56}px)`
    if (!this.calm()) glove.animate([{ scale: '1.2' }, { scale: '0.92', offset: 0.45 }, { scale: '1.2' }], { duration: 1300, iterations: Infinity })
  }
  hide(): void {
    this.node?.remove()
    this.node = null
  }
}
