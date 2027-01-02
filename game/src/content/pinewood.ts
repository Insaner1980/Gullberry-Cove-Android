import { shareOf, WORLD } from './island.ts'
import { middleOf, type LandmarkDef } from './landmarks.ts'

export const PINEWOOD_LANDMARKS: readonly LandmarkDef[] = [
  { id: 'landing', name: 'Ferry Landing', place: 0, area: [648, 663, 1196, 875], lights: [[914, 688]], sound: 'bell', words: 'Two rings for the ferry. All aboard!' },
  { id: 'mill', name: 'Mill Creek', place: 1, area: [176, 350, 468, 589], lights: [[268, 482], [330, 479], [435, 481]], sound: 'waterwheel', words: 'The stream sets the wheel spinning.', moves: 'wheel' },
  { id: 'birch', name: 'Birch Bridge', place: 2, area: [344, 572, 566, 679], lights: [], sound: 'hinge', words: 'The last plank still creaks a little.' },
  { id: 'lakeside', name: 'Lakeside Sauna', place: 3, area: [1255, 245, 1441, 380], lights: [[1405, 329]], smoke: [1391, 249], sound: 'sauna', words: 'A wisp of steam drifts out across the lake.' },
  { id: 'nursery', name: 'Forest Nursery', place: 4, area: [210, 170, 552, 331], lights: [[521, 198]], sound: 'can', words: 'Every tall pine started in a pot like this.' },
  { id: 'mail', name: 'Mail House', place: 5, area: [757, 370, 1067, 632], lights: [[813, 529], [856, 465], [976, 524], [1029, 523]], sound: 'postcard', words: 'There’s a map of the lake on the wall.' },
  { id: 'berries', name: 'Berry Clearing', place: 6, area: [1321, 463, 1597, 627], lights: [], sound: 'basket', words: 'Just enough for one more pie.' },
  { id: 'canoe', name: 'Canoe Shed', place: 7, area: [1444, 288, 1622, 409], lights: [], sound: 'oar', words: 'A pair of paddles waits by the door.' },
  { id: 'tower', name: 'Fire Lookout', place: 8, area: [1231, 4, 1356, 148], lights: [[1290, 50]], sound: 'binoculars', words: 'The ferry looks tiny from up here.' },
  { id: 'north', name: 'North Pier', place: 9, area: [793, 151, 935, 265], lights: [[867, 178]], sound: 'north-pier', words: 'The lamp casts a golden path across the lake.' },
]
const sizes = [.24, .17, .12, .105, .17, .16, .15, .1, .105, .11]
export const PINEWOOD_PLACES = PINEWOOD_LANDMARKS.map(({ name, area, place }) => ({
  name, ...shareOf(middleOf(area)), size: sizes[place]!,
  // Keep the feathered edges close to each landmark, especially above the long jetty.
  scaleY: .6 * (area[3] - area[1]) / (WORLD.width * sizes[place]!),
}))
export const OTTO_NOTE = 'I used to hear the mill across the water. Last night I heard it again.'
