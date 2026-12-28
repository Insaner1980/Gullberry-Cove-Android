/** One part of a call: when it starts, the pitch it slides from and to, and how long it lasts. */
type Slide = readonly [at: number, from: number, to: number, seconds: number]
type Voice = { wave: OscillatorType; level: number; slides: readonly Slide[] }
const again = (times: number, every: number, ...slides: Slide[]): Slide[] =>
  Array.from({ length: times }, (_, i) => slides.map(([at, from, to, seconds]): Slide => [at + i * every, from, to, seconds])).flat()

/** How the animals answer, and the fog horn of the lighthouse. */
export const VOICES: Readonly<Record<string, Voice>> = {
  gull: { wave: 'triangle', level: 0.16, slides: [[0, 1050, 1500, 0.1], [0.1, 1500, 860, 0.26], [0.44, 1450, 840, 0.26], [0.78, 1380, 780, 0.34]] },
  mallard: { wave: 'sawtooth', level: 0.1, slides: [[0, 430, 320, 0.15], [0.21, 410, 310, 0.14], [0.4, 390, 290, 0.18]] },
  bumblebee: { wave: 'sawtooth', level: 0.05, slides: [[0, 175, 215, 0.45], [0.45, 215, 165, 0.6]] },
  admiral: { wave: 'sine', level: 0.05, slides: again(4, 0.11, [0, 1700, 2300, 0.06]) },
  squirrel: { wave: 'square', level: 0.05, slides: again(5, 0.1, [0, 1500, 1050, 0.05]) },
  woodpecker: { wave: 'square', level: 0.09, slides: again(12, 0.055, [0, 330, 190, 0.028]) },
  wagtail: { wave: 'sine', level: 0.08, slides: [[0, 3100, 3700, 0.07], [0.13, 3600, 2900, 0.09]] },
  hedgehog: { wave: 'triangle', level: 0.1, slides: again(4, 0.17, [0, 210, 300, 0.09]) },
  dragonfly: { wave: 'sawtooth', level: 0.035, slides: [[0, 260, 330, 0.25], [0.3, 330, 240, 0.35]] },
  oystercatcher: { wave: 'sine', level: 0.1, slides: again(4, 0.19, [0, 2200, 2800, 0.11]) },
  hare: { wave: 'sine', level: 0.24, slides: again(3, 0.16, [0, 120, 58, 0.09]) },
  seal: { wave: 'sawtooth', level: 0.11, slides: [[0, 250, 170, 0.32], [0.42, 290, 150, 0.5]] },
  swan: { wave: 'triangle', level: 0.14, slides: [[0, 480, 640, 0.2], [0.27, 640, 450, 0.32]] },
  frog: { wave: 'square', level: 0.07, slides: again(3, 0.24, [0, 170, 250, 0.07], [0.08, 230, 150, 0.08]) },
  swallow: { wave: 'sine', level: 0.06, slides: [...again(5, 0.08, [0, 3400, 4200, 0.05]), [0.45, 2900, 2500, 0.2]] },
  fox: { wave: 'sawtooth', level: 0.08, slides: [[0, 620, 1000, 0.09], [0.1, 1000, 560, 0.2], [0.5, 640, 980, 0.08], [0.59, 980, 520, 0.22]] },
  owl: { wave: 'sine', level: 0.16, slides: [[0, 410, 390, 0.4], [0.75, 390, 375, 0.13], [0.95, 405, 370, 0.75]] },
  otter: { wave: 'sine', level: 0.09, slides: again(3, 0.2, [0, 1700, 2400, 0.12]) },
  roedeer: { wave: 'sawtooth', level: 0.1, slides: [[0, 330, 190, 0.24]] },
  puffin: { wave: 'sawtooth', level: 0.08, slides: [[0, 125, 175, 0.45], [0.5, 175, 105, 0.6]] },
  horn: { wave: 'sawtooth', level: 0.13, slides: [[0, 112, 109, 1.3], [0, 168, 163.5, 1.3]] },
}
