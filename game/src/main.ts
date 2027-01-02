import { platform } from '#platform'
import { findUrl, hold, persist, prepareControls, UI_URL } from './art/assets.ts'
import { Sound } from './audio/audio.ts'
import { PEOPLE } from './content/people.ts'
import { COVE, PINEWOOD, route, viewOf, type Island } from './content/archipelago.ts'
import { animalsAt, inPort, ISLES, TREATS } from './content/seasons.ts'
import { keepPaintings } from './island/dye.ts'
import { Scene } from './island/scene.ts'
import { FINDS, withWanted } from './puzzle/levels.ts'
import { browserStore } from './platform/platform.ts'
import { Maker } from './puzzle/maker.ts'
import { adjust } from './save/progress.ts'
import { challengeDay, finishDaily } from './save/records.ts'
import { spotOf } from './save/places.ts'
import { SAVE_KEY, Store } from './save/store.ts'
import { settleWish, toldBy } from './save/wishes.ts'
import { h, rest } from './ui/dom.ts'
import { openGuide } from './ui/handbook.ts'
import { createHome } from './ui/home.ts'
import { icon } from './ui/icons.ts'
import { createPlay, type Result } from './ui/play.ts'
import { createRehearsal } from './ui/rehearsal.ts'
import { applySettings, openSettings } from './ui/settings.ts'
import { coin, showCard, wideButton } from './ui/parts.ts'
import { ask, closeTopSheet, openSheet, sheetEvents, sheetIsOpen } from './ui/sheet.ts'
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
  const root = document.getElementById('game')!
  const load = (): Store => {
    const store = new Store(platform.store)
    store.recoverPending()
    return store
  }
  const store = navigator.locks ? await navigator.locks.request(SAVE_KEY, load) : load()
  const { progress } = store
  const { settings } = progress
  if (store.notice === 'ambiguous') {
    document.getElementById('loading')?.replaceChildren(h('p', { text: 'Your saved island could not be identified. Your game is safe and has not been changed.' }), wideButton('Try again', 'primary', () => location.reload()))
    return
  }
  const first = route(progress)
  fetchEarly(first.island.life, first.island.rotor, first.island.summer, first.base === 'grey' ? first.island.grey : first.island.dye)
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
  // The graphics chip works on these while the rest gets ready.
  const rehearsal = createRehearsal(browserStore)
  rehearsal.begin(progress.level)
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
  const homeButton = h('button', { type: 'button', class: 'round to-home', 'aria-label': 'To the island', onclick: () => void goHome() }, icon('home'))
  const tools = h('div', { class: 'level-tools' }, purse, mute, settingsButton, homeButton)
  const ending = h('div', { class: 'ending-place' })
  const play = createPlay({ root, scene, sound, platform, calm, progress, save, tools, purse, ending, won: (result, daily) => void (daily ? dailyWin(result) : win(result)), lost: again, goHome: () => void goHome(), active: () => syncPause() })
  let nativePause = false
  let suspended = false
  function syncPause(): void {
    root.inert = nativePause || document.hidden
    for (const sheet of document.querySelectorAll('dialog')) sheet.inert = root.inert
    // Sheets pause the board, but their buttons and volume controls still need audio.
    play.reading(root.inert || sheetIsOpen())
    if (root.inert === suspended) return
    suspended = root.inert
    if (suspended) sound.suspend('overlay')
    else sound.release('overlay')
  }
  sheetEvents.changed = syncPause
  platform.ready((paused) => { nativePause = paused; syncPause() })
  window.coveBack = () => {
    if (root.inert || closeTopSheet()) return true
    if (crossing) { void goHome(scene.island); return true }
    if (home.element.classList.contains('scenic')) { home.element.querySelector<HTMLButtonElement>('.island-expand')!.click(); return true }
    if (root.classList.contains('moving-thing')) { touch.leave(); scene.lookAtAll(400); finishShopping(); return true }
    if (root.classList.contains('home') && !home.element.inert) {
      if (!ending.childElementCount) {
        if (scene.island === route(progress).island) return false
        void goHome()
        return true
      }
      ending.replaceChildren()
      home.tips()
      return true
    }
    void goHome()
    return true
  }
  const home = createHome({
    progress, save, ending, purse, calm, scene, play: () => void goOn(), challenge: () => void goOn(true), changed: () => { play.drawPurse(); populate() }, cue: (name) => sound.cue(name),
    place: (treat) => touch.place(treat), travel: (island, shop) => void goHome(island, shop), finishShopping,
  })
  root.append(home.element, ending)
  const touch = createTouch({ root, scene, sound, progress, save, calm, busy: () => home.element.inert || ending.childElementCount > 0 || sheetIsOpen(), changed: () => { home.draw(); play.drawPurse(); populate() }, shop: home.openShop, chart: home.chart, tapped: home.tapped, finishShopping })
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
    const treasure = onIsland && scene.island === route(progress).island && level > 1 && progress.beachLevel !== level
      ? [{ sprite: level % 3 === 0 ? 'message' : 'pearl', at: scene.island.beach, size: 42, moves: 'surface' as const }] : []
    if (scene.island === PINEWOOD) { scene.populate(treasure); return }
    scene.populate([
      ...(onIsland && inPort(level) ? [{ sprite: 'merchant', at: [143, 728] as const, size: 85, moves: 'surface' as const }] : []),
      ...treasure,
      ...(onIsland && level % 9 === 0 ? [{ sprite: 'whale', at: [1495, 755] as const, size: 94, moves: 'surface' as const }] : []),
      ...ISLES.filter((i) => progress.voyages.includes(i.id)).map((i) => ({ sprite: i.animal, at: i.at, size: 50, moves: i.animal === 'stag' ? 'sway' as const : 'surface' as const })),
      ...PEOPLE.filter((p) => progress.told[p.id]).map((p) => ({ sprite: p.id, at: p.at, size: p.size, moves: 'sway' as const })),
      ...PEOPLE.flatMap((p) => toldBy(p, progress.told)).map((s) => ({ sprite: findUrl(s.find, '-after'), at: s.at, size: GIVEN_SIZE, moves: 'still' as const })),
      ...TREATS.filter((t) => progress.treats.includes(t.id)).map((t) => ({ sprite: t.id, at: spotOf(t, progress.spots), size: t.size, moves: 'still' as const })),
      ...animalsAt(progress.level).map((a) => ({ sprite: a.id, at: a.at, size: a.size, moves: a.behaviour })),
    ].filter((r) => !surprises.includes(r.sprite)))
  }
  /** Shows the island as it is before the level that comes next. */
  async function setIsland(island: Island, mine: number): Promise<void> {
    const sprites = progress.level > 1 || progress.treats.length > 0 ? scene.loadSprites() : undefined
    const view = viewOf(progress, island)
    if (scene.island === island || !root.dataset['island']) await Promise.all([scene.load(view), sprites])
    else {
      await sprites
      if (mine !== turn) return
      const stalled = sign('The ferry is waiting for the island picture.')
      stalled.append(wideButton('Go back', 'plain', () => void goHome(scene.island)))
      const timer = setTimeout(() => { if (mine === turn) root.append(stalled) }, 3000)
      try {
        await scene.load(view)
      } catch {
        if (mine !== turn) return
        clearTimeout(timer)
        stalled.remove()
        await new Promise<void>(resolve => {
          let retry = false
          const sheet = openSheet({ title: 'Island unavailable', look: 'note', content: ['The island picture could not be loaded. Your game is unchanged.'],
            actions: [wideButton('Try again', 'primary', () => { retry = true; sheet.close() }), wideButton('Go back', 'plain', () => sheet.close())],
            onClose: () => { if (!retry && mine === turn) void goHome(scene.island); resolve() } })
        })
        if (mine === turn) return setIsland(island, mine)
        return
      } finally { clearTimeout(timer); stalled.remove() }
    }
    if (mine !== turn) return
    scene.restore(island === route(progress).island ? progress.done.map(i => island.places[i]!) : [])
  }
  function nextLevel(): ReturnType<Maker['get']> {
    const { level, losses, ease } = progress
    if (losses === 1) return maker.repeat(level) ?? maker.get(level, ease, 0)
    return maker.get(level, ease, Math.max(0, losses - 1))
  }

  /** Gets the pictures of the next board ready while the player looks at the island. `goOn` tries again what is missing. */
  function warm(): void {
    const { game, wish } = progress
    const level = game ? Promise.resolve(game.pile) : nextLevel().then((next) => wish ? withWanted(next, wish.find) : next)
    void level.then(play.fetchFaces).catch(() => undefined)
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
  let stockingPinewood = false
  async function stockUp(): Promise<void> {
    // The second island comes one level before the crossing, which can be long after everything else.
    const pinewood = !stockingPinewood && progress.level >= progress.pinewoodStart - 1 ? [PINEWOOD.summer, PINEWOOD.grey, PINEWOOD.life, PINEWOOD.dye, PINEWOOD.ferry, PINEWOOD.rotor] : []
    if (pinewood.length) stockingPinewood = true
    if (stocking) return fetchAll(pinewood)
    stocking = true
    const sprites = persist(() => scene.loadSprites())
    await fetchAll([...ISLES.map((i) => `./art/${i.id}.webp`), ...Object.values(UI_URL), ...PEOPLE.map((p) => portraitUrl(p.id)), ...FINDS.map((id) => findUrl(id)), COVE.summer, COVE.dye, COVE.life, COVE.rotor, ...pinewood, ...FINDS.map((id) => findUrl(id, '-after'))])
    await sprites
    performance.mark('pictures-ready')
  }
  /** Keeps the seasons of this chapter for the next start, while the player rests. */
  let putting = false
  async function putAway(): Promise<void> {
    if (putting) return
    putting = true
    try {
      do await rest(); while (suspended || scene.lively)
      const { island, base, fresh } = route(progress)
      if (scene.island === island) await keepPaintings(island, [base, fresh])
      performance.mark('paintings-kept')
    } finally { putting = false }
  }
  async function fetchAll(urls: readonly string[]): Promise<void> {
    const remaining = new Set(urls)
    // Finish each pass before retrying only the pictures that failed.
    await persist(async () => {
      let failure: unknown
      for (const url of remaining) {
        try { await hold(url); remaining.delete(url) } catch (error) { failure = error }
      }
      if (remaining.size) throw failure
    })
  }

  let turn = 0
  /** Settles when the board that was opened last can be played. */
  let dealt: Promise<void> = Promise.resolve()
  let crossing = false
  let shopping = false
  function finishShopping(): void {
    if (shopping) void goHome()
  }
  async function goOn(daily = false, afterWin = false): Promise<void> {
    const mine = ++turn
    shopping = false
    const target = route(progress).island
    crossing = target !== scene.island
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
    if (progress.level >= progress.pinewoodStart - 1) sound.prepareFerry()
    if (crossing) sound.cue('ferry')
    if (crossing && !calm()) {
      const travel = home.crossing(target)
      await new Promise(resolve => setTimeout(resolve, 1250))
      travel.remove()
      if (mine !== turn) return
    }
    await insist(() => play.fetchFaces(level), mine)
    if (mine !== turn) return
    await insist(() => setIsland(target, mine), mine)
    if (mine !== turn) return
    crossing = false
    root.dataset['island'] = target.id
    root.classList.remove('home')
    populate()
    await rehearsal.ready(level.level, scene)
    if (mine !== turn) return
    // Let the opening animation finish before the worker starts scoring future deals.
    dealt = play.start(level, saved, daily)
    void dealt.then(() => {
      if (mine !== turn) return
      void stockUp().then(putAway)
      if (daily) return
      void maker.get(progress.level + 1, adjust(progress.ease, saved?.helped ? 'helped' : 'clean'), 0, true)
      if (progress.losses > 0) void maker.get(progress.level, adjust(progress.ease, 'lost'), progress.losses, true)
      else if (saved) void maker.get(progress.level, progress.ease, 0, true)
    })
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
    play.cheer('records', 'Open Logbook to see your top scores.', 'trophy')
    showCard(ending, 'Daily challenge complete', calm(),
      h('h2', { text: previous && earned > previous ? 'New daily best!' : 'Daily challenge complete!' }),
      h('p', { class: 'earned' }, `${earned} points`),
      prize ? h('p', { class: 'goods' }, coin(), `+${prize} for the first win`) : h('p', { text: `Best for this board: ${progress.daily.best} points` }),
      wideButton('To my island', 'primary', () => void goHome()),
      wideButton(progress.daily.day < challengeDay(progress) ? 'Play today’s board' : 'Play again', 'plain', () => void goOn(true)))
    play.frame()
  }

  async function goHome(island = route(progress).island, shop = false): Promise<void> {
    const mine = ++turn
    const visiting = island !== route(progress).island
    crossing = scene.island !== island
    shopping = shop
    touch.leave()
    document.querySelector('.crossing')?.remove()
    root.querySelector('.waiting')?.remove()
    play.stop()
    home.element.inert = true
    ending.replaceChildren()
    root.classList.add('home')
    root.classList.remove('won')
    play.frame()
    play.drawPurse()
    const looks = viewOf(progress, island)
    await insist(() => setIsland(island, mine), mine)
    if (mine !== turn) return
    crossing = false
    home.element.inert = false
    root.dataset['island'] = scene.island.id
    root.dataset['sky'] = progress.done.length ? looks.fresh : looks.base
    if (progress.level >= progress.pinewoodStart - 1) sound.prepareFerry()
    sound.score(looks.base, 'island', progress.told['hilda'] === 3, island === PINEWOOD)
    home.draw()
    populate()
    scene.onShore(progress.level)
    scene.lookAtAll(1600, progress.place)
    if (shop) { home.openShop(); return }
    if (!visiting) {
      platform.island(progress.level)
      home.offerPresent()
    }
    if (!ending.childElementCount) home.tips()
    setTimeout(() => { if (mine === turn && !root.querySelector('.home-pip.speaking')) touch.hint() }, 1700)
    warm()
    void stockUp().then(putAway)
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
  // Tiles and scenery already handle pointer events. A synthetic click can hit
  // a new button under the finger when the board or a speech bubble changes.
  root.addEventListener('touchstart', event => {
    if (event.target instanceof Element && event.target.closest('.tile, .scene')) event.preventDefault()
  }, { passive: false })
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
    // A new level can take seconds to make, so that begins while the island opens.
    if (!progress.game) void nextLevel()
    await goHome()
    // A short remaining pile may finish before a single worker can score the next deal.
    if (progress.game && progress.game.pile.lying.length <= 12) {
      void maker.get(progress.level + 1, adjust(progress.ease, progress.game.helped ? 'helped' : 'clean'), 0, 'soon')
    }
  }
  // The initial save and the island's tap targets must be ready before the first prompt.
  if (pending) await pending
  const loop = (now: number): void => {
    scene.frame(now, suspended)
    if (!suspended) home.point()
    if (root.classList.contains('raining') !== scene.raining) root.classList.toggle('raining', scene.raining)
    requestAnimationFrame(loop)
  }
  await rehearsal.ready(progress.level, scene)
  // Without the deal the whole board is painted at once. Behind the sign, or the first touch would wait for it.
  if (calm()) await dealt
  rehearsal.ahead(scene, () => progress.level, () => !suspended && !scene.lively)
  loop(performance.now())
  document.getElementById('loading')?.remove()
  void prepareControls().catch(() => { /* CSS uses the original sheet until a crop is ready. */ })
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
