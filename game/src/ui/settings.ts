import { GOLDEN_SAIL } from '../art/assets.ts'
import { platform } from '#platform'
import { wideButton } from './parts.ts'
import type { Sound } from '../audio/audio.ts'
import type { Settings } from '../save/progress.ts'
import { canBuzz, setBuzz } from './buzz.ts'
import { h } from './dom.ts'
import { openGuide } from './handbook.ts'
import { ask, choiceButton, openSheet, type Sheet } from './sheet.ts'

export function applySettings(settings: Settings): void {
  const root = document.documentElement.classList
  root.toggle('reduce-motion', settings.reduceMotion === 'on')
  root.toggle('motion-on', settings.reduceMotion === 'off')
  root.toggle('high-contrast', settings.highContrast)
  root.toggle('large-text', settings.largeText)
  setBuzz(settings.vibration)
}

type Options = { settings: Settings; sound: Sound; changed: () => void; startOver: () => void; replay: () => void }

export function openSettings({ settings, sound, changed, startOver, replay }: Options): void {
  const change = (): void => {
    applySettings(settings)
    sound.apply()
    changed()
  }
  const row = (name: string, control: HTMLElement): HTMLElement => h('label', { class: 'setting' }, h('span', { text: name }), control)
  const slider = (name: string, key: 'effects' | 'ambience' | 'music'): HTMLElement => {
    const input = h('input', { type: 'range', min: 0, max: 100, step: 5, value: Math.round(settings[key] * 100) })
    input.dataset['channel'] = key
    const fill = (): void => input.style.setProperty('--volume', input.value + '%')
    fill()
    input.addEventListener('input', fill)
    input.addEventListener('change', () => {
      settings[key] = Number(input.value) / 100
      change()
      if (key === 'effects' && settings.effects > 0) sound.cue('preview')
    })
    return row(name, input)
  }
  const toggle = (name: string, key: 'highContrast' | 'largeText' | 'vibration' | 'tips'): HTMLElement => onOff(name, settings[key], (on) => { settings[key] = on })
  const onOff = (name: string, value: boolean, set: (on: boolean) => void): HTMLElement => {
    const input = h('input', { type: 'checkbox', role: 'switch', checked: value })
    input.addEventListener('change', () => { set(input.checked); change() })
    return row(name, input)
  }
  const motion = h('select', {}, ...([['auto', 'Automatic'], ['on', 'Less motion'], ['off', 'Full motion']] as const).map(([value, text]) => h('option', { value, text, selected: settings.reduceMotion === value })))
  motion.addEventListener('change', () => { settings.reduceMotion = motion.value as Settings['reduceMotion']; change() })
  const { premium, privacy, unsubscribe } = premiumOffer()
  const sheet: Sheet = openSheet({
    onClose: unsubscribe,
    title: 'Settings', look: 'note',
    content: [h('button', { type: 'button', class: 'guide-link', text: 'Premium and privacy',
      onclick: () => { premium.focus({ preventScroll: true }); premium.scrollIntoView({ block: 'center' }) } }),
    h('div', { class: 'settings' },
      h('h3', { text: 'Audio' }), onOff('Sound', !settings.muted, (on) => { settings.muted = !on }), slider('Effects', 'effects'), slider('Island ambience', 'ambience'), slider('Music', 'music'), h('h3', { text: 'Play' }), canBuzz() ? toggle('Vibration', 'vibration') : null,
      row('Animation', motion), toggle('Skipper’s automatic tips', 'tips'),
      h('button', { type: 'button', class: 'guide-link', text: 'Replay tips', onclick: () => { sheet.close(); replay() } }),
      h('p', { class: 'quiet', text: 'Replaying tips keeps your progress.' }),
      h('h3', { text: 'Accessibility' }), toggle('High contrast', 'highContrast'), toggle('Larger text', 'largeText')),
      premium, privacy,
      h('a', { class: 'guide-link', href: 'https://finnvek.com/privacy/gullberry-cove/', text: 'Privacy Policy', referrerpolicy: 'no-referrer' }),
      h('p', { class: 'quiet', text: 'Your island is saved on this device. Uninstalling or clearing app data can erase it. ' + (platform.state.canRestore ? 'Restoring Premium brings back the boat and free rescue without ads. Starting over does not refill your welcome coins.' : '') }),
      choiceButton({ label: 'Start over', look: 'danger', run: () => ask('Start over from the first level?', 'This erases your island on this device. It cannot be undone. Your purchase stays yours.', [
        { label: 'Keep my island', look: 'primary', run: () => undefined }, { label: 'Erase and start over', look: 'danger', run: startOver }]) }, () => sheet),
    ],
    actions: [choiceButton({ label: 'Island Guide', run: () => openGuide() }, () => sheet)],
  })
}

export function premiumOffer() {
  const status = h('p', { role: 'status' })
  const buy = wideButton('Get Premium', 'primary', () => platform.action('buy'))
  const restore = wideButton('Restore purchase', 'plain', () => platform.action('restore'))
  const privacy = wideButton('Privacy options', 'plain', () => platform.action('privacy'))
  const benefit = 'Remove all ads with one payment. Get the Golden Sail for your island, one extra free rescue per regular attempt and 500 welcome coins once per local save.'
  const description = h('p', { text: benefit })
  const premium = h('section', { class: 'premium', tabindex: -1 },
    h('img', { src: GOLDEN_SAIL, alt: '', width: 76, height: 76 }),
    h('h3', { text: 'Gullberry Cove Premium' }), description, status, buy, restore)
  const unsubscribe = platform.observe(() => {
    const { status: state, price, privacy: required } = platform.state
    description.hidden = state !== 'free'
    status.textContent = {
      unavailable: 'Purchases and ads are unavailable. You can keep playing.',
      checking: 'Checking your purchase…', pending: 'Payment pending. Your purchase will unlock when Google Play confirms it.',
      checkout: 'Waiting for Google Play…', owned: 'Premium active. Ads removed. Your Golden Sail and extra free rescue are unlocked.',
      free: price ? '' : 'Price unavailable. Use Restore purchase to try again.',
    }[state]
    const noStore = !platform.state.canRestore && !price && state !== 'owned'
    buy.hidden = restore.hidden = state === 'owned' || noStore
    if (noStore && window.Cove) {
      description.hidden = false
      status.textContent = 'Purchases are unavailable in this build.'
    }
    buy.disabled = state !== 'free' || !price
    buy.firstElementChild!.textContent = buy.disabled ? 'Get Premium' : 'Get Premium for ' + price
    restore.disabled = !platform.state.canRestore || state === 'checking' || state === 'checkout'
    privacy.hidden = !required
  })
  return { premium, privacy, unsubscribe }
}
