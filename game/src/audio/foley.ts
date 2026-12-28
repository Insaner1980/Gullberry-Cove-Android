/**
 * The sound of each find, worked out sample by sample from how the thing behaves:
 * hard things ring with their own modes, paper crackles in many tiny snaps, cloth only brushes the air.
 * Pure functions, so tests and tools can render the same sounds without a browser.
 */

import { seeded, type Random } from '../puzzle/rules.ts'

/** One ringing mode: frequency in hertz, level, and the time in seconds in which it fades to a third. */
type Mode = readonly [frequency: number, level: number, fade: number]

class Tape {
  readonly data: Float32Array
  private readonly rate: number
  readonly random: Random
  constructor(seconds: number, rate: number, seed: number) {
    this.data = new Float32Array(Math.ceil(seconds * rate))
    this.rate = rate
    this.random = seeded(seed)
  }

  /** A struck body. The knock itself is a very short burst of noise. */
  hit(at: number, modes: readonly Mode[], level = 1, knock = 0.25): this {
    const start = Math.floor(at * this.rate)
    for (const [frequency, amount, fade] of modes) {
      // A turning, shrinking pointer gives the fading sine without a sine for every sample.
      const step = (2 * Math.PI * frequency) / this.rate
      const shrink = Math.exp(-1 / (fade * this.rate))
      const cos = Math.cos(step) * shrink, sin = Math.sin(step) * shrink
      const phase = this.random() * 0.6
      let x = Math.cos(phase) * amount * level, y = Math.sin(phase) * amount * level
      const rise = 0.0006 * this.rate
      const end = Math.min(this.data.length, start + Math.ceil(fade * 7 * this.rate))
      for (let i = start; i < end; i++) {
        this.data[i]! += y * Math.min(1, (i - start) / rise)
        const next = x * cos - y * sin
        y = x * sin + y * cos
        x = next
      }
    }
    return knock > 0 ? this.air(at, 0.004, 1800, 1.2, level * knock, 0.0004) : this
  }

  /** Noise around one frequency. `width` is the bandwidth relative to it, `rise` the attack in seconds. */
  air(at: number, fade: number, frequency: number, width: number, level: number, rise: number, slide = 1): this {
    const start = Math.floor(at * this.rate)
    const end = Math.min(this.data.length, start + Math.ceil((rise + fade * 6) * this.rate))
    let low = 0, band = 0
    const damp = Math.min(1.6, width)
    const shrink = Math.exp(-1 / (fade * this.rate))
    let f = 0, falling = 1
    for (let i = start; i < end; i++) {
      const t = (i - start) / this.rate
      if ((i - start) % 64 === 0) f = 2 * Math.sin(Math.PI * Math.min(0.16, (frequency * slide ** Math.min(1, t / (rise + fade * 3))) / this.rate))
      const high = this.random() * 2 - 1 - low - damp * band
      band += f * high
      low += f * band
      if (t >= rise) falling *= shrink
      this.data[i]! += band * level * (t < rise ? t / rise : falling)
    }
    return this
  }

  /** Many tiny snaps, a few loud and most quiet, as when something creases. `bunch` above 1 gathers them at the start. */
  crackle(at: number, span: number, snaps: number, low: number, high: number, level: number, bunch = 1.4): this {
    for (let n = 0; n < snaps; n++) {
      const when = at + span * this.random() ** bunch
      const loud = 0.12 + this.random() ** 4
      this.air(when, 0.0012 + this.random() * 0.005, low * (high / low) ** this.random(), 0.9, level * loud, 0.0003)
    }
    return this
  }

  /** A voice that is blown or bowed: many even overtones, swelling in and out. `slide` bends the pitch over its length. */
  reed(at: number, seconds: number, frequency: number, level: number, slide = 1): this { return this.voice(at, seconds, frequency, level, slide, [1, 0.62, 0.44, 0.3, 0.2, 0.13, 0.08]) }
  /** A wooden whistle: almost a pure tone, with breath in it. */
  pipe(at: number, seconds: number, frequency: number, level: number): this { return this.voice(at, seconds, frequency, level, 0.985, [1, 0.08, 0.12]).air(at, seconds / 5, frequency * 2, 1.2, level * 0.12, 0.03) }
  private voice(at: number, seconds: number, frequency: number, level: number, slide: number, overtones: readonly number[]): this {
    const start = Math.floor(at * this.rate)
    const length = Math.min(this.data.length - start, Math.floor(seconds * this.rate))
    let phase = 0
    for (let i = 0; i < length; i++) {
      const t = i / length
      const shape = Math.min(1, t * 9, (1 - t) * 5)
      phase += (2 * Math.PI * frequency * slide ** t * (1 + 0.004 * Math.sin((i / this.rate) * 36))) / this.rate
      let sum = 0
      for (let n = 0; n < overtones.length; n++) sum += Math.sin(phase * (n + 1)) * overtones[n]!
      this.data[start + i]! += sum * level * shape
    }
    return this
  }

  /** Two surfaces that stick and slip. */
  creak(at: number, seconds: number, from: number, to: number, level: number): this {
    const start = Math.floor(at * this.rate)
    const length = Math.floor(seconds * this.rate)
    let phase = 0, low = 0, band = 0, wobble = 0
    for (let i = 0; i < length && start + i < this.data.length; i++) {
      const t = i / length
      wobble += (this.random() - 0.5 - wobble) * 0.002
      phase += ((from + (to - from) * t) * (1 + wobble * 6)) / this.rate
      const saw = 2 * (phase % 1) - 1
      const high = saw - low - 0.35 * band
      const f = 2 * Math.sin((Math.PI * (1500 + 700 * t)) / this.rate)
      band += f * high
      low += f * band
      this.data[start + i]! += band * level * Math.sin(Math.PI * t) ** 0.7
    }
    return this
  }
}

const scale = (modes: readonly Mode[], pitch: number, fade = 1): Mode[] => modes.map(([f, l, d]) => [f * pitch, l, d * fade])

// Bodies. The uneven ratios between modes are what makes each material recognizable.
const WOOD: readonly Mode[] = [[210, 1, 0.035], [388, 0.6, 0.028], [655, 0.4, 0.02], [1040, 0.25, 0.012]]
const GLASS: readonly Mode[] = [[2180, 1, 0.16], [3340, 0.55, 0.12], [5230, 0.5, 0.08], [7410, 0.22, 0.05]]
const SHEET: readonly Mode[] = [[410, 0.7, 0.12], [705, 0.6, 0.16], [1130, 0.55, 0.13], [1790, 0.45, 0.1], [2650, 0.35, 0.07], [4010, 0.2, 0.04]]
const BRASS: readonly Mode[] = [[1240, 1, 0.55], [1262, 0.4, 0.5], [2510, 0.55, 0.4], [3720, 0.45, 0.28], [5480, 0.25, 0.16]]
const CHINA: readonly Mode[] = [[1480, 1, 0.075], [2390, 0.7, 0.06], [3980, 0.45, 0.04], [5900, 0.2, 0.02]]
const CLAY: readonly Mode[] = [[520, 1, 0.05], [905, 0.7, 0.04], [1510, 0.4, 0.028], [2470, 0.2, 0.015]]
const PLASTIC: readonly Mode[] = [[310, 1, 0.03], [610, 0.55, 0.024], [1180, 0.3, 0.014]]
const CASE: readonly Mode[] = [[260, 0.9, 0.024], [760, 0.4, 0.014], [1900, 0.2, 0.008]]

type Recipe = { seconds: number; loud: number; play: (t: Tape) => unknown }
const recipe = (seconds: number, loud: number, play: (t: Tape) => unknown): Recipe => ({ seconds, loud, play })

const knock = (pitch: number, second = 0.075): Recipe => recipe(0.5, 0.8, (t) => t.hit(0, scale(WOOD, pitch)).hit(second, scale(WOOD, pitch * 1.07), 0.45))
const clink = (pitch: number, fade = 1): Recipe => recipe(1.1, 0.62, (t) => t.hit(0, scale(GLASS, pitch, fade), 1, 0.12).hit(0.082, scale(GLASS, pitch * 1.13, fade * 0.8), 0.5, 0.08))
const china = (pitch: number, fade = 1): Recipe => recipe(0.6, 0.68, (t) => t.hit(0, scale(CHINA, pitch, fade)).hit(0.055, scale(CHINA, pitch * 1.09, fade), 0.4))
const tap = (pitch: number, fade = 1): Recipe => recipe(0.45, 0.78, (t) => t.hit(0, scale(PLASTIC, pitch, fade)).hit(0.07, scale(PLASTIC, pitch * 1.1, fade), 0.4))
const crumple = (snaps: number, low: number, high: number, span: number): Recipe => recipe(span + 0.12, 0.72, (t) => t.crackle(0, span * 0.55, snaps, low, high, 1).crackle(span * 0.45, span * 0.5, Math.round(snaps * 0.6), low, high, 0.6).air(0, span * 0.3, 3600, 1.5, 0.1, 0.03))
const cloth = (pitch: number): Recipe => recipe(0.5, 0.6, (t) => t.air(0, 0.05, 1000 * pitch, 1.5, 0.45, 0.05, 0.5).air(0.13, 0.035, 230 * pitch, 1.2, 1.4, 0.004))

/** One sound for each find in `content/objects.ts`. */
const FOLEY = {
  // Timber
  chair: recipe(0.55, 0.8, (t) => t.hit(0, scale(WOOD, 1.1)).hit(0.05, scale(WOOD, 1.35), 0.6).hit(0.13, scale(WOOD, 1.2), 0.35)),
  crate: recipe(0.6, 0.82, (t) => t.hit(0, scale(WOOD, 0.85, 1.3)).hit(0.045, scale(WOOD, 1.25), 0.5).hit(0.09, scale(WOOD, 1.05), 0.55).hit(0.16, scale(WOOD, 1.4), 0.25)),
  oar: knock(0.78, 0.16), frame: knock(1.7, 0.06), stool: knock(0.95, 0.09),
  shutter: recipe(0.6, 0.78, (t) => { for (let i = 0; i < 7; i++) t.hit(i * 0.034, scale(WOOD, 1.7 + i * 0.05, 0.7), 0.75 - i * 0.07, 0.4) }),
  birdhouse: knock(1.4, 0.12),
  drawer: recipe(0.7, 0.76, (t) => t.air(0, 0.09, 520, 1.1, 0.7, 0.06, 1.5).hit(0.27, scale(WOOD, 0.9, 1.2))),
  // Metal
  can: recipe(0.95, 0.66, (t) => { t.hit(0, scale(SHEET, 1.25)); for (let i = 0; i < 4; i++) t.hit(0.17 + i * 0.075 + t.random() * 0.03, [[520 + t.random() * 700, 0.5, 0.025]], 0.4, 0) }),
  bicycle: recipe(1.1, 0.5, (t) => { for (const start of [0, 0.32]) for (let i = 0; i < 9; i++) t.hit(start + i * 0.024, scale(BRASS, 1.95, 0.35), 0.4, 0.08) }),
  pail: recipe(1.1, 0.72, (t) => t.hit(0, scale(SHEET, 0.85, 1.6)).hit(0.13, scale(SHEET, 2.1, 0.5), 0.35).hit(0.2, scale(SHEET, 2.3, 0.4), 0.22)),
  bell: recipe(1.9, 0.6, (t) => t.hit(0, BRASS, 1, 0.1).hit(0.24, BRASS, 0.6, 0.06)),
  saucepan: recipe(1.1, 0.68, (t) => t.hit(0, [[640, 0.9, 0.24], [1015, 0.5, 0.2], [1720, 0.5, 0.15], [2960, 0.3, 0.08]])),
  rake: recipe(0.8, 0.6, (t) => { for (let i = 0; i < 6; i++) t.hit(i * 0.028, [[1900 + i * 210, 0.6, 0.06], [3900 + i * 260, 0.3, 0.03]], 0.8 - i * 0.08, 0.15) }),
  hinge: recipe(0.75, 0.55, (t) => t.creak(0, 0.42, 270, 560, 1).hit(0.47, scale(SHEET, 1.9, 0.4), 0.7)),
  biscuit: recipe(0.7, 0.7, (t) => t.hit(0, scale(SHEET, 1.6, 0.55)).hit(0.09, scale(SHEET, 1.75, 0.45), 0.6)),
  // Glass
  bottle: clink(1), jar: clink(0.8, 0.6), vase: clink(0.9, 1.35), globe: clink(1.25, 0.9),
  pane: recipe(0.9, 0.58, (t) => { for (let i = 0; i < 4; i++) t.hit(i * 0.05 + t.random() * 0.02, scale(GLASS, 1.2 + t.random() * 0.5, 0.45), 0.9 - i * 0.18, 0.12) }),
  float: clink(0.62, 1.1), mirror: clink(1.45, 0.45),
  // Textiles
  sweater: cloth(0.8),
  sail: recipe(0.75, 0.68, (t) => { for (let i = 0; i < 4; i++) t.air(i * 0.095, 0.022, 420 + i * 60, 1.2, 1 - i * 0.18, 0.006).air(i * 0.095, 0.016, 2100, 1.3, 0.3 - i * 0.05, 0.004) }),
  scarf: cloth(1.25),
  bag: recipe(0.55, 0.64, (t) => t.air(0, 0.05, 1000, 1.4, 0.6, 0.03, 0.6).air(0.12, 0.04, 200, 1.2, 1.5, 0.004).crackle(0, 0.2, 16, 700, 2200, 0.3)),
  blanket: cloth(0.6),
  curtain: recipe(0.7, 0.58, (t) => {
    for (let i = 0; i < 7; i++) t.hit(i * 0.036, [[3100 + t.random() * 900, 0.4, 0.02]], 0.5, 0.1)
    t.air(0.05, 0.09, 1300, 1.5, 0.5, 0.08, 0.6)
  }),
  hat: recipe(0.5, 0.6, (t) => t.crackle(0, 0.26, 42, 1300, 4200, 0.7).air(0.02, 0.05, 1700, 1.4, 0.25, 0.03)),
  mittens: recipe(0.5, 0.62, (t) => t.air(0, 0.03, 260, 1.1, 1.2, 0.004).air(0.13, 0.03, 300, 1.1, 0.9, 0.004)),
  // Paper
  box: recipe(0.65, 0.78, (t) => t.air(0, 0.03, 190, 1, 1.6, 0.003).crackle(0.02, 0.36, 44, 420, 2100, 1).air(0.2, 0.03, 260, 1, 0.9, 0.004)),
  newspaper: crumple(120, 1500, 7000, 0.62), map: crumple(60, 2000, 8000, 0.5),
  notebook: recipe(0.6, 0.66, (t) => {
    for (let i = 0; i < 9; i++) t.air(i * 0.03, 0.006, 2900 + i * 130, 1.2, 0.7, 0.003)
    t.air(0.33, 0.026, 240, 1, 1.3, 0.003)
  }),
  tube: recipe(0.5, 0.74, (t) => t.hit(0, [[255, 1, 0.05], [520, 0.5, 0.035], [785, 0.3, 0.025]], 1, 0.5).hit(0.11, [[262, 1, 0.05], [534, 0.5, 0.03]], 0.45, 0.4)),
  postcard: recipe(0.35, 0.6, (t) => t.air(0, 0.03, 3300, 1.4, 0.5, 0.02, 0.7).air(0.12, 0.007, 1900, 1.1, 1, 0.0006)),
  paperbag: crumple(90, 900, 4600, 0.56),
  // Plastic
  pot: tap(1.1), tub: tap(0.8, 1.4), spade: tap(1.5),
  toyboat: recipe(0.75, 0.7, (t) => { t.hit(0, scale(PLASTIC, 1.6)); for (let i = 0; i < 5; i++) t.hit(0.12 + i * 0.07, [[430 + t.random() * 520, 0.6, 0.03]], 0.6 - i * 0.08, 0) }),
  comb: recipe(0.5, 0.6, (t) => { for (let i = 0; i < 20; i++) t.hit(i * 0.0135, [[1500 + i * 95, 0.7, 0.006]], 0.7, 0.3) }),
  barrel: recipe(0.9, 0.85, (t) => t.hit(0, [[92, 1, 0.13], [148, 0.7, 0.1], [233, 0.45, 0.06], [390, 0.25, 0.03]], 1, 0.3).hit(0.19, [[96, 1, 0.1], [155, 0.6, 0.07]], 0.4, 0.15)),
  basket: recipe(0.55, 0.62, (t) => { t.creak(0, 0.16, 190, 260, 0.4); t.hit(0.15, scale(PLASTIC, 1.25)).hit(0.2, scale(PLASTIC, 1.5), 0.5) }),
  // Ceramics
  teacup: china(1.15), claypot: recipe(0.55, 0.78, (t) => t.hit(0, CLAY).hit(0.07, scale(CLAY, 1.1), 0.4)), tile: china(1.4, 0.5),
  plate: recipe(1, 0.62, (t) => { for (let i = 0; i < 9; i++) t.hit(0.42 * (1 - 0.78 ** i), scale(CHINA, 0.92, 1.1), 0.9 * 0.8 ** i, 0.15) }),
  jug: china(0.72, 1.3), rooftile: recipe(0.5, 0.8, (t) => t.hit(0, scale(CLAY, 1.35, 0.7)).hit(0.06, scale(CLAY, 1.6, 0.6), 0.6)), bowl: china(0.85, 2.2),
  // Components
  radio: recipe(1, 0.56, (t) => t.hit(0, CASE, 0.8, 0.5).air(0.05, 0.13, 2600, 1.5, 0.45, 0.03, 0.5).creak(0.12, 0.3, 620, 1050, 0.1).hit(0.52, [[880, 0.4, 0.09], [1320, 0.2, 0.07]], 0.8, 0)),
  battery: recipe(0.45, 0.8, (t) => t.hit(0, [[340, 1, 0.022], [910, 0.6, 0.02], [2100, 0.3, 0.014]]).hit(0.1, [[360, 1, 0.018], [960, 0.5, 0.014]], 0.4)),
  lamp: recipe(0.7, 0.64, (t) => t.hit(0, scale(SHEET, 1.8, 0.4), 0.7).hit(0.2, CASE, 0.6, 1.2).hit(0.225, CASE, 0.4, 0.9)),
  clock: recipe(1.3, 0.55, (t) => {
    for (let i = 0; i < 4; i++) t.hit(i * 0.13, [[i % 2 ? 2100 : 2700, 0.6, 0.008]], 0.8, 0.9)
    for (let i = 0; i < 12; i++) t.hit(0.55 + i * 0.034, scale(BRASS, 1.7, 0.3), 0.4, 0.05)
  }),
  camera: recipe(0.5, 0.7, (t) => t.hit(0, CASE, 0.8, 1.2).air(0.03, 0.02, 3800, 1.3, 0.4, 0.01).hit(0.11, CASE, 0.9, 1.4)),
  torch: recipe(0.5, 0.66, (t) => t.hit(0, scale(SHEET, 1.5, 0.35), 0.7).hit(0.16, CASE, 0.6, 1.5)),
  generator: recipe(0.95, 0.64, (t) => {
    for (let i = 0; i < 16; i++) t.hit(0.62 * (i / 16) ** 0.8, [[1150 + (i % 3) * 170, 0.5, 0.012], [420, 0.5, 0.014]], 0.8, 0.7)
    t.air(0.1, 0.18, 340, 0.8, 0.3, 0.2, 1.5)
  }),
  fan: recipe(1, 0.56, (t) => { t.hit(0, CASE, 0.5, 0.9); for (let i = 0; i < 17; i++) t.air(0.06 + i * 0.045, 0.012, 560 + i * 12, 1.1, 0.6 * Math.sin(Math.PI * (i + 1) / 18), 0.012) }),
  // Things with a voice of their own
  kettle: recipe(1.25, 0.5, (t) => t.hit(0, scale(SHEET, 1.1, 0.5), 0.6).air(0.12, 0.13, 1900, 0.12, 0.5, 0.3, 1.35).air(0.12, 0.13, 5200, 1.4, 0.16, 0.25)),
  umbrella: recipe(0.7, 0.66, (t) => t.hit(0, CASE, 0.6, 1.1).air(0.04, 0.05, 700, 1.3, 0.8, 0.07, 1.8).air(0.17, 0.028, 300, 1, 1.5, 0.003).hit(0.2, scale(SHEET, 2.2, 0.3), 0.25)),
  accordion: recipe(1.1, 0.5, (t) => { for (const [f, l] of [[293.7, 0.5], [295.4, 0.4], [440, 0.4], [442, 0.3], [587.3, 0.3]] as const) t.reed(0, 0.85, f, l) }),
  boots: recipe(0.55, 0.74, (t) => t.hit(0, [[128, 1, 0.045], [205, 0.6, 0.03]], 1, 0.5).creak(0.05, 0.12, 330, 240, 0.25).hit(0.17, [[137, 1, 0.045], [221, 0.6, 0.03]], 0.8, 0.5)),
  sled: recipe(0.95, 0.6, (t) => t.hit(0, scale(WOOD, 1.2), 0.7).air(0.08, 0.13, 3100, 1.4, 0.6, 0.16, 0.55).crackle(0.1, 0.5, 40, 1800, 6000, 0.35, 1)),
  skates: recipe(0.85, 0.56, (t) => t.air(0, 0.05, 4300, 0.7, 0.8, 0.09, 0.6).air(0.3, 0.06, 3900, 0.7, 0.9, 0.1, 0.55).hit(0.3, [[3350, 0.3, 0.09], [5120, 0.2, 0.06]], 0.4, 0.1)),
  compass: recipe(0.75, 0.56, (t) => t.hit(0, scale(BRASS, 1.55, 0.14), 0.8, 0.4).hit(0.12, scale(BRASS, 2.1, 0.1), 0.35).hit(0.19, scale(BRASS, 2.15, 0.1), 0.22).hit(0.25, scale(BRASS, 2.2, 0.1), 0.14)),
  anchor: recipe(1.3, 0.78, (t) => { t.hit(0, [[182, 1, 0.22], [431, 0.7, 0.2], [822, 0.45, 0.14], [1460, 0.25, 0.08]]); for (let i = 0; i < 6; i++) t.hit(0.2 + i * 0.07, scale(SHEET, 1.5 + t.random() * 0.5, 0.3), 0.32 - i * 0.03) }),
  teddy: recipe(0.8, 0.6, (t) => t.air(0, 0.035, 340, 1.1, 1.1, 0.006).reed(0.12, 0.45, 212, 0.35, 0.72).air(0.12, 0.08, 620, 1, 0.25, 0.08, 0.7)),
  typewriter: recipe(1.15, 0.58, (t) => {
    for (const at of [0, 0.09, 0.2, 0.28, 0.41]) t.hit(at, scale(CASE, 1.5 + t.random() * 0.3), 0.7, 1.3).hit(at + 0.012, scale(SHEET, 2.3, 0.15), 0.3)
    t.hit(0.56, scale(BRASS, 1.35, 0.7), 0.6, 0.06)
  }),
  telephone: recipe(1.3, 0.5, (t) => { for (let i = 0; i < 18; i++) t.hit(i * 0.042, scale(BRASS, i % 2 ? 1.12 : 0.93, 0.4), 0.45, 0.05) }),
  gramophone: recipe(1.2, 0.54, (t) => { t.crackle(0, 0.95, 46, 1800, 6500, 0.5, 1); for (const [at, f] of [[0.1, 392], [0.36, 493.9], [0.62, 587.3]] as const) t.reed(at, 0.3, f, 0.35, 0.99) }),
  lifebuoy: recipe(0.95, 0.7, (t) => t.air(0, 0.03, 240, 1, 1.6, 0.003).air(0.02, 0.11, 1500, 1.4, 0.7, 0.02, 0.5).hit(0.24, [[520, 0.5, 0.03]], 0.5, 0).hit(0.33, [[690, 0.5, 0.025]], 0.4, 0).hit(0.4, [[840, 0.5, 0.02]], 0.3, 0)),
  violin: recipe(1.2, 0.5, (t) => t.reed(0, 0.5, 440, 0.6).reed(0.42, 0.62, 659.3, 0.6).air(0, 0.2, 3600, 1.4, 0.06, 0.1)),
  drum: recipe(0.95, 0.8, (t) => { for (const [at, l] of [[0, 1], [0.17, 0.5], [0.25, 0.6], [0.34, 0.9]] as const) t.hit(at, [[176, 1, 0.07], [281, 0.6, 0.05], [377, 0.4, 0.035]], l, 0.5).air(at, 0.03, 2700, 1.5, 0.35 * l, 0.001) }),
  pinwheel: recipe(0.85, 0.56, (t) => { for (let i = 0; i < 12; i++) t.air(0.6 * (i / 12) ** 0.75, 0.009, 1500 + i * 90, 1.2, 0.75 * Math.sin(Math.PI * (i + 1) / 13), 0.006) }),
  cuckoo: recipe(1.05, 0.52, (t) => t.hit(0, scale(WOOD, 1.8), 0.4).pipe(0.09, 0.2, 784, 0.7).pipe(0.4, 0.34, 622.3, 0.7)),
  rockinghorse: recipe(1.05, 0.68, (t) => t.creak(0, 0.24, 150, 230, 0.6).hit(0.27, scale(WOOD, 0.7), 0.7).creak(0.42, 0.24, 220, 145, 0.5).hit(0.69, scale(WOOD, 0.74), 0.55)),
  grinder: recipe(1.05, 0.64, (t) => { for (let turn = 0; turn < 3; turn++) t.crackle(turn * 0.28, 0.24, 46, 500, 3000, 0.9, 1).air(turn * 0.28, 0.04, 260, 0.9, 0.5, 0.09) }),
  scales: recipe(1, 0.56, (t) => { for (const [at, l] of [[0, 1], [0.15, 0.6], [0.27, 0.4], [0.36, 0.25], [0.43, 0.15]] as const) t.hit(at, [[1620, 0.8, 0.11], [2710, 0.5, 0.08], [4380, 0.25, 0.05]], l, 0.15) }),
  sewingmachine: recipe(1, 0.62, (t) => { for (let i = 0; i < 11; i++) t.hit(i * 0.068, scale(CASE, i % 2 ? 1.25 : 1), 0.7, 0.8).hit(i * 0.068 + 0.02, scale(SHEET, 2.6, 0.12), 0.25) }),
  binoculars: recipe(0.7, 0.68, (t) => {
    t.hit(0, scale(CASE, 0.85), 0.8, 0.8)
    for (let i = 0; i < 7; i++) t.hit(0.12 + i * 0.03, [[2500, 0.4, 0.006]], 0.45, 0.6)
    t.hit(0.38, scale(GLASS, 0.75, 0.25), 0.3)
  }),
  suitcase: recipe(0.8, 0.72, (t) => t.hit(0, scale(SHEET, 2.1, 0.3), 0.6, 0.9).hit(0.13, scale(SHEET, 2.25, 0.3), 0.6, 0.9).creak(0.2, 0.18, 210, 320, 0.3).air(0.4, 0.035, 175, 1, 1.5, 0.004)),
  top: recipe(1.15, 0.54, (t) => { t.reed(0, 0.75, 246.9, 0.25, 1.06).air(0, 0.18, 900, 0.8, 0.35, 0.15, 0.8); for (let i = 0; i < 5; i++) t.hit(0.68 + i * 0.05, scale(WOOD, 2 + i * 0.1, 0.6), 0.5 - i * 0.08) }),
  // Tools of the island itself
  bench: knock(0.8),
} satisfies Record<string, Recipe>
export type FoleyName = keyof typeof FOLEY
export const hasFoley = (name: string): name is FoleyName => name in FOLEY

/** Enough for everything up to 16 kHz, at two thirds of the work of the usual rate. */
export const FOLEY_RATE = 32000

/** Renders one sound at an even loudness, with a soft end. */
export function renderFoley(name: FoleyName, rate = FOLEY_RATE): Float32Array {
  const { seconds, loud, play } = FOLEY[name]
  const seed = [...name].reduce((sum, c) => Math.imul(sum, 31) + c.codePointAt(0)!, 7)
  const tape = new Tape(seconds, rate, seed)
  play(tape)
  const { data } = tape
  const peak = data.reduce((m, v) => Math.max(m, Math.abs(v)), 0)
  const tail = Math.floor(0.03 * rate)
  return data.map((v, i) => (v / peak) * loud * Math.min(1, (data.length - 1 - i) / tail))
}
