import { createHash } from 'node:crypto'
import { expect, it } from 'vitest'
import { makeLevel, withWanted } from '../../src/puzzle/levels.ts'
import { Pile, seeded } from '../../src/puzzle/rules.ts'
import { adjust, clean, freshProgress, rescuePrice } from '../../src/save/progress.ts'
import { COVE, PINEWOOD, route, viewOf } from '../../src/content/archipelago.ts'
import { finishPlace, placeChoices } from '../../src/save/places.ts'
import { levelPresent } from '../../src/save/presents.ts'

it.each([101, 111, 251])('starts Pinewood once at %i and continues past the tenth chapter', start => {
  const progress = { ...freshProgress(), level: start - 1, pinewoodStart: start, place: 9, done: [0,1,2,3,4,5,6,7,8] }
  const last = route(progress)
  expect(last.island).toBe(COVE)
  for (let local = 1; local <= 102; local++) {
    progress.level++
    finishPlace(progress)
    const active = route(progress)
    expect(active.island).toBe(PINEWOOD)
    expect(active.local).toBe(local)
    expect(viewOf(progress, COVE).base).toBe(last.fresh)
    expect(progress.done.length).toBe((local - 1) % 10)
    if (local === 1) expect(placeChoices(progress)).toEqual([0, 1])
    if (local === 101) expect(active.base).toBe('mist')
  }
})

// Fingerprints captured before adding travel to the Android game.
function play(level: number, place: number) {
  const state = { ...freshProgress(), level, place, ease: .08, losses: 0 }
  const deal = withWanted(makeLevel(state.level, state.ease), 'bell')
  let pile = new Pile(deal)
  const trace = createHash('sha256')
  const record = () => trace.update(JSON.stringify([pile.snapshot(), pile.free().map(t => t.id), pile.rest().map(t => pile.blockers(t).map(b => b.id))]))
  record()
  pile.pick(pile.free()[0]!)
  state.game = { level, sets: deal.tiles.length / 3, landed: 0, helped: false, earned: 0, rescues: 0, pile: pile.snapshot() }
  pile = Pile.restore(clean(state).game!.pile)
  record()
  pile.undo()
  record()
  pile.shuffle(seeded(42))
  record()
  while (!pile.full && !pile.won) {
    pile.pick(pile.free().find(t => !pile.shelf.some(s => s.kind === t.kind)) ?? pile.free()[0]!)
    record()
  }
  expect(pile.full).toBe(true)
  pile.makeRoom(3)
  record()
  state.losses++
  state.ease = adjust(state.ease, 'lost')
  pile = new Pile(deal)
  record()
  trace.update(JSON.stringify([rescuePrice(level, 0), levelPresent(level, []), makeLevel(level + 1, adjust(state.ease, 'clean'))]))
  return trace.digest('hex')
}
it.each([
  [99, 'b993d38c584971cd944c857ab1a3ea9b4a586cef58e985db57d23474abc799b9'],
  [100, '1ef8ee9fbbaad5f29ea9878b0347a3dcb16ec22816c3ca3ff64ea163b74243f5'],
  [101, '4817db5e2141e819072d83143f78e3f743f1794ac7de03e67fefb0323e22bb5f'],
  [103, 'ee862574a4532301a82961e6727e05a6081e7899a7fa8561d9c6497b9d5ccb71'],
  [140, '0202806c01cbb59989c1129795944b7bef0b079a39b353c7b9f27fcbc143536d'],
  [200, '9fa97c12ffe2a7b3b7066945132f435badd953e5fe336090562db53d1f2d1fb6'],
  [201, '008478c60d04a71f0b64043c9027896ac18a9c1f68a2fb170cd691e0620d802b'],
] as const)('keeps the original deals and moves at level %i', (level, expected) => {
  expect(play(level, 0)).toBe(expected)
  if (level === 101) expect(play(level, 1)).toBe(expected)
}, 15000)
