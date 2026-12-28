import { platform } from '#platform'
import type { Sound } from '../audio/audio.ts'
import { findUrl } from '../art/assets.ts'
import { shareOf, type Point } from '../content/island.ts'
import { OBJECTS } from '../content/objects.ts'
import { animalsAt, chapterOf, ISLES, LOOK_TEXT, looksOf, PRESENT_EVERY } from '../content/seasons.ts'
import type { Scene } from '../island/scene.ts'
import { CHAPTER, newFind, PLACES } from '../puzzle/levels.ts'
import { coinsIn, levelPresent, unpack, type Goody } from '../save/presents.ts'
import { finishPlace, placeChoices, spotOf } from '../save/places.ts'
import { adjust, type Progress } from '../save/progress.ts'
import { awards, recordWin } from '../save/records.ts'
import { settleWish, type Thanks } from '../save/wishes.ts'
import { buzz } from './buzz.ts'
import { focusOn, h, picture, plural } from './dom.ts'
import { coin, presentSteps, showCard, wait, wideButton } from './parts.ts'
import type { Topic } from './lessons.ts'
import type { Result } from './play.ts'
import { visitIsland } from './voyages.ts'
import { placeButtons } from './places.ts'
import { crate, flyCoins, middleOf, tally, type Stage } from './rewards.ts'
import { quote, speaker, wishRow } from './wish.ts'

type Options = {
  progress: Progress; save: () => Promise<void>; scene: Scene; sound: Sound; calm: () => boolean; ending: HTMLElement; purse: HTMLElement
  /** Gives a check that is true as long as the player has not gone elsewhere. */
  begin: () => () => boolean
  /** Tells the camera how much room the card leaves. */
  frame: () => void
  cheer: (topic: Topic, text: string, art: string) => void
  goOn: () => Promise<void>
  /** Shows the coins without those that are still on their way. */
  drawPurse: (coming?: number) => void
  /** Puts everything on the island, except what is still a surprise. */
  populate: (surprises?: readonly string[]) => void
}

/** How close the camera goes to someone on the island, as the size of a place. */
const CLOSE = 0.08

/** What happens between the last set of a level and the next level: the island changes, an islander says thank you, a present is opened. */
export function createWin({ progress, save, scene, sound, calm, ending, purse, begin, frame, cheer, goOn, drawPurse, populate }: Options): (result: Result) => Promise<void> {
  const stage: Stage = { calm, cue: (name) => sound.cue(name) }
  const pause = (ms: number): Promise<void> => wait(calm() ? 0 : ms)
  /** The camera goes to one spot of the island, and light comes out of it. */
  async function visit([x, y]: Point, here: () => boolean, arrive: () => void): Promise<void> {
    const at = shareOf([x, y - 20])
    scene.look({ ...at, size: CLOSE }, 700)
    await pause(720)
    if (!here()) return
    arrive()
    const p = scene.toScreen(at.x, at.y)
    scene.burst(p.x, p.y, 44, 1.1)
  }
  async function thank({ who, words, coins, movesIn }: Thanks, coming: number, surprises: readonly string[], here: () => boolean): Promise<void> {
    await visit(who.at, here, () => populate(surprises))
    if (!here()) return
    sound.cue('reveal')
    await pause(350)
    if (!here()) return
    const earned = h('p', { class: 'earned' }, coin(), tally(coins, stage))
    await new Promise<void>((done) => {
      showCard(ending, `${who.name} says thank you`, calm(), speaker(who, movesIn ? `${who.name} is back!` : 'Thank you!'), quote(words), earned, wideButton('You’re welcome', 'primary', done))
    })
    void flyCoins(middleOf(earned), purse, 5, stage, () => { if (here()) drawPurse(coming) })
    ending.replaceChildren()
  }

  function finishLevel({ level, earned, helped }: Result) {
    const index = progress.place
    const place = PLACES[index]!
    const season = LOOK_TEXT[looksOf(chapterOf(level)).fresh]
    const whole = level % CHAPTER === 0
    const present = level % PRESENT_EVERY === 0
    const animalsBefore = animalsAt(level).length
    const previous = progress.records.levels[0]
    const newBest = previous && earned > previous.coins
    const bestStreak = progress.records.bestStreak
    recordWin(progress.records, level, earned, helped)
    progress.level = level + 1
    finishPlace(progress)
    progress.losses = 0
    progress.ease = adjust(progress.ease, helped ? 'helped' : 'clean')
    progress.game = null
    const goodies: Goody[] = present ? levelPresent(level, progress.treats) : []
    unpack(progress, goodies)
    const thanks = settleWish(progress)
    return { level, earned, index, place, season, whole, present, animalsBefore, newBest, bestStreak, goodies, thanks }
  }
  type Win = ReturnType<typeof finishLevel>

  /** What the present brings to the island, and where. */
  function arrivalsFor({ goodies, animalsBefore }: Win) {
    const animal = animalsAt(progress.level)[animalsBefore]
    if (animal) goodies.push({ kind: 'animal', animal })
    const arrivals = goodies.flatMap((g) => {
      if (g.kind === 'animal') return [{ sprite: g.animal.id, at: g.animal.at }]
      if (g.kind === 'treat') return [{ sprite: g.treat.id, at: spotOf(g.treat, progress.spots) }]
      return []
    })
    return { animal, arrivals }
  }

  function reveal({ place, index, whole, level, thanks }: Win, playing: () => boolean): void {
    sound.cue('reveal')
    buzz('win')
    scene.finish(place, index, whole)
    if (whole || thanks?.who.id === 'hilda') sound.score(looksOf(chapterOf(level)).fresh, whole ? 'party' : 'island', progress.told['hilda'] === 3)
    if (index === 1) setTimeout(() => { if (playing()) sound.cue('splash') }, calm() ? 0 : 1100)
    if (index === 3) sound.answer('teacup')
    if (index === 9) sound.cue('foghorn')
  }
  function nextPlaces({ whole }: Win): HTMLElement[] {
    const comes = LOOK_TEXT[looksOf(chapterOf(progress.level)).fresh].name
    const choices = placeChoices(progress)
    const goTo = (index: number): void => { progress.place = index; void save(); void goOn() }
    if (choices.length === 1) return [wideButton(`Next: level ${progress.level}`, 'primary', () => goTo(choices[0]!))]
    const text = whole ? `${comes} begins. Where first?` : `Level ${progress.level}: where next?`
    return [h('p', { class: 'where-next', text }), placeButtons(choices, progress.level, goTo)]
  }
  function fireworks(whole: boolean, playing: () => boolean): void {
    sound.cue('win')
    if (whole) { scene.lookAtAll(); scene.bloom({ x: 0.5, y: 0.5 }, 1.2) }
    for (let i = 0; i < (whole ? 9 : 2); i++) setTimeout(() => {
      if (playing()) scene.burst(innerWidth * (0.15 + Math.random() * 0.7), innerHeight * (0.1 + Math.random() * 0.3), whole ? 30 : 14, whole ? 1.5 : .9)
    }, i * 240)
  }

  function milestones({ level, animalsBefore }: Win) {
    const fresh = newFind(progress.level)
    const steps = level % PRESENT_EVERY || PRESENT_EVERY
    const nextIsle = ISLES.find((isle) => isle.wins > level)
    const visitor = animalsAt(level + PRESENT_EVERY - steps + 1)[animalsBefore]
    const openedIsle = ISLES.find((isle) => isle.wins === level)
    return { fresh, steps, nextIsle, visitor, openedIsle }
  }
  type Milestones = ReturnType<typeof milestones>

  function levelNews({ level, present }: Win, { fresh, steps, nextIsle, visitor }: Milestones): HTMLElement | null {
    if (present) return null
    if (fresh) return h('div', { class: 'arrival' }, picture(findUrl(fresh)), h('p', {}, h('b', { text: 'New find' }), h('span', { text: OBJECTS[fresh]!.name })))
    if (nextIsle && nextIsle.wins - level <= 4) return h('p', { text: `${plural(nextIsle.wins - level, 'more win')} to sail to ${nextIsle.name}` })
    const prize = visitor ? 'a visit from the ' + visitor.name.toLowerCase() : 'a present'
    return h('p', { text: `${plural(PRESENT_EVERY - steps, 'more win')} for ${prize}` })
  }
  function cheerForWin({ level, present, bestStreak }: Win, { fresh, steps, nextIsle, visitor, openedIsle }: Milestones): void {
    const award = awards(progress).find((a) => a.ready && a.count === a.total && !progress.seen.includes('pip:award:' + a.id))
    const { streak } = progress.records
    if (level === 1) cheer('island', 'Look! Your first place is back to life.', 'rose')
    else if (level === 2) cheer('island', 'Pick a place. Both play the same puzzle!', 'home')
    else if (openedIsle) cheer('adventures', `You can sail to ${openedIsle.name}!`, 'chart')
    else if (award) {
      if (progress.settings.tips) progress.seen.push('pip:award:' + award.id)
      cheer('records', `${award.name}! Collect your prize in Daily.`, 'trophy')
    } else if (present) cheer('gifts', 'Open your five-win present!', 'gift')
    else if (visitor && steps === PRESENT_EVERY - 1) cheer('animals', `One win until the ${visitor.name.toLowerCase()} arrives!`, visitor.id)
    else if (streak > bestStreak && (streak === 3 || streak % 10 === 7)) cheer('records', `Best streak yet! ${streak} wins in a row.`, 'trophy')
    else if (nextIsle && nextIsle.wins - level === 2) cheer('adventures', 'Two more wins to unlock a voyage!', 'chart')
    else if (fresh && !progress.seen.includes('pip:finds') && progress.settings.tips) {
      progress.seen.push('pip:finds')
      cheer('finds', 'Collect ten sets to mend this find.', fresh)
    }
  }
  function winCard(win: Win, { animal, arrivals }: ReturnType<typeof arrivalsFor>, go: HTMLElement[], here: () => boolean): void {
    const { whole, season, place, newBest, earned, present, goodies } = win
    const goals = milestones(win)
    const { steps, openedIsle } = goals
    const news = levelNews(win, goals)
    if (openedIsle && go.length > 1) {
      const sail = wideButton(`Sail to ${openedIsle.name}`, 'plain', () => {
        sound.cue('splash')
        visitIsland(openedIsle, { progress, save, cue: stage.cue, changed: () => {
          sail.textContent = 'Read postcard'
          populate()
        } })
      })
      go[0]!.textContent = `Choose a place for level ${progress.level}`
      go.unshift(sail)
    }
    const row = presentSteps(steps, PRESENT_EVERY)
    row.children[steps - 1]!.classList.add('newest')
    cheerForWin(win, goals)
    const decoration = goodies.find((g) => g.kind === 'treat')
    const opened = (): void => {
      if (decoration) cheer('decorating', 'Move your new decoration in Shop.', decoration.treat.id)
      else if (animal) cheer('animals', `Meet the ${animal.name.toLowerCase()} on your island!`, animal.id)
      row.remove()
      const next = wideButton('Continue', 'primary', () => {
        const wish = wishRow(progress)
        details.replaceChildren(...(wish ? [wish] : []))
        next.replaceWith(...go)
        focusOn(go.at(-1)!.querySelector<HTMLElement>('.place-choice') ?? go[0]!)
      })
      details.after(next)
      focusOn(next)
      populate()
      frame()
      if (arrivals[0]) void visit(arrivals.at(-1)!.at, here, () => { if (animal) sound.cue('chirp') })
    }
    const box = present ? crate(goodies, purse, stage, opened, drawPurse) : null
    const details = h('div', { class: 'win-details' },
      h('div', { class: 'win-head' }, h('h2', { text: whole ? season.all : `${place.name}: ${season.place}!` }), h('p', { class: 'earned' }, newBest ? h('small', { class: 'best-label', text: 'New best!' }) : null, coin(), tally(earned, stage))),
      row, box, news, box || go.length > 1 ? null : wishRow(progress))
    const choose = wideButton('Continue', 'primary', () => {
      details.replaceChildren()
      const wish = wishRow(progress)
      if (wish) details.append(wish)
      choose.replaceWith(...go)
      focusOn(go.at(-1)!.querySelector<HTMLElement>('.place-choice'))
    })
    showCard(ending, 'Level finished', calm(), details, ...(box ? [] : go.length > 1 ? [choose] : go))
  }

  return async function celebrate(result) {
    const here = begin()
    // Everything is saved before the show, so closing the page now loses nothing.
    const win = finishLevel(result)
    await save()
    await result.finished
    if (!here()) return
    const { whole, place, thanks, goodies } = win
    const gifts = arrivalsFor(win)
    let fast = false
    const playing = (): boolean => here() && !fast
    reveal(win, playing)
    const skip = h('button', { type: 'button', class: 'skip-show', text: 'Skip' })
    const skipped = new Promise<void>((done) => skip.addEventListener('click', () => { fast = true; done() }, { once: true }))
    if (!calm()) ending.append(skip)
    await Promise.race([pause(whole ? 800 : 450), skipped])
    if (!here()) return
    // Start the two previews while the card is still waiting for the celebration.
    const go = nextPlaces(win)
    fireworks(whole, playing)
    // An islander who waits to say thank you makes the show longer, so it starts earlier.
    const delay = thanks ? 180 : 390
    await Promise.race([pause(whole ? 2200 : delay), skipped])
    if (here() && fast) scene.skipShow()
    skip.remove()
    if (!here()) return
    if (thanks) {
      await thank(thanks, coinsIn(goodies), gifts.arrivals.map((a) => a.sprite), here)
      if (!here()) return
      if (whole) scene.lookAtAll()
      else scene.look(place)
    }
    platform.won(win.level)
    winCard(win, gifts, go, here)
  }
}
