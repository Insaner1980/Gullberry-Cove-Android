import { artUrl, LIFE_URL, SAILS_URL } from '../art/assets.ts'
import { PLACES } from '../puzzle/levels.ts'
import type { Progress } from '../save/progress.ts'
import { LANDMARKS } from './landmarks.ts'
import { PINEWOOD_LANDMARKS, PINEWOOD_PLACES } from './pinewood.ts'
import { chapterOf, DYE_URL, GREY_URL, looksOf, SUMMER_URL, type Looks } from './seasons.ts'

export const COVE = {
  id: 'cove', name: 'Gullberry Cove', places: PLACES, landmarks: LANDMARKS,
  chart: artUrl('cove-chart.webp'), grey: GREY_URL, summer: SUMMER_URL, dye: DYE_URL, life: LIFE_URL, rotor: SAILS_URL,
  sail: [934, 919], beach: [895, 765],
} as const
const pine = (path: string) => artUrl('pinewood/' + path + '.webp')
export const PINEWOOD = {
  id: 'pinewood', name: 'Pinewood Island', places: PINEWOOD_PLACES, landmarks: PINEWOOD_LANDMARKS,
  grey: pine('before'), summer: pine('summer'), dye: pine('dye'), life: pine('life'), rotor: pine('wheel'),
  ferry: pine('ferry'), chart: pine('chart'), sail: [625, 929], beach: [770, 740],
} as const
export type Island = typeof COVE | typeof PINEWOOD
export type Scenery = Looks & { island: Island }
type Route = Pick<Progress, 'level' | 'pinewoodStart'>
export function route({ level, pinewoodStart }: Route) {
  const island = level >= pinewoodStart ? PINEWOOD : COVE
  const local = island === COVE ? level : level - pinewoodStart + 1
  return { island, local, ...looksOf(chapterOf(local)) }
}
export function viewOf(progress: Route, island: Island) {
  const active = route(progress)
  if (active.island === island) return active
  const local = progress.pinewoodStart
  const fresh = looksOf(chapterOf(local - 1)).fresh
  return { island: COVE, local, base: fresh, fresh }
}
