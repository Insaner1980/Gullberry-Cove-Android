/** Run from game/ with Node and ImageMagick after replacing the aligned summer painting. */
import { execFileSync } from 'node:child_process'
import { PINEWOOD_LANDMARKS } from '../src/content/pinewood.ts'
import { WORLD } from '../src/content/island.ts'

const path = 'public/art/pinewood/'
const source = execFileSync('magick', [path + 'summer.webp', '-resize', '1672x941!', '-depth', '8', 'rgb:-'], { maxBuffer: 6_000_000 })
const lights = PINEWOOD_LANDMARKS.flatMap(l => l.lights)
const fields = Buffer.alloc(1280 * 1080)
const movement = Buffer.alloc(1024 * 576 * 3)
function sample(i: number, j: number, width: number, height: number) {
  const x = Math.floor(i * WORLD.width / width), y = Math.floor(j * WORLD.height / height)
  const offset = (y * WORLD.width + x) * 3
  const r = source[offset]!, g = source[offset + 1]!, b = source[offset + 2]!
  const structure = PINEWOOD_LANDMARKS.some(({ area: [l,t,w,h], place }) =>
    place !== 6 && place !== 4 && x >= l && x <= w && y >= t && y <= h && (place !== 0 || x < 992))
  const stream = (x > 168 && x < 226 && y >= 506 && y < 593) ||
    (x > 209 && x < 341 && y > 593 && y < 649) || (x > 296 && x < 481 && y > 678 && y < 772)
  const wet = !structure && !stream && g > r + 18 && b > r + 23 && b > g * .76
  const leaf = !structure && g > b + 22 && g > r * .88 && y < 590
  return { x, y, wet, leaf, flow: stream && b > r + 12 }
}
for (let j = 0; j < 576; j++) for (let i = 0; i < 1024; i++) {
  const { wet, leaf, flow } = sample(i, j, 1024, 576)
  movement.set([wet ? 232 : 0, leaf ? 162 : 0, flow ? 226 : 0], (j * 1024 + i) * 3)
}
for (let j = 0; j < 720; j++) for (let i = 0; i < 1280; i++) {
  const { wet, flow } = sample(i, j, 1280, 720)
  fields[j * 1280 + i] = wet || flow ? 255 : 0
}
// Same seven 320x180 fields and order as the season shader.
for (let j = 0; j < 180; j++) for (let i = 0; i < 320; i++) {
  const { x, y, leaf } = sample(i, j, 320, 180)
  const d = Math.min(...lights.map(([a,b]) => (x - a) ** 2 + (y - b) ** 2))
  const tree = .5 + .24 * Math.sin(x / 32) + .25 * Math.cos(y / 38)
  const field = .5 + .26 * Math.cos((x + y) / 74) + .22 * Math.sin(y / 89)
  const fog = .24 + .12 * Math.sin(y / 43 + Math.cos(x / 150))
  const folds = .5 + .27 * Math.sin(x / 12 + y / 75) + .21 * Math.cos(x / 39)
  const cells = [Number(leaf), Math.exp(-d / 1140), Math.exp(-d / 172), fog, tree, field, folds]
  cells.forEach((v, k) => { fields[(720 + j + Math.floor(k / 4) * 180) * 1280 + k % 4 * 320 + i] = Math.round(v * 255) })
}
for (const [file, size, mode, input] of [['life', '1024x576', 'rgb', movement], ['dye', '1280x1080', 'gray', fields]] as const) {
  execFileSync('magick', ['-size', size, '-depth', '8', mode + ':-', '-define', 'webp:lossless=true', path + file + '.webp'], { input })
}
