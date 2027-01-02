import type { Look } from '../content/seasons.ts'
import type { Progress } from '../save/progress.ts'
import { LANDMARKS } from '../content/landmarks.ts'

type Pen = CanvasRenderingContext2D
type Draw = (name: string, x: number, y: number, width: number, angle?: number) => void
type Stories = Progress['told']

/** Crops from the 800px character painting, leaving the neighbouring poses out of each frame. */
const frames = [
  [20, 201, 177, 206], [242, 198, 119, 209], [419, 201, 157, 206], [621, 201, 159, 206],
  [2, 414, 195, 183], [207, 411, 168, 188], [410, 417, 188, 171], [614, 454, 180, 122],
  [10, 612, 177, 183], [200, 632, 198, 151], [404, 602, 189, 195], [623, 599, 158, 198],
] as const
export const poseFrame = (pose: number) => frames[pose]!

/** The picture changes, the tap still belongs to the original islander. */
export function poseOf(id: string, t: number): number | undefined {
  if (id === 'viola') return t % 12 < 9 ? 0 : 1
  if (id === 'hilda') return t % 7 < 5 && t % 1.2 > 0.6 ? 3 : 2
  if (id === 'squirrel' && t % 13 < 5) return 8
  if (id === 'otters' && t % 11 < 7) return 9
  return undefined
}

type Restored = (x: number, y: number) => boolean

function neighbours(pen: Pen, atlas: CanvasImageSource, winter: boolean, t: number, restored: Restored, fishing: boolean): void {
  const person = (pose: number, x: number, y: number, w: number): void => {
    const [sx, sy, sw, sh] = poseFrame(pose)
    const h = w * sh / sw
    pen.drawImage(atlas, sx, sy, sw, sh, x - w / 2, y - h, w, h)
  }
  if (fishing && restored(465, 658)) {
    const caught = t % 17 > 13
    person(caught ? 5 : 4, 362, 810, 64)
    pen.strokeStyle = '#b6faff90'
    pen.beginPath()
    pen.ellipse(393, 800, 8 + 4 * Math.sin(t * 3), 2, 0, 0, 2 * Math.PI)
    pen.stroke()
  }
  if (restored(720, 340)) person(t % 21 < 3 ? 6 : 7, 666, 412, 43)
  if (winter && restored(960, 348)) person(t % 28 < 15 ? 10 : 11, 963, 394, 49)
}

function garden(pen: Pen, draw: Draw, stories: number, t: number): void {
  if (t % 12 < 9) {
    pen.fillStyle = '#c9faff'
    for (let i = 0; i < 7; i++) {
      const d = (t * 1.9 + i / 7) % 1
      pen.fillRect(433 + d * 13, 480 + d * d * 19, 1.8, 2.8)
    }
  }
  if (stories >= 2) {
    for (let i = 0; i < 3; i++) draw('wildflower-bed', 376 + i * 36, 545 - 3 * i, 44)
  }
  if (stories >= 3) {
    for (let i = 0; i < 5; i++) draw('window-basket', 193 + 51 * i, i === 1 ? 397 : 437, 38)
  }
}

/** A brief leap over the water, with a widening ripple after landing. */
function leap(pen: Pen, t: number): void {
  const phase = t % 19 - 12
  if (phase < 0 || phase > 1.6) return
  pen.save()
  pen.translate(656, 814)
  if (phase < .75) {
    const u = phase / .75
    pen.translate(54 * u, -100 * u * (1 - u))
    pen.rotate(Math.atan2(200 * u - 100, 54))
    pen.fillStyle = '#bcdadb'
    pen.beginPath()
    pen.ellipse(0, 0, 10, 4, 0, 0, 2 * Math.PI)
    pen.moveTo(-7, 0)
    pen.lineTo(-14, -5)
    pen.lineTo(-14, 5)
    pen.fill()
    pen.fillStyle = '#17394c'
    pen.fillRect(5, -2, 2, 2)
  } else {
    pen.globalAlpha = 1.6 - phase
    pen.strokeStyle = '#e0ffff'
    pen.lineWidth = 2
    pen.beginPath()
    pen.ellipse(54, 0, (phase - .75) * 32, (phase - .75) * 9, 0, 0, 2 * Math.PI)
    pen.stroke()
  }
  pen.restore()
}

function lamps(pen: Pen, t: number, restored: Restored): void {
  for (const home of LANDMARKS) {
    const lamp = home.lights[0]
    if (!lamp || home.moves === 'beam' || !restored(lamp[0], lamp[1])) continue
    const x = lamp[0] + Math.sin(t * 0.63 + lamp[1]) * 4
    pen.fillStyle = '#42251695'
    pen.beginPath()
    pen.arc(x, lamp[1] - 2, 2.2, 0, 2 * Math.PI)
    pen.fill()
    pen.fillRect(x - 2.2, lamp[1], 4.4, 5)
  }
}

export function life(pen: Pen, draw: Draw, atlas: CanvasImageSource, told: Stories, look: Look, t: number, restored: Restored, rowing: boolean): void {
  const winter = look === 'winter' || look === 'aurora'
  const dark = look === 'night' || look === 'aurora'
  neighbours(pen, atlas, winter, t, restored, !told['otto'] && !rowing)
  if (told['viola']) garden(pen, draw, told['viola'], t)
  if (told['pip']) {
    const visit = Math.max(0, Math.sin(t * 0.55))
    draw('swallow', 380 + 76 * visit, 257 - 33 * visit - Math.sin(t * 8) * visit * 5, 23, -0.18 * visit)
  }
  if (told['bruno'] && told['bruno'] >= 2) {
    pen.fillStyle = '#fff1cf'
    pen.beginPath()
    pen.arc(733, 538, 5, 0, Math.PI)
    pen.fill()
    for (let i = 0; i < 4; i++) {
      const d = (t * 0.7 + i / 4) % 1
      pen.globalAlpha = 0.55 * (1 - d)
      pen.fillStyle = '#fff9ea'
      pen.beginPath()
      pen.arc(733 + Math.sin(d * 7) * 4, 538 - d * 32, 2 + d * 4, 0, Math.PI * 2)
      pen.fill()
    }
    pen.globalAlpha = 1
  }
  if (!winter && t) leap(pen, t)
  if (dark) lamps(pen, t, restored)
}
