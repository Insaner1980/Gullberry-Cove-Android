import { platform } from '#platform'
import { findUrl, hold, LIFE_URL, persist, SAILS_URL, UI_URL } from './art/assets.ts'
import { Sound } from './audio/audio.ts'
import { PEOPLE } from './content/people.ts'
import { animalsAt, chapterOf, inPort, ISLES, DYE_URL, looksOf, picturesOf, SUMMER_URL, TREATS } from './content/seasons.ts'
import { Scene } from './island/scene.ts'
import { FINDS, PLACES, withWanted } from './puzzle/levels.ts'
import { browserStore } from './platform/platform.ts'
import { Maker } from './puzzle/maker.ts'
import { adjust } from './save/progress.ts'
import { challengeDay, finishDaily } from './save/records.ts'
import { spotOf } from './save/places.ts'
import { SAVE_KEY, Store } from './save/store.ts'
import { settleWish, toldBy } from './save/wishes.ts'
import { h } from './ui/dom.ts'
import { openGuide } from './ui/handbook.ts'
import { createHome } from './ui/home.ts'
import { icon } from './ui/icons.ts'
import { createPlay, type Result } from './ui/play.ts'
import { applySettings, openSettings } from './ui/settings.ts'
import { coin, showCard, wideButton } from './ui/parts.ts'
import { ask, closeTopSheet, sheetEvents, sheetIsOpen } from './ui/sheet.ts'
import { createTouch } from './ui/touch.ts'
import { createWin } from './ui/win.ts'
import { portraitUrl } from './ui/wish.ts'
import './ui/tokens.css'
import './ui/base.css'
import './ui/game.css'
import './ui/rewards.css'
import './ui/island.css'
import './ui/guide.css'
import './ui/mobile.css'

/** The mended finds beside the islanders, in pixels of the painting. */
const GIVEN_SIZE = 26

/** How long nothing may happen after a tap, in milliseconds, before a sign tells why. */
const PATIENCE = 400

/** Starts to fetch what every start needs, while other things get ready. If it fails, the place that needs it tries again. */
const fetchEarly = (...urls: readonly string[]): void => { for (const url of urls) hold(url).catch(() => undefined) }

async function boot(): Promise<void> {
  fetchEarly(LIFE_URL, SAILS_URL)
  const root = document.getElementById('game')!
  const load = (): Store => {
    const store = new Store(platform.store)
    store.recoverPending()
    return store
  }
  const store = navigator.locks ? await navigator.locks.request(SAVE_KEY, load) : load()
  const { progress } = store
  const { settings } = progress
  fetchEarly(...Object.values(looksOf(chapterOf(progress.level))).flatMap(picturesOf))
  // Keep the revision check and the write together across windows.
  let pending: Promise<void> | undefined
  const save = async (): Promise<void> => {
    if (!navigator.locks) return store.save()
    pending ??= navigator.locks.request(SAVE_KEY, () => {
      store.save()
      pending = undefined
    }).catch(() => {
      pending = undefined
      note('Could not save your island', 'The game will try again on your next move.')
    })
    await pending
  }
  // Closing or reloading can discard a queued lock request.
  addEventListener('pagehide', () => { if (pending) store.leavePending() })
  const startOver = (): void => {
    const failed = (): void => note('Could not start over', 'Your island has not been erased.')
    const reset = (): void => {
      if (store.reset()) location.reload()
      else if (!sheetIsOpen()) failed()
    }
    if (navigator.locks) void navigator.locks.request(SAVE_KEY, reset).catch(failed)
    else reset()
  }
  applySettings(settings)
  // One who has played before there were wishes gets the first one now.
  if (!progress.wish) settleWish(progress)
  const quiet = matchMedia('(prefers-reduced-motion: reduce)')
  const calm = (): boolean => settings.reduceMotion === 'on' || (settings.reduceMotion === 'auto' && quiet.matches)
  const sound = new Sound(settings)
  const maker = new Maker(browserStore, progress.level)

  const canvas = h('canvas', { class: 'scene', 'aria-hidden': 'true' })
  const life = h('canvas', { class: 'scene life', 'aria-hidden': 'true' })
  root.append(canvas, life)
  const scene = new Scene(canvas, life, calm)

  const purse = h('span', { class: 'purse' })
  const mute = h('button', { type: 'button', class: 'round mute', onclick: () => {
    settings.muted = !settings.muted
    sound.apply()
    void save()
    drawMute()
  } })
  const settingsButton = h('button', { type: 'button', class: 'round to-settings', 'aria-label': 'Settings', onclick: () => openSettings({
    settings, sound, changed: () => {
      void save()
      drawMute()
      if (!settings.tips) { touch.leave(); home.tips() }
    },
    replay: () => {
      settings.tips = true
      progress.seen = progress.seen.filter((s) => !s.startsWith('pip:') && !['island', 'ice', 'lock', 'parcel', 'rope', 'gull', 'tide'].includes(s))
      touch.leave()
      home.tips()
      void save()
      openGuide('basics', { tour: true })
    },
    startOver,
  }) }, icon('settings'))
  const homeButton = h('button', { type: 'button', class: 'round to-home', 'aria-label': 'To the island', onclick: goHome }, icon('home'))
  const tools = h('div', { class: 'level-tools' }, purse, mute, settingsButton, homeButton)
  const ending = h('div', { class: 'ending-place' })
  const play = createPlay({ root, scene, sound, platform, calm, progress, save, tools, purse, ending, won: (result, daily) => void (daily ? dailyWin(result) : win(result)), lost: again, goHome, active: () => syncPause() })
  let nativePause = false
  let suspended = false
  function syncPause(): void {
    root.inert = nativePause || document.hidden
    for (const sheet of document.querySelectorAll('dialog')) sheet.inert = root.inert
    const paused = root.inert || sheetIsOpen()
    play.reading(paused)
    if (paused === suspended) return
    suspended = paused
    if (paused) sound.suspend('overlay')
    else sound.release('overlay')
  }
  sheetEvents.changed = syncPause
  platform.ready((paused) => { nativePause = paused; syncPause() })
  window.coveBack = () => {
    if (root.inert || closeTopSheet()) return true
    if (home.element.classList.contains('scenic')) { home.element.querySelector<HTMLButtonElement>('.island-expand')!.click(); return true }
    if (root.classList.contains('moving-thing')) { touch.leave(); scene.lookAtAll(400); return true }
    if (root.classList.contains('home') && !home.element.inert) {
      if (!ending.childElementCount) return false
      ending.replaceChildren()
      home.tips()
      return true
    }
    void goHome()
    return true
  }
  const home = createHome({
    progress, save, ending, purse, calm, scene, play: () => void goOn(), challenge: () => void goOn(true), changed: () => { play.drawPurse(); populate() }, cue: (name) => sound.cue(name),
    place: (treat) => touch.place(treat),
  })
  root.append(home.element, ending)
  const touch = createTouch({ root, scene, sound, progress, save, calm, busy: () => home.element.inert || ending.childElementCount > 0 || sheetIsOpen(), changed: () => { home.draw(); play.drawPurse(); populate() }, shop: home.openShop, chart: home.chart, tapped: home.tapped })
  const win = createWin({
    progress, save, scene, sound, calm, ending, purse, populate, drawPurse: play.drawPurse, cheer: play.cheer,
    begin: () => { const mine = ++turn; return () => mine === turn }, frame: play.frame, goOn: () => goOn(false, true),
  })

  platform.observe(() => {
    const { status } = platform.state
    if (status === 'owned' && !progress.premiumGift) {
      progress.premiumGift = true
      progress.coins += 500
      play.drawPurse()
      void save()
    }
    scene.setPremium(status === 'owned')
  })

  function drawMute(): void {
    mute.replaceChildren(icon(settings.muted ? 'muted' : 'sound'))
    mute.setAttribute('aria-label', settings.muted ? 'Turn sound on' : 'Turn sound off')
  }
  function populate(surprises: readonly string[] = []): void {
    scene.cottage = progress.cottage
    scene.stories = progress.told
    const onIsland = root.classList.contains('home')
    const { level } = progress
    scene.populate([
      ...(onIsland && inPort(level) ? [{ sprite: 'merchant', at: [143, 728] as const, size: 85, moves: 'surface' as const }] : []),
      ...(onIsland && level > 1 && progress.beachLevel !== level ? [{ sprite: level % 3 === 0 ? 'message' : 'pearl', at: [895, 765] as const, size: 42, moves: 'surface' as const }] : []),
      ...(onIsland && level % 9 === 0 ? [{ sprite: 'whale', at: [1495, 755] as const, size: 94, moves: 'surface' as const }] : []),
      ...ISLES.filter((i) => progress.voyages.includes(i.id)).map((i) => ({ sprite: i.animal, at: i.at, size: 50, moves: i.animal === 'stag' ? 'sway' as const : 'surface' as const })),
      ...PEOPLE.filter((p) => progress.told[p.id]).map((p) => ({ sprite: p.id, at: p.at, size: p.size, moves: 'sway' as const })),
      ...PEOPLE.flatMap((p) => toldBy(p, progress.told)).map((s) => ({ sprite: findUrl(s.find, '-after'), at: s.at, size: GIVEN_SIZE, moves: 'still' as const })),
      ...TREATS.filter((t) => progress.treats.includes(t.id)).map((t) => ({ sprite: t.id, at: spotOf(t, progress.spots), size: t.size, moves: 'still' as const })),
      ...animalsAt(progress.level).map((a) => ({ sprite: a.id, at: a.at, size: a.size, moves: a.behaviour })),
    ].filter((r) => !surprises.includes(r.sprite)))
  }
  /** Shows the island as it is before the level that comes next. */
  async function setIsland(level: number): Promise<void> {
    const chapter = chapterOf(level)
    // Nobody lives on the island before the first win, so a new player need not wait for the animals.
    await Promise.all([scene.load(looksOf(chapter)), level > 1 || progress.treats.length > 0 ? scene.loadSprites() : undefined])
    scene.restore(progress.done.map((i) => PLACES[i]!))
  }
  function nextLevel(): ReturnType<Maker['get']> {
    const { level, losses, ease } = progress
    if (losses === 1) return maker.repeat(level) ?? maker.get(level, ease, 0)
    return maker.get(level, ease, Math.max(0, losses - 1))
  }

  const sign = (text: string): HTMLElement => h('p', { class: 'sign cream waiting', role: 'status', text })
  const waiting = sign('Waiting for pictures. Please check your connection.')
  /** The next level, which is ready as a rule. If not, a sign tells what the player waits for. */
  async function unpack(mine: number, daily: boolean): ReturnType<Maker['get']> {
    const packing = sign('Packing the next box of finds')
    const late = setTimeout(() => { if (mine === turn) root.append(packing) }, PATIENCE)
    try { return await (daily ? maker.daily(progress.daily.day) : nextLevel()) } finally { clearTimeout(late); packing.remove() }
  }
  /** Tries until it works, and tells the player when that takes long. Gives up when the player has gone elsewhere. */
  async function insist(work: () => Promise<unknown>, mine: number): Promise<void> {
    await persist(async () => { if (mine === turn) await work() }, () => { if (mine === turn) root.append(waiting) })
    if (mine === turn) waiting.remove()
  }
  /** Fetches the rest of the pictures one by one, those needed first at the front. It starts when the player can play, so it delays nothing. */
  let stocking = false
  async function stockUp(): Promise<void> {
    if (stocking) return
    stocking = true
    const sprites = persist(() => scene.loadSprites())
    const remaining = new Set([...ISLES.map((i) => `./art/${i.id}.webp`), ...Object.values(UI_URL), ...PEOPLE.map((p) => portraitUrl(p.id)), ...FINDS.map((id) => findUrl(id)), SUMMER_URL, DYE_URL, ...FINDS.map((id) => findUrl(id, '-after'))])
    // Finish each pass before retrying only the pictures that failed.
    await persist(async () => {
      let failure: unknown
      for (const url of remaining) {
        try { await hold(url); remaining.delete(url) } catch (error) { failure = error }
      }
      if (remaining.size) throw failure
    })
    await sprites
    performance.mark('pictures-ready')
  }

  let turn = 0
  async function goOn(daily = false, afterWin = false): Promise<void> {
    const mine = ++turn
    home.element.inert = true
    touch.leave()
    for (const button of ending.querySelectorAll('button')) button.disabled = true
    if (afterWin) {
      await platform.betweenLevels()
      if (turn !== mine) return
    }
    platform.action('board')
    if (daily) {
      const day = challengeDay(progress)
      if (progress.daily.day < day) progress.daily = { day, best: 0, game: null }
    }
    const saved = daily ? progress.daily.game : progress.game
    let level = saved ? { level: saved.level, tiles: saved.pile.tiles, gull: saved.pile.gull, tide: saved.pile.tide, rate: 1 }
      : await unpack(mine, daily)
    if (mine !== turn) return
    ending.replaceChildren()
    if (!saved && !daily && progress.wish) level = withWanted(level, progress.wish.find)
    await insist(() => Promise.all([setIsland(progress.level), play.fetchFaces(level)]), mine)
    if (mine !== turn) return
    root.classList.remove('home')
    populate()
    void play.start(level, saved, daily).then(stockUp)
    if (daily) return
    // The next level, and the pile for another try at this one, are made while this one is played.
    void maker.get(progress.level + 1, adjust(progress.ease, saved?.helped ? 'helped' : 'clean'), 0, true)
    if (progress.losses > 0) void maker.get(progress.level, adjust(progress.ease, 'lost'), progress.losses, true)
    else if (saved) void maker.get(progress.level, progress.ease, 0, true)
  }
  async function dailyWin({ earned, finished }: Result): Promise<void> {
    const mine = ++turn
    const previous = progress.daily.best
    const prize = finishDaily(progress, earned)
    progress.coins += prize
    await save()
    await finished
    if (mine !== turn) return
    sound.cue('win')
    scene.lookAtAll()
    scene.burst(innerWidth / 2, innerHeight / 3, 70, 1)
    play.cheer('records', 'Open Daily to see your top scores.', 'trophy')
    showCard(ending, 'Daily challenge complete', calm(),
      h('h2', { text: previous && earned > previous ? 'New daily best!' : 'Daily challenge complete!' }),
      h('p', { class: 'earned' }, `${earned} points`),
      prize ? h('p', { class: 'goods' }, coin(), `+${prize} for the first win`) : h('p', { text: `Best for this board: ${progress.daily.best} points` }),
      wideButton('To my island', 'primary', goHome),
      wideButton(progress.daily.day < challengeDay(progress) ? 'Play today’s board' : 'Play again', 'plain', () => void goOn(true)))
    play.frame()
  }

  async function goHome(): Promise<void> {
    turn++
    root.querySelector('.waiting')?.remove()
    play.stop()
    home.element.inert = false
    ending.replaceChildren()
    root.classList.add('home')
    root.classList.remove('won')
    play.frame()
    play.drawPurse()
    const looks = looksOf(chapterOf(progress.level))
    root.dataset['sky'] = progress.done.length ? looks.fresh : looks.base
    sound.score(looks.base, 'island', progress.told['hilda'] === 3)
    home.draw()
    const mine = turn
    await insist(() => setIsland(progress.level), mine)
    if (mine !== turn) return
    populate()
    scene.onShore(progress.level)
    scene.lookAtAll()
    platform.island(progress.level)
    home.offerPresent()
    if (!ending.childElementCount) home.tips()
    setTimeout(() => { if (mine === turn && !root.querySelector('.home-pip.speaking')) touch.hint() }, 1700)
    void stockUp()
  }
  /** The first new try is the same pile. After that the piles get easier. */
  function again(daily: boolean): void {
    if (daily) { void goOn(true); return }
    progress.records.streak = progress.records.cleanStreak = 0
    progress.losses++
    progress.ease = adjust(progress.ease, 'lost')
    progress.game = null
    void save()
    void goOn()
  }

  addEventListener('pointerdown', () => sound.unlock(), { capture: true })
  addEventListener('keydown', () => sound.unlock(), { capture: true })
  addEventListener('contextmenu', (event) => event.preventDefault())
  document.addEventListener('visibilitychange', () => {
    syncPause()
    if (!document.hidden) store.behind()
  })

  const note = (title: string, text: string, label = 'All right', run = (): void => undefined): void => { ask(title, text, [{ label, look: 'primary', run }]) }
  const NOT_SAVED = ['Progress can only be saved for this visit', 'This device could not save your island. You can keep playing.'] as const
  store.onVolatile = () => note(...NOT_SAVED)
  store.onBehind = () => note('Continued in another window', 'The newest progress is there.', 'Go on from it here', () => location.reload())

  drawMute()
  play.resize()
  // A new player starts at once. Others come home to their island.
  if (progress.level === 1 && !progress.daily.game) await goOn()
  else {
    if (!progress.game) void nextLevel()
    await goHome()
  }
  // The initial save and the island's tap targets must be ready before the first prompt.
  if (pending) await pending
  const loop = (now: number): void => {
    scene.frame(now)
    home.point()
    if (root.classList.contains('raining') !== scene.raining) root.classList.toggle('raining', scene.raining)
    requestAnimationFrame(loop)
  }
  loop(performance.now())
  document.getElementById('loading')?.remove()
  if (store.notice === 'volatile') note(...NOT_SAVED)
  else if (store.notice === 'restored') note('Your island was restored', 'The latest save was damaged, so an earlier one is in use.')
  else if (store.notice === 'future') note('Saved by a newer version', 'Your island is safe. This visit will not be saved over it.')
}

try {
  await boot()
} catch (error) {
  console.error(error)
  document.getElementById('loading')?.replaceChildren(h('p', { text: 'The island could not be loaded.' }), wideButton('Try again', 'primary', () => location.reload()))
}
