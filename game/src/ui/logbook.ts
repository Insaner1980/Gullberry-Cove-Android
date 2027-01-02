import type { Cue } from '../audio/audio.ts'
import { MINIATURES } from '../content/seasons.ts'
import type { Progress } from '../save/progress.ts'
import { animalCount, animalTotal, awards, challengeDay, claimAward, DAILY_PRIZE } from '../save/records.ts'
import { announce, h } from './dom.ts'
import { coin, sprite, wideButton } from './parts.ts'
import { openSheet } from './sheet.ts'

type Book = { progress: Progress; save: () => void; changed: () => void; challenge: () => void; cue: (name: Cue) => void }
const dateLabel = (day: string): string => new Date(day).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })
const heading = (text: string): HTMLElement => h('h3', { text })
const note = (text: string): HTMLElement => h('p', { class: 'quiet', text })

function scores(rows: [string, string][], empty: string): HTMLElement {
  if (!rows.length) return note(empty)
  return h('ol', { class: 'scores' }, ...rows.map(([what, score]) =>
    h('li', {}, h('span', { text: what }), h('b', { text: score }))))
}

export function openLogbook({ progress, save, changed, challenge, cue }: Book): void {
  const { records: r } = progress
  const body = h('div', { class: 'logbook' })
  const tabs = h('div', { class: 'book-pages', role: 'group', 'aria-label': 'Logbook pages' })
  const pages = ['Daily', 'Records', 'Awards']
  const buttons = pages.map((name, i) => h('button', { type: 'button', text: name, onclick: () => show(i) }))
  tabs.append(...buttons)
  const sheet = openSheet({ title: 'Island logbook', look: 'note', content: [tabs, body] })

  function show(index: number): void {
    cue('page')
    buttons.forEach((b, i) => b.setAttribute('aria-pressed', String(i === index)))
    body.parentElement!.scrollTop = 0
    body.replaceChildren()
    if (index === 0) daily()
    else if (index === 1) records()
    else prizes()
  }

  function daily(): void {
    const day = challengeDay(progress)
    const current = progress.daily.day === day ? progress.daily : null
    const saved = current?.game
    let action = 'Play daily challenge'
    let subtitle = `First win earns ${DAILY_PRIZE} coins`
    if (saved) {
      action = 'Continue challenge'
      subtitle = `${saved.earned} points saved`
    } else if (current?.best) {
      action = 'Beat my score'
      subtitle = `Best today: ${current.best} points`
    }
    body.append(
      h('div', { class: 'daily-art' }, h('div', {},
        h('span', { text: dateLabel(day) }), heading('Daily challenge'),
        h('b', { text: subtitle }))),
      wideButton(action, 'primary', () => { sheet.close(); challenge() }),
      h('p', { text: 'Clear the board without helpers. Each set scores 10 points for every empty space it leaves on the shelf.' }),
      note('Everyone gets the same board. Retry for free until midnight UTC. Your island game stays where you left it.'),
      heading('My best days'),
      scores(r.challenges.map((c) => [dateLabel(c.day), `${c.points} pts`]), 'Finish a daily challenge to post your first score.'))
  }

  function records(): void {
    const lines = [
      ['Highest level reached', progress.level],
      ['Current win streak', r.streak],
      ['Longest win streak', r.bestStreak],
      ['Wins without help', r.unassisted],
      ['Best streak without help', r.bestClean],
      ['Most coins in one level', r.levels[0]?.coins ?? 0],
      ['Longest combo', r.chain],
      ['Treasures found', r.chests + progress.voyages.length],
      ['Animals at home', `${animalCount(progress)} of ${animalTotal}`],
      ['Daily challenges won', r.dailyWins],
    ] as const
    body.append(heading('My island records'),
      h('dl', { class: 'personal-bests' }, ...lines.flatMap(([label, amount]) => [h('dt', { text: label }), h('dd', { text: amount })])),
      heading('My best levels'),
      scores(r.levels.map((l) => [`Level ${l.level}`, `${l.coins} coins`]), 'Win a level to record your first score.'),
      note('Level scores count coins from sets. Using a helper or a rescue ends a streak without help. Daily games are separate.'))
  }

  function prizes(): void {
    const list = awards(progress).sort((a, b) => Number(b.ready) - Number(a.ready))
    for (const a of list) {
      const gift = MINIATURES.find((t) => t.id === a.prize)
      const reward = gift?.name ?? `${a.prize} coins`
      const remaining = `${Math.min(a.count, a.total)} / ${a.total}`
      const status = h('small', { text: a.claimed ? 'Collected' : remaining })
      const art = gift ? sprite(gift.id, 58) : coin()
      const row = h('div', { class: 'book-award' }, h('div', { class: 'medal' }, art),
        h('div', { class: 'award-info' }, h('b', { text: a.name }), h('span', { class: 'goal', text: a.goal }),
          h('progress', { 'aria-label': a.name, max: a.total, value: a.count }), status, gift ? h('span', { class: 'prize-name', text: reward }) : h('span', { class: 'prize-name coins' }, coin(), String(a.prize))))
      row.dataset['medal'] = a.id
      if (a.ready) {
        if (gift && a === list[0]) {
          row.classList.add('featured')
          if (a.name === 'Home waters') row.firstElementChild!.replaceChildren(h('i', { class: 'island-art' }))
        }
        const take = wideButton('Collect', 'primary', () => {
          if (!claimAward(progress, a.id)) return
          save()
          changed()
          cue('chest')
          take.remove()
          row.classList.remove('featured')
          row.firstElementChild!.replaceChildren(art)
          status.textContent = gift ? progress.level >= progress.pinewoodStart ? 'Placed in Gullberry Cove' : 'Placed on your island' : 'Collected'
          status.tabIndex = -1
          status.focus({ preventScroll: true })
          announce(`${a.name} award. ${reward} collected.`)
          updateAwards()
        })
        take.setAttribute('aria-label', `Collect ${reward}`)
        row.append(take)
      }
      body.append(row)
    }
  }

  function updateAwards(): number {
    const ready = awards(progress).filter((a) => a.ready).length
    buttons[2]!.replaceChildren('Awards', ...(ready ? [h('span', { class: 'award-count', text: String(ready) })] : []))
    return ready
  }
  show(updateAwards() ? 2 : 0)
}
