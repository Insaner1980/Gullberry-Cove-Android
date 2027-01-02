import type { Progress } from '../save/progress.ts'
import { announce, h } from './dom.ts'
import { openGuide, sample } from './handbook.ts'
import { LESSONS, type Topic } from './lessons.ts'
import { pip } from './pip.ts'
import { canPractise } from './practice.ts'

/** One optional prompt at a time. The spotlight never takes a click or changes the board. */
export function createCoach(progress: Progress, save: () => void, calm: () => boolean, context?: () => Topic) {
  let current: Topic | undefined
  let highlighted: Element | undefined
  const words = h('span', { class: context ? 'notice' : 'pip-note' })
  const badge = h('span', { class: 'pip-question', 'aria-hidden': 'true', text: '?' })
  const more = h('button', { type: 'button', class: 'ask-pip', 'aria-label': context ? 'Ask Skipper' : 'Island Guide',
    onclick: () => { clearLight(); openGuide(current ?? context?.(), { progress }) } }, pip(), badge)
  const tryIt = h('button', { type: 'button', class: 'try-tip',
    onclick: () => { clearLight(); openGuide(current, { progress, practise: true }) } })
  const speech = h('span', { class: 'pip-speech' }, words, tryIt)
  const skip = h('button', { type: 'button', class: 'pip-close', 'aria-label': 'Dismiss tip', text: '×', onclick: () => { show(); save(); more.focus() } })
  const element = h('div', { class: context ? 'pip-line' : 'home-pip' }, more, speech, skip)

  let idle: ReturnType<typeof setTimeout> | undefined
  function wake(): void {
    clearTimeout(idle)
    delete element.dataset['pose']
    if (calm()) return
    idle = setTimeout(() => {
      if (calm()) return
      element.dataset['pose'] = 'preen'
      idle = setTimeout(() => {
        if (calm()) return
        delete element.dataset['pose']
        idle = setTimeout(() => { if (!calm()) element.dataset['pose'] = 'sleep' }, 10_000)
      }, 2400)
    }, 11_000)
  }
  function react(finale: boolean, bounce: boolean): void {
    if (calm()) return
    clearTimeout(idle)
    element.dataset['pose'] = 'coin'
    if (bounce) more.animate([{ transform: 'translateY(0)' }, { transform: finale ? 'translateY(-13px) rotate(-8deg)' : 'translateY(-5px) rotate(5deg)' }, { transform: 'none' }], { duration: finale ? 560 : 350 })
    idle = setTimeout(wake, finale ? 1300 : 780)
  }
  more.addEventListener('pointerenter', wake)

  function clearLight(): void {
    delete element.dataset['beside']
    highlighted?.classList.remove('pip-light')
    highlighted = undefined
  }
  function light(target: Element): void {
    clearLight()
    highlighted = target
    target.classList.add('pip-light')
    if (!context && target.matches('.wish-chip, .logbook-button')) {
      const { left, top, width } = target.getBoundingClientRect()
      element.dataset['beside'] = target.matches('.wish-chip') ? 'left' : 'right'
      element.style.setProperty('--tip-top', `${top}px`)
      element.style.setProperty('--tip-edge', `${target.matches('.wish-chip') ? left + width : innerWidth - left}px`)
    }
  }
  let tipTimer: ReturnType<typeof setTimeout> | undefined
  function show(topic?: Topic, text?: string, art?: string): void {
    clearTimeout(tipTimer)
    clearLight()
    wake()
    current = topic
    const line = text ?? (topic ? LESSONS[topic].tip : '')
    words.replaceChildren(line)
    element.querySelector('.sample')?.remove()
    if (art) speech.after(sample(art))
    const practice = context && topic && canPractise(topic) && !element.classList.contains('cheering')
    tryIt.hidden = !practice
    tryIt.textContent = practice ? 'Try for free' : ''
    speech.hidden = !line
    element.classList.toggle('speaking', !!line)
    if (!line) element.classList.remove('cheering')
    skip.hidden = !line
    more.setAttribute('aria-description', line || 'Island Guide')
    if (line) {
      announce(line)
      if (!context && !calm() && !document.documentElement.classList.contains('large-text')) {
        tipTimer = setTimeout(() => {
          if (!element.matches(':focus-within') && !words.querySelector('button') && !document.querySelector('dialog')) show()
        }, 12000)
      }
      if (!calm()) more.animate([{ opacity: 0.6, transform: 'translateY(4px)' }, { opacity: 1, transform: 'none' }], { duration: 220 })
    }
  }
  /** Used with the next ordinary save, so a suggestion never overwrites a newer save in another window. */
  function suggest(topic: Topic, text?: string, target?: Element | null, key: string = topic, art?: string): boolean {
    const id = 'pip:' + key
    if (!progress.settings.tips || progress.seen.includes(id)) return false
    progress.seen.push(id)
    show(topic, text, art)
    if (target) light(target)
    return true
  }
  function invite(key: string, message: string, label: string, visit: () => void): boolean {
    if (!suggest('adventures', message, null, key)) return false
    words.replaceChildren(h('button', { type: 'button', class: 'trip-link', 'aria-label': label, 'aria-description': message,
      onclick: () => { show(); visit() } }, h('span', { text: message }), h('strong', { text: label })))
    return true
  }
  show()
  function dismiss(...topics: Topic[]): void {
    if (current && topics.includes(current)) show()
  }
  return { element, show, dismiss, suggest, invite, clearLight, light, react, wake }
}
