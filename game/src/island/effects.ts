import type { Spot } from './camera.ts'

type Light = Spot & { born: number }
type Puff = Spot & { born: number; drift: number; size: number }
/** Turns a point of the painting, in shares, into a point of the screen. */
type Project = (x: number, y: number) => Spot
type Home = { lights: readonly Spot[]; smoke?: Spot; beam: boolean }

const LIT = 1000
const PUFF = 2600
const PUFFS = 9
const SWEEP = 5200
const TURNS = 2
/** Smoke of every day: how many puffs are in the air at once, and how long one rises, in seconds. */
const WISPS = 6
const RISE = 7
/** Seconds that the lighthouse needs for one turn at night. */
const ROUND = 14
/** Half the width of the beam, as an angle, and how many layers it has. */
const BEAM = 0.16
const LAYERS = 9

/** A round spot with a soft edge. Drawing a picture is much cheaper than making a gradient in every frame. */
function softSpot(...stops: readonly (readonly [number, string])[]): HTMLCanvasElement {
  const canvas = document.createElement('canvas'), half = 32
  canvas.width = canvas.height = half * 2
  const pen = canvas.getContext('2d')!
  const g = pen.createRadialGradient(half, half, 0, half, half, half)
  for (const [at, colour] of stops) g.addColorStop(at, colour)
  pen.fillStyle = g
  pen.fillRect(0, 0, half * 2, half * 2)
  return canvas
}
const stamp = (pen: CanvasRenderingContext2D, spot: HTMLCanvasElement, x: number, y: number, r: number, strength: number): void => {
  pen.globalAlpha = Math.max(0, Math.min(1, strength))
  pen.drawImage(spot, x - r, y - r, r * 2, r * 2)
  pen.globalAlpha = 1
}

/** Smoke and light of the buildings. Every day chimneys smoke a little and lamps flicker at night. After a tap windows light up, the chimney puffs and the lighthouse sweeps over the sea. */
export class Effects {
  private lights: Light[] = []
  private puffs: Puff[] = []
  private beam: Light | null = null
  get active(): boolean { return this.lights.length > 0 || this.puffs.length > 0 || this.beam !== null }
  clear(): void { this.lights = []; this.puffs = []; this.beam = null }
  private readonly glow = softSpot([0, 'rgba(255, 214, 120, 0.95)'], [0.32, 'rgba(255, 176, 66, 0.5)'], [1, 'rgba(255, 160, 50, 0)'])
  private readonly smokeByDay = softSpot([0, 'rgba(246, 246, 242, 0.9)'], [0.5, 'rgba(244, 244, 240, 0.5)'], [1, 'rgba(244, 244, 240, 0)'])
  private readonly smokeByNight = softSpot([0, 'rgba(142, 156, 196, 0.8)'], [0.5, 'rgba(142, 156, 196, 0.4)'], [1, 'rgba(142, 156, 196, 0)'])

  light(spots: readonly Spot[], born = performance.now()): void { this.lights.push(...spots.map((s, i) => ({ ...s, born: born + i * 130 }))) }
  smoke(spot: Spot): void { const now = performance.now(); for (let i = 0; i < PUFFS; i++) this.puffs.push({ ...spot, born: now + i * 210, drift: 0.5 + Math.random(), size: 10 + Math.random() * 6 }) }
  sweep(spot: Spot): void { this.beam = { ...spot, born: performance.now() } }

  /** Steady amber light remains visible with motion turned off. */
  dusk(pen: CanvasRenderingContext2D, homes: readonly Home[], project: Project, unit: number): void {
    pen.globalCompositeOperation = 'lighter'
    const sun = project(0.57, 0.106)
    stamp(pen, this.glow, sun.x, sun.y, unit * 97, 0.82)
    stamp(pen, this.glow, sun.x, sun.y, unit * 21, 1)
    for (const home of homes) for (const lamp of home.lights) {
      const p = project(lamp.x, lamp.y)
      stamp(pen, this.glow, p.x, p.y, unit * 19, 0.58)
      pen.fillStyle = '#ffa326b5'
      pen.fillRect(p.x - 3 * unit, p.y - 5 * unit, 6 * unit, 10 * unit)
    }
    pen.globalCompositeOperation = 'source-over'
  }

  /** What a building does all the time. `unit` is the size of one pixel of the painting on the screen, `time` is in seconds. */
  live(pen: CanvasRenderingContext2D, { lights, smoke, beam }: Home, dark: boolean, project: Project, unit: number, time: number): void {
    if (smoke) {
      const p = project(smoke.x, smoke.y)
      for (let i = 0; i < WISPS; i++) {
        const t = (time / RISE + i / WISPS) % 1
        const x = p.x + (t * t * (48 + Math.sin(time * .65) * 19) + Math.sin(time * .7 + t * 5) * 8 * t) * unit
        stamp(pen, dark ? this.smokeByNight : this.smokeByDay, x, p.y - t * 94 * unit, (5 + t * 18) * unit, 0.58 * Math.min(1, t * 7) * (1 - t))
      }
    }
    if (!dark) return
    pen.globalCompositeOperation = 'lighter'
    for (const [i, light] of lights.entries()) {
      const p = project(light.x, light.y), t = time + i * 4.1
      // A flame: a slow breath, a quick tremble, and now and then a dip.
      const flame = 0.42 + 0.1 * Math.sin(t * 1.7) + 0.05 * Math.sin(t * 11.3) * Math.sin(t * 3.1) - 0.16 * Math.max(0, Math.sin(t * 0.83)) ** 12
      stamp(pen, this.glow, p.x, p.y, (24 + flame * 14) * unit, flame)
    }
    if (beam) this.drawBeam(pen, project(lights[0]!.x, lights[0]!.y), unit, (time / ROUND) * Math.PI * 2, 0.55)
    pen.globalCompositeOperation = 'source-over'
  }

  draw(pen: CanvasRenderingContext2D, project: Project, unit: number, now: number): void {
    this.puffs = this.puffs.filter((p) => now - p.born < PUFF)
    for (const puff of this.puffs) {
      const t = (now - puff.born) / PUFF
      if (t < 0) continue
      const p = project(puff.x, puff.y)
      stamp(pen, this.smokeByDay, p.x + puff.drift * t * t * 46 * unit, p.y - t * 74 * unit, puff.size * (0.6 + t * 2) * unit, 0.8 * Math.min(1, t * 6) * (1 - t))
    }
    pen.globalCompositeOperation = 'lighter'
    this.lights = this.lights.filter((l) => now - l.born < LIT)
    for (const light of this.lights) {
      const t = (now - light.born) / LIT
      if (t < 0) continue
      const p = project(light.x, light.y)
      stamp(pen, this.glow, p.x, p.y, 24 * unit, 0.4 * Math.min(1, t * 12, (1 - t) * 3))
    }
    if (this.beam) {
      const t = (now - this.beam.born) / SWEEP
      if (t >= 1) this.beam = null
      else this.drawBeam(pen, project(this.beam.x, this.beam.y), unit, t * TURNS * Math.PI * 2, Math.min(1, t * 8, (1 - t) * 5))
    }
    pen.globalCompositeOperation = 'source-over'
  }
  private drawBeam(pen: CanvasRenderingContext2D, p: Spot, unit: number, turn: number, strength: number): void {
    // Pointing at us or away it is short and thick, and would hide the tower.
    const far = 620 * unit, soft = (3 / LAYERS) * strength * (1 - 0.6 * Math.abs(Math.sin(turn)))
    pen.save()
    pen.translate(p.x, p.y)
    // Seen from above at a slant, the circle of the light is flat.
    pen.scale(1, 0.34)
    const g = pen.createRadialGradient(0, 0, 0, 0, 0, far)
    g.addColorStop(0, `rgba(255, 240, 190, ${0.4 * soft})`); g.addColorStop(0.5, `rgba(255, 232, 160, ${0.14 * soft})`); g.addColorStop(1, 'rgba(255, 232, 160, 0)')
    pen.fillStyle = g
    // Two cones of light in opposite directions. Many thin layers make them brightest in the middle and soft at the sides.
    for (const side of [0, Math.PI]) for (let half = BEAM; half > 0; half -= BEAM / LAYERS) {
      pen.beginPath()
      pen.moveTo(0, 0)
      pen.arc(0, 0, far, turn + side - half, turn + side + half)
      pen.fill()
    }
    pen.restore()
  }
}
