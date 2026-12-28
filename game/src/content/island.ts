/** Things that stand or live on the island. Places are pixels of the painting. */
export const WORLD = { width: 1672, height: 941 } as const
export type Point = readonly [x: number, y: number]
/** A point of the painting as shares of its width and height, as the camera wants it. */
export const shareOf = ([x, y]: Point): { x: number; y: number } => ({ x: x / WORLD.width, y: y / WORLD.height })

/** The edge of dry ground, with the jetty, once around the island. Things from the shop stand inside it. */
const SHORE: readonly Point[] = [
  [95, 455], [130, 400], [150, 340], [215, 325], [300, 318], [330, 260], [420, 235], [560, 235], [640, 200], [755, 175], [870, 165], [1000, 160], [1075, 145], [1190, 158], [1290, 210], [1420, 230],
  [1480, 258], [1555, 318], [1590, 345], [1640, 440], [1630, 465], [1470, 490], [1515, 525], [1440, 580], [1455, 625], [1415, 720], [1340, 740], [1220, 735], [1180, 722], [1060, 735], [1000, 762],
  [985, 800], [890, 835], [760, 835], [690, 780], [600, 755], [510, 715], [480, 715], [330, 800], [275, 810], [270, 780], [380, 690], [290, 690], [190, 690], [150, 620], [200, 560], [65, 520], [45, 470],
]
export function onLand([x, y]: Point): boolean {
  let inside = false
  for (const [i, [ax, ay]] of SHORE.entries()) {
    const [bx, by] = SHORE[(i || SHORE.length) - 1]!
    if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) inside = !inside
  }
  return inside
}

export type SpeciesDef = {
  /** Also its frame in the shared sheet and its voice. */
  id: string; name: string; at: Point; size: number
  behaviour: 'hop' | 'swim' | 'flutter' | 'peek' | 'walk' | 'surface' | 'still'
  returns: string; fact: string
}

/** In the order in which they move in. */
export const WILDLIFE: readonly SpeciesDef[] = [
  { id: 'gull', name: 'Herring gull', at: [285, 748], size: 34, behaviour: 'hop', returns: 'It has a post to stand on again.', fact: 'Herring gulls stamp their feet on grass to bring worms to the surface.' },
  { id: 'mallard', name: 'Mallard', at: [620, 805], size: 30, behaviour: 'swim', returns: 'The quiet water beside the boathouse suits it well.', fact: 'Male mallards have glossy green heads. Females are streaky brown.' },
  { id: 'bumblebee', name: 'Bumblebee', at: [240, 495], size: 15, behaviour: 'flutter', returns: 'The first clover has opened by the shed.', fact: 'Bumblebees shiver their flight muscles to warm up on cold mornings.' },
  { id: 'admiral', name: 'Red admiral', at: [470, 470], size: 17, behaviour: 'flutter', returns: 'There are flowers around the greenhouse again.', fact: 'Red admiral caterpillars feed mainly on stinging nettles.' },
  { id: 'squirrel', name: 'Red squirrel', at: [410, 306], size: 26, behaviour: 'hop', returns: 'The trail through the pines is calm again.', fact: 'Red squirrels eat the seeds from cones and leave the core behind.' },
  { id: 'woodpecker', name: 'Great spotted woodpecker', at: [398, 218], size: 24, behaviour: 'peek', returns: 'The old pines were left standing.', fact: 'Great spotted woodpeckers drum on dead branches to mark their territory.' },
  { id: 'wagtail', name: 'White wagtail', at: [690, 520], size: 20, behaviour: 'walk', returns: 'It likes open paths and company.', fact: 'White wagtails run after insects and keep pumping their long tails.' },
  { id: 'hedgehog', name: 'Hedgehog', at: [850, 330], size: 24, behaviour: 'walk', returns: 'The hedges behind the square have grown thick.', fact: 'An adult hedgehog is covered in several thousand spines.' },
  { id: 'dragonfly', name: 'Dragonfly', at: [560, 470], size: 20, behaviour: 'flutter', returns: 'The stream runs clear again.', fact: 'Young dragonflies live underwater before they grow wings.' },
  { id: 'oystercatcher', name: 'Eurasian oystercatcher', at: [900, 762], size: 26, behaviour: 'walk', returns: 'The beach is quiet in the mornings.', fact: 'Oystercatchers use their long bills to open mussels and cockles.' },
  { id: 'hare', name: 'European hare', at: [905, 262], size: 28, behaviour: 'still', returns: 'The meadow on the hill is long enough to hide in.', fact: 'Hares rest in shallow dips in the grass instead of digging burrows.' },
  { id: 'seal', name: 'Grey seal', at: [1560, 640], size: 40, behaviour: 'surface', returns: 'It comes to look at the light.', fact: 'Grey seals can sleep upright in the water with only the nose showing.' },
  { id: 'swan', name: 'Mute swan', at: [1240, 850], size: 44, behaviour: 'swim', returns: 'The bay is calm enough for a family.', fact: 'Young swans often ride on their parents’ backs to keep warm and safe.' },
  { id: 'frog', name: 'Common frog', at: [578, 352], size: 17, behaviour: 'hop', returns: 'It sits by the waterfall and listens to itself.', fact: 'Frogs can take in oxygen through their skin while they are under water.' },
  { id: 'swallow', name: 'Barn swallow', at: [745, 255], size: 26, behaviour: 'flutter', returns: 'There is a nest under the roof of the red cottage.', fact: 'Barn swallows catch insects in the air and even drink while they fly.' },
  { id: 'fox', name: 'Red fox', at: [748, 645], size: 34, behaviour: 'walk', returns: 'It crosses the path at dusk and pretends not to see you.', fact: 'A red fox can hear small animals that move under the snow.' },
  { id: 'owl', name: 'Tawny owl', at: [302, 212], size: 25, behaviour: 'still', returns: 'The pines are dark and quiet at night again.', fact: 'The call known as twit twoo is often two owls, a female and a male.' },
  { id: 'otter', name: 'Eurasian otter', at: [440, 850], size: 32, behaviour: 'surface', returns: 'Clean water means fish, and fish means otters.', fact: 'Otters close their ears and nostrils when they dive.' },
  { id: 'roedeer', name: 'Roe deer', at: [1192, 292], size: 42, behaviour: 'still', returns: 'It was first seen at the edge of the meadow, early one morning.', fact: 'Roe deer fawns have white spots that hide them in long grass.' },
  { id: 'puffin', name: 'Atlantic puffin', at: [1452, 322], size: 25, behaviour: 'hop', returns: 'It has chosen the best rock below the lighthouse.', fact: 'A puffin can carry many small fish crosswise in its bill at once.' },
]

export type DecorationDef = { id: string; name: string; size: number; at: Point }

/** Six things for each of the eight parts of the island. */
export const DECORATIONS: readonly (readonly DecorationDef[])[] = [
  [
    { id: 'rope-coil', name: 'Rope coil', size: 34, at: [660, 645] },
    { id: 'buoy-garland', name: 'Buoy garland', size: 54, at: [340, 640] },
    { id: 'anchor-planter', name: 'Anchor planter', size: 46, at: [640, 590] },
    { id: 'dock-bench', name: 'Dock bench', size: 46, at: [610, 708] },
    { id: 'model-boat', name: 'Model boat', size: 44, at: [690, 685] },
    { id: 'crate-open', name: 'Crate of treasures', size: 42, at: [398, 738] },
  ],
  [
    { id: 'herb-box', name: 'Herb box', size: 44, at: [225, 510] },
    { id: 'rain-chain', name: 'Rain chain', size: 42, at: [465, 510] },
    { id: 'flower-arch', name: 'Flower arch', size: 58, at: [500, 540] },
    { id: 'potting-table', name: 'Potting table', size: 48, at: [430, 565] },
    { id: 'stepping-stones', name: 'Stepping stones', size: 50, at: [145, 490] },
    { id: 'pump', name: 'Water pump', size: 46, at: [258, 474] },
  ],
  [
    { id: 'log-seat', name: 'Log seat', size: 44, at: [590, 300] },
    { id: 'trail-marker', name: 'Trail marker', size: 42, at: [400, 320] },
    { id: 'fern-cluster', name: 'Fern cluster', size: 44, at: [450, 330] },
    { id: 'carved-owl', name: 'Carved owl', size: 38, at: [640, 230] },
    { id: 'mushroom-patch', name: 'Mushroom patch', size: 38, at: [345, 318] },
    { id: 'timber', name: 'Firewood', size: 36, at: [556, 284] },
  ],
  [
    { id: 'cafe-easel', name: 'Café easel', size: 40, at: [690, 455] },
    { id: 'window-basket', name: 'Window basket', size: 42, at: [720, 575] },
    { id: 'bicycle-stand', name: 'Bicycle stand', size: 44, at: [1010, 470] },
    { id: 'market-parasol', name: 'Market parasol', size: 60, at: [830, 575] },
    { id: 'book-exchange', name: 'Book exchange', size: 46, at: [900, 300] },
    { id: 'tricycle', name: 'Cargo tricycle', size: 50, at: [965, 545] },
  ],
  [
    { id: 'enamel-sign', name: 'Enamel sign', size: 44, at: [1110, 520] },
    { id: 'gear-sculpture', name: 'Gear sculpture', size: 54, at: [1230, 530] },
    { id: 'parts-cabinet', name: 'Parts cabinet', size: 46, at: [1300, 530] },
    { id: 'tool-wall', name: 'Tool wall', size: 50, at: [1390, 505] },
    { id: 'crate-trolley', name: 'Crate trolley', size: 46, at: [1060, 475] },
    { id: 'woodbench', name: 'Carpenter’s bench', size: 50, at: [1555, 468] },
  ],
  [
    { id: 'deck-chair', name: 'Striped deck chair', size: 44, at: [930, 740] },
    { id: 'towel-rail', name: 'Towel rail', size: 44, at: [1050, 725] },
    { id: 'driftwood-mobile', name: 'Driftwood mobile', size: 46, at: [880, 700] },
    { id: 'dune-grass', name: 'Dune grass', size: 42, at: [1130, 725] },
    { id: 'wooden-bucket', name: 'Wooden bucket', size: 34, at: [1300, 680] },
    { id: 'rack', name: 'Beach larder', size: 46, at: [1208, 722] },
  ],
  [
    { id: 'weather-vane', name: 'Weather vane', size: 50, at: [960, 230] },
    { id: 'wildflower-bed', name: 'Wildflower bed', size: 48, at: [920, 180] },
    { id: 'picnic-blanket', name: 'Picnic blanket', size: 50, at: [1010, 170] },
    { id: 'stone-wall', name: 'Stone wall', size: 54, at: [860, 215] },
    { id: 'wooden-kite', name: 'Wooden kite', size: 50, at: [1060, 210] },
    { id: 'sewing', name: 'Sailmaker’s machine', size: 46, at: [765, 212] },
  ],
  [
    { id: 'spyglass', name: 'Spyglass', size: 42, at: [1290, 260] },
    { id: 'chart-table', name: 'Chart table', size: 46, at: [1440, 250] },
    { id: 'ship-bell', name: 'Ship bell', size: 42, at: [1250, 250] },
    { id: 'signal-pennants', name: 'Signal pennants', size: 60, at: [1390, 265] },
    { id: 'compass-rose', name: 'Compass rose', size: 46, at: [1480, 290] },
    { id: 'repairbench', name: 'Keeper’s desk', size: 50, at: [1325, 318] },
  ],
]
