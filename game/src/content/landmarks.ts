import type { Point } from './island.ts'

/** A building that answers a tap. Everything is measured in pixels of the painting. */
export type LandmarkDef = {
  id: string; name: string
  /** The place in `PLACES` whose change also changes this building. */
  place: number
  /** Left, top, right and bottom of the area that can be tapped. */
  area: readonly [number, number, number, number]
  /** Windows and lamps that light up, and the chimney that smokes. */
  lights: readonly Point[]; smoke?: Point
  /** The find whose sound it makes, or a voice of its own. */
  sound: string
  /** What is heard or seen there. */
  words: string
  moves?: 'sails' | 'beam' | 'wheel'
}

export const LANDMARKS: readonly LandmarkDef[] = [
  { id: 'boathouse', name: 'Boathouse', place: 0, area: [370, 515, 625, 700], lights: [[444, 590], [592, 618]], sound: 'hinge', words: 'It smells of tar in here, and of new boats.' },
  { id: 'sauna', name: 'Sauna', place: 1, area: [1090, 560, 1262, 700], lights: [[1228, 642]], smoke: [1175, 566], sound: 'pail', words: 'Ssss! Somebody threw water on the stones.' },
  { id: 'hut', name: 'Bathing hut', place: 1, area: [945, 598, 1030, 712], lights: [], sound: 'shutter', words: 'Occupied! Just a moment, please.' },
  { id: 'greenhouse', name: 'Greenhouse', place: 2, area: [145, 320, 460, 450], lights: [[248, 373], [184, 408], [325, 405], [372, 415]], sound: 'claypot', words: 'Warm, green and full of tomatoes to be.' },
  { id: 'cafe', name: 'Café', place: 3, area: [770, 345, 1000, 520], lights: [[842, 415], [816, 462], [880, 470], [929, 460], [963, 440]], smoke: [907, 346], sound: 'teacup', words: 'Cinnamon buns, still warm.' },
  { id: 'camp', name: 'Pine camp', place: 4, area: [420, 195, 552, 298], lights: [[511, 248]], sound: 'lamp', words: 'Ghost stories start when the lamp is lit.' },
  { id: 'cottage', name: 'Red cottage', place: 5, area: [625, 258, 820, 392], lights: [[663, 312], [664, 352], [718, 350], [788, 346]], smoke: [703, 265], sound: 'cuckoo', words: 'Come in, come in! Mind the cat.' },
  { id: 'green', name: 'Green cottage', place: 6, area: [930, 230, 1160, 395], lights: [[967, 286], [967, 320], [1018, 316], [1076, 314]], smoke: [1030, 233], sound: 'scales', words: 'Apples, flowers and the news of the day.' },
  { id: 'workshop', name: 'Workshop', place: 7, area: [1110, 322, 1355, 502], lights: [[1173, 399], [1180, 455], [1262, 455], [1326, 440]], smoke: [1290, 328], sound: 'grinder', words: 'Nothing is thrown away here. Nothing.' },
  { id: 'storehouse', name: 'Storehouse', place: 7, area: [1355, 330, 1590, 466], lights: [[1436, 403], [1494, 392], [1552, 382]], sound: 'crate', words: 'Enough pumpkins for the whole winter.' },
  { id: 'windmill', name: 'Windmill', place: 8, area: [745, 15, 890, 195], lights: [[817, 152]], sound: 'sail', words: 'Whoosh! Hold on to your hat.', moves: 'sails' },
  { id: 'lookout', name: 'Lookout', place: 9, area: [1068, 48, 1192, 166], lights: [], sound: 'binoculars', words: 'On a clear day you can see the mainland.' },
  { id: 'lighthouse', name: 'Lighthouse', place: 9, area: [1322, 55, 1408, 252], lights: [[1362, 105]], sound: 'horn', words: 'Its light can be seen from very far away.', moves: 'beam' },
]
export const middleOf = ([left, top, right, bottom]: LandmarkDef['area']): Point => [(left + right) / 2, (top + bottom) / 2]
export function landmarkAt([x, y]: Point, landmarks = LANDMARKS): LandmarkDef | undefined {
  const hits = landmarks.filter(({ area: [left, top, right, bottom] }) => x >= left && x <= right && y >= top && y <= bottom)
  if (hits.length < 2) return hits[0]
  const distance = ({ area }: LandmarkDef): number => {
    const [cx, cy] = middleOf(area)
    return Math.hypot(x - cx, y - cy)
  }
  return hits.reduce((a, b) => distance(a) <= distance(b) ? a : b)
}
