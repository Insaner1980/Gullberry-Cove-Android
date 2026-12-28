import { UI_URL } from '../art/assets.ts'
import { h, picture } from './dom.ts'

/** One atlas keeps Skipper’s blink, pointing wing and celebration ready offline. */
export function pip(): HTMLElement {
  return h('span', { class: 'pip', 'aria-hidden': 'true' }, picture(UI_URL.pip))
}
