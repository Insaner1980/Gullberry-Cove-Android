import { artUrl } from '../art/assets.ts'
import { DECORATIONS, WILDLIFE, type DecorationDef, type SpeciesDef } from './island.ts'
import { CHAPTER } from '../puzzle/levels.ts'

/** The looks of the island. The first ten levels bring it back to life, then a new season spreads over it every ten levels. */
export type Look = 'grey' | 'summer' | 'autumn' | 'winter' | 'spring' | 'night' | 'aurora' | 'heather' | 'sunset' | 'mist'
/** The look that spreads during a chapter, and the one it covers. */
export type Looks = { base: Look; fresh: Look }
export const GREY_URL = artUrl('before-hd.webp')
export const SUMMER_URL = artUrl('now-hd.webp')
export const DYE_URL = artUrl('dye.webp')
/** The pictures that a look is made of. Every season is the summer painting in other colours, see `dye.ts`. */
export function picturesOf(look: Look): readonly string[] {
  if (look === 'grey') return [GREY_URL]
  return look === 'summer' ? [SUMMER_URL] : [SUMMER_URL, DYE_URL]
}
export const LOOK_TEXT: Record<Look, { name: string; place: string; all: string }> = {
  grey: { name: 'Grey days', place: '', all: '' },
  summer: { name: 'Summer', place: 'alive again', all: 'Summer is here!' },
  autumn: { name: 'Autumn', place: 'in autumn colours', all: 'Autumn is here!' },
  winter: { name: 'Winter', place: 'white with snow', all: 'Winter is here!' },
  spring: { name: 'Spring', place: 'in blossom', all: 'Spring is here!' },
  night: { name: 'Midsummer night', place: 'lit for the night', all: 'Midsummer night is here!' },
  aurora: { name: 'Northern lights', place: 'under the northern lights', all: 'The northern lights are here!' },
  heather: { name: 'Heather time', place: 'purple with heather', all: 'The heather is in bloom!' },
  sunset: { name: 'Golden evening', place: 'golden in the evening sun', all: 'A golden evening is here!' },
  mist: { name: 'Misty morning', place: 'soft with mist', all: 'A misty morning is here!' },
}
const YEAR: readonly Look[] = ['autumn', 'winter', 'aurora', 'spring', 'night', 'summer', 'heather', 'sunset', 'mist']

export const chapterOf = (level: number): number => Math.floor((level - 1) / CHAPTER)
export function looksOf(chapter: number): Looks {
  if (chapter === 0) return { base: 'grey', fresh: 'summer' }
  return {
    base: chapter === 1 ? 'summer' : YEAR[(chapter - 2) % YEAR.length]!,
    fresh: YEAR[(chapter - 1) % YEAR.length]!,
  }
}

/** A present waits after every fifth level. The first ones bring an animal. */
export const PRESENT_EVERY = 5
export const animalsAt = (level: number): readonly SpeciesDef[] => WILDLIFE.slice(0, Math.floor((level - 1) / PRESENT_EVERY))

export type Treat = DecorationDef & ({ price: number } | { reward: 'voyage' | 'logbook' })
const CHEAPEST = 120
const PRICE_STEP = 30
export const ISLES = [
  { id: 'rose', name: 'Wild Rose Rock', wins: 10, animal: 'otters', family: 'Otter family', gift: 'rose-arch', at: [538, 790], note: 'Follow the otters past the jetty. A bottle washed up among the roses.' },
  { id: 'falls', name: 'Rainbow Falls', wins: 30, animal: 'pup', family: 'Seal pup', gift: 'lantern-bridge', at: [1248, 765], note: 'A young seal is waiting by the falls. The keeper lost a chart in the spray.' },
  { id: 'star', name: 'Stargazer Isle', wins: 60, animal: 'stag', family: 'White stag', gift: 'fountain', at: [500, 298], note: 'A lantern in the dark, a white stag on the hill. The last pearl lies beneath the stars.' },
] as const
export const VOYAGE_GIFTS: readonly Treat[] = [
  { id: 'rose-arch', name: 'Wild rose arch', size: 62, at: [598, 472], reward: 'voyage' },
  { id: 'lantern-bridge', name: 'Lantern bridge', size: 82, at: [548, 408], reward: 'voyage' },
  { id: 'fountain', name: 'Marble fountain', size: 62, at: [827, 555], reward: 'voyage' },
]
export const HAMMOCK: Treat = { id: 'hammock', name: 'Sailcloth hammock', size: 64, at: [1015, 689], price: 160 }
/** A boat stays in harbour for two levels on each visit. */
export const inPort = (level: number): boolean => level >= 4 && (level - 4) % 7 < 2
export const SHOP: readonly Treat[] = DECORATIONS[0]!.flatMap((_, turn) => DECORATIONS.map((part) => part[turn]!)).map((thing, i) => ({ ...thing, price: CHEAPEST + i * PRICE_STEP }))
/** Collectible miniatures are earned in the logbook and can be moved like other decorations. */
export const MINIATURES: readonly Treat[] = [
  { id: 'rose', name: 'Miniature rose cottage', size: 60, at: [647, 555], reward: 'logbook' },
  { id: 'falls', name: 'Miniature lighthouse', size: 62, at: [1054, 516], reward: 'logbook' },
  { id: 'star', name: 'Miniature observatory', size: 65, at: [856, 238], reward: 'logbook' },
]
export const TREATS = [...SHOP, ...VOYAGE_GIFTS, HAMMOCK, ...MINIATURES]
