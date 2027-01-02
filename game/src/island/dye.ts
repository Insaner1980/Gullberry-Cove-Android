import { loadUnpacked } from '../art/assets.ts'
import { WORLD } from '../content/island.ts'
import { COVE, type Island } from '../content/archipelago.ts'
import { type Look } from '../content/seasons.ts'
import { seeded } from '../puzzle/rules.ts'
import type { Window } from './camera.ts'
import { finishPainting, newTexture, useProgram } from './gl.ts'
import { keep, recall } from './kept.ts'

type Season = Exclude<Look, 'grey' | 'summer'>
const SEASONS: readonly Season[] = ['autumn', 'winter', 'spring', 'night', 'heather', 'sunset', 'aurora', 'mist']

/** Every season is the summer painting in other colours. `areas` holds what one dot cannot tell: a large map of the sea, and below it small maps of
 * trees, the glow and the shine of lamps, banks of fog, two soft patterns and the folds of the northern lights. `build_seasons.py` makes it. */
const FRAGMENT = `#version 300 es
precision highp float;
uniform sampler2D summer, areas, dust;
uniform int season;
uniform bool cove;
uniform vec3 part;   // left, top and height of what is painted, in dots of the summer painting
out vec4 result;
const int WOODS = 0, GLOW = 1, SHINE = 2, FOG = 3, TREE = 4, FIELD = 5, FOLDS = 6;
${SEASONS.map((name, i) => `const int ${name.toUpperCase()} = ${i};`).join('\n')}
const vec3 LUMA = vec3(0.3, 0.59, 0.11);
vec2 at;
/** One of the small maps below the large map of the sea. */
float area(int i) {
  vec2 cell = vec2(float(i % 4) * 320.0, 720.0 + float(i / 4) * 180.0);
  return texture(areas, (cell + clamp(at * vec2(320.0, 180.0), vec2(0.5), vec2(319.5, 179.5))) / vec2(1280.0, 1080.0)).r;
}
/** A colour in the usual numbers. Some go over 255, to brighten. */
vec3 c(float r, float g, float b) { return vec3(r, g, b) / 255.0; }
float lightAt(ivec2 p) { return dot(texelFetch(summer, clamp(p, ivec2(0), textureSize(summer, 0) - 1), 0).rgb, LUMA); }
/** Snow lies on green, on light rock and paths, and on the sunny side of roofs. */
vec3 winter(ivec2 here, vec3 rgb, float light, float green, float flowers, float land, float sea, float sat, float grain) {
  vec3 grey = vec3(light);
  vec3 snow = clamp((0.39 + light * 1.02 + (grain - 0.5) * 0.1) * c(232.0, 242.0, 255.0), 0.0, 1.0);
  vec3 p = mix(rgb, grey * c(225.0, 232.0, 245.0) * 1.05, land * 0.18);
  p = mix(p, snow, clamp(green * (0.55 + smoothstep(0.18, 0.5, light) * 0.45), 0.0, 1.0));
  p = mix(p, snow, flowers * 0.75);
  float top = 0.0, all = 1e-6;
  // These fifty look-ups are most of the cost of winter, and the sea has no snow.
  if (land > 0.0) for (int y = -2; y <= 2; y++) for (int x = -2; x <= 2; x++) {
    float w = exp(-float(x * x + y * y) / 2.88);
    top += w * clamp((lightAt(here + ivec2(x, y)) - lightAt(here + ivec2(x, y - 5))) * 5.0, 0.0, 1.0); all += w;
  }
  float warm = smoothstep(0.12, 0.3, light) * land * (1.0 - green);
  p = mix(p, snow, clamp(warm * smoothstep(0.4, 0.66, light) * (1.0 - smoothstep(0.3, 0.62, sat)) + top / all * land * 0.5, 0.0, 0.9));
  return mix(p, (p * 0.72 + grey * 0.28) * c(205.0, 226.0, 240.0) * 1.05, sea);
}
/** Northern lights: a clear lower edge, and rays that fade upwards. */
float curtain(float edge, float wide, float sway, float folds) {
  float below = at.y - edge - sway;
  float d = below > 0.0 ? below / (wide * 0.45) : below / (wide * 1.5);
  return exp(-d * d) * folds;
}
void main() {
  vec2 size = vec2(textureSize(summer, 0));
  vec2 dot_ = vec2(part.x + gl_FragCoord.x, part.y + part.z - gl_FragCoord.y);
  ivec2 here = ivec2(dot_);
  at = dot_ / size;
  vec2 px = (dot_ - 0.5) / size;
  vec3 rgb = texelFetch(summer, here, 0).rgb;
  float high = max(rgb.r, max(rgb.g, rgb.b)), low = min(rgb.r, min(rgb.g, rgb.b));
  float chroma = high - low + 1e-6, sat = chroma / (high + 1e-6);
  float hue = 60.0 * (high == rgb.r ? mod((rgb.g - rgb.b) / chroma, 6.0) : high == rgb.g ? (rgb.b - rgb.r) / chroma + 2.0 : (rgb.r - rgb.g) / chroma + 4.0);
  float light = dot(rgb, LUMA);
  float sea = texture(areas, vec2(at.x, clamp(at.y * 720.0, 0.5, 719.5) / 1080.0)).r;
  float land = 1.0 - sea;
  float green = smoothstep(48.0, 62.0, hue) * (1.0 - smoothstep(150.0, 168.0, hue)) * smoothstep(0.22, 0.4, sat) * land;
  float flowers = smoothstep(275.0, 290.0, hue) * smoothstep(0.15, 0.3, sat) * land;
  float grain = texture(dust, at).r, tree = area(TREE), field = area(FIELD);
  float water = max(sea, 1.0 - smoothstep(0.75, 1.05, length(px / vec2(0.15, 0.22))));
  float lamp = smoothstep(24.0, 34.0, hue) * (1.0 - smoothstep(44.0, 50.0, hue)) * smoothstep(0.45, 0.65, sat) * smoothstep(0.72, 0.9, high) * land;
  float glow = area(GLOW), shine = area(SHINE);
  // The yellow paint and awning of the café match the lamp hue. Its windows are lit separately.
  if (cove && (season == NIGHT || season == AURORA)) {
    vec2 cafe = (px * vec2(${WORLD.width}.0, ${WORLD.height}.0) - vec2(837.0, 428.0)) / vec2(98.0, 78.0);
    float outside = smoothstep(0.7, 1.3, length(cafe));
    lamp *= outside;
    glow *= outside;
    shine *= outside;
  }
  vec3 p = rgb;
  if (season == AUTUMN) {
    float t = clamp((tree * 0.75 + field * 0.45 - 0.2) * 3.0, 0.0, 2.999);
    vec3 a = c(226.0, 178.0, 52.0), b = c(232.0, 138.0, 36.0), d = c(206.0, 84.0, 30.0), e = c(170.0, 52.0, 34.0);
    vec3 leaves = t < 1.0 ? mix(a, b, t) : t < 2.0 ? mix(b, d, t - 1.0) : mix(d, e, t - 2.0);
    p = mix(rgb, leaves * (0.25 + light * 1.75), green * 0.83);
    p = mix(p, p * c(255.0, 226.0, 190.0) * 1.04, land * 0.6);
    p = mix(p, p * c(200.0, 214.0, 225.0), sea * 0.6);
  } else if (season == WINTER) p = winter(here, rgb, light, green, flowers, land, sea, sat, grain);
  else if (season == SPRING) {
    p = mix(rgb, clamp(rgb * c(228.0, 262.0, 170.0) * 1.12 + 0.02, 0.0, 1.0), green * 0.75);
    vec3 blossom = clamp(vec3(0.5 + light * 1.1, 0.28 + light * 1.05, 0.4 + light), 0.0, 1.0);
    p = mix(p, blossom, green * smoothstep(0.50, 0.66, tree) * smoothstep(0.3, 0.6, grain * 0.6 + light) * 0.92);
    p = mix(p, p * c(228.0, 255.0, 255.0) * 1.1, sea * 0.7);
  } else if (season == NIGHT) {
    vec3 dusk = clamp(rgb * c(86.0, 104.0, 168.0) * 1.05 + light * c(10.0, 18.0, 46.0), 0.0, 1.0);
    p = mix(dusk, clamp(rgb * c(255.0, 214.0, 140.0) * 1.05, 0.0, 1.0), clamp(glow * 0.9 + lamp * 0.68, 0.0, 1.0)) + shine * c(120.0, 74.0, 20.0);
  } else if (season == HEATHER) {
    p = mix(rgb, clamp(rgb * c(262.0, 238.0, 168.0) * 1.04, 0.0, 1.0), green * 0.7);
    vec3 bells = vec3(0.2 + light * 0.98, 0.06 + light * 0.66, 0.24 + light * 1.02);
    vec2 s = abs(px * vec2(${WORLD.width}.0, ${WORLD.height}.0) - vec2(212.0, 395.0)) / vec2(78.0, 75.0);
    float shed = 1.0 - smoothstep(0.85, 1.05, max(s.x, s.y));
    float open_ = green * (1.0 - max(area(WOODS), cove ? shed : 0.0)) * smoothstep(0.38, 0.6, field * 0.7 + grain * 0.35);
    p = mix(p, clamp(bells, 0.0, 1.0), max(open_ * 0.86, flowers * 0.8));
    vec3 dusk = p * c(174.0, 166.0, 205.0) + light * c(14.0, 6.0, 35.0);
    float reflection = exp(-abs(px.x - 0.57) * 14.0) * water;
    p = mix(dusk, p * c(280.0, 214.0, 148.0), clamp(glow + lamp * 0.6, 0.0, 1.0));
    p += shine * c(130.0, 74.0, 17.0) + reflection * (0.25 + light) * c(230.0, 97.0, 39.0);
  } else if (season == SUNSET) {
    float near = 1.0 - smoothstep(0.0, 1.05, length(vec2(px.x + 0.02, (px.y - 0.06) * 0.62)));
    p = mix(rgb * c(236.0, 168.0, 176.0) * 0.94, clamp(rgb * c(300.0, 206.0, 128.0) * 1.12, 0.0, 1.0), clamp(0.25 + near * 0.75 + smoothstep(0.45, 0.8, light) * 0.35, 0.0, 1.0));
    p = mix(p, clamp(light * c(420.0, 210.0, 168.0) * 1.35 + c(54.0, 16.0, 52.0), 0.0, 1.0), water * (0.42 + near * 0.5));
    float far = length(vec2(px.x, px.y * 0.6)) / 0.42;
    p += exp(-far * far) * c(110.0, 58.0, 10.0);
  } else if (season == AURORA) {
    vec3 snow = winter(here, rgb, light, green, flowers, land, sea, sat, grain);
    float pale = dot(snow, LUMA);
    p = clamp(snow * c(83.0, 110.0, 166.0) * 1.04 + pale * c(4.0, 14.0, 40.0), 0.0, 1.0);
    p = mix(p, clamp(rgb * c(255.0, 206.0, 128.0) * 1.05, 0.0, 1.0), clamp(glow * 0.8 + lamp * 0.45, 0.0, 1.0));
    float sway = sin(px.x * 7.0 + 0.6) * 0.05 + sin(px.x * 17.0 + 2.0) * 0.02, folds = max(area(FOLDS), cove ? 0.0 : 0.35 + grain * 0.2);
    vec3 up = curtain(0.1, 0.11, sway, folds) * c(36.0, 214.0, 138.0) + curtain(0.24, 0.1, sway, folds) * c(112.0, 70.0, 206.0);
    vec3 mirror = (curtain(0.88, 0.13, sway, folds) * c(26.0, 176.0, 124.0) + curtain(0.7, 0.12, sway, folds) * c(80.0, 54.0, 160.0)) * 0.6;
    if (!cove) {
      // The inlet occupies the middle of Pinewood's postcard, below the treetops.
      float rays = 0.83 + 0.2 * sin(px.x * 91.0) + 0.12 * sin(px.x * 217.0);
      up += curtain(0.36, 0.13, sway, rays) * c(18.0, 149.0, 94.0);
      up += curtain(0.44, 0.09, sway, rays) * c(73.0, 32.0, 122.0);
      p += up * 0.32 * (1.0 - lamp);
    }
    p += (up * 0.92 + mirror) * clamp(water * 0.8 + (1.0 - water) * pale * 0.45, 0.0, 1.0) + shine * c(110.0, 66.0, 16.0);
  } else { // MIST
    vec3 calm = mix(rgb, vec3(light), 0.3);
    p = clamp(calm * c(236.0, 240.0, 232.0) * 0.92 + c(34.0, 40.0, 42.0), 0.0, 1.0);
    p = mix(p, clamp(p * c(276.0, 250.0, 214.0), 0.0, 1.0), land * smoothstep(0.45, 0.75, light) * 0.8);
    p = mix(p, c(232.0, 238.0, 240.0), clamp(area(FOG) * 0.78 + water * 0.12, 0.0, 0.66));
  }
  result = vec4(p, 1.0);
}`

const UNITS = { summer: 0, areas: 1, dust: 2 } as const
/** Fine grain for snow and blossom, one grain for every five dots of the painting. */
const DUST = { width: 513, height: 290 }

/** Left, top, width and height in dots. */
type Dots = readonly [number, number, number, number]
const inDots = ({ x, y, width, height }: Window, { width: across, height: down }: Pick<ImageBitmap, 'width' | 'height'>): Dots => [Math.round(x * across), Math.round(y * down), Math.round(width * across), Math.round(height * down)]
/** A failed batch still owns any resources that finished before or after the failure. */
export async function collect<T>(jobs: Promise<T>[], drop: (item: T) => void): Promise<T[]> {
  const results = await Promise.allSettled(jobs)
  const made = results.flatMap((r) => r.status === 'fulfilled' ? [r.value] : [])
  const failure = results.find((r) => r.status === 'rejected')
  if (!failure) return made
  made.forEach(drop)
  throw failure.reason
}
const cut = (painting: ImageBitmap, parts: readonly Dots[]): Promise<ImageBitmap[]> => collect(parts.map((p) => createImageBitmap(painting, ...p)), (p) => p.close())

/** Paints seasons with the graphics processor, on a canvas of its own that nobody sees. */
class Dyer {
  private readonly canvas = document.createElement('canvas')
  readonly gl: WebGL2RenderingContext
  private readonly program: WebGLProgram

  private readonly areas: WebGLTexture
  private readonly summer: WebGLTexture
  private source: { island: Island; width: number; height: number } | undefined

  constructor() {
    // Even a slow graphics processor will do, because a season is painted only once.
    const gl = this.canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false, preserveDrawingBuffer: true })
    if (!gl) throw new Error('No WebGL 2')
    this.gl = gl
    this.program = useProgram(gl, FRAGMENT, UNITS)
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1)
    this.areas = newTexture(gl, UNITS.areas, gl.CLAMP_TO_EDGE, gl.LINEAR)
    this.summer = newTexture(gl, UNITS.summer, gl.CLAMP_TO_EDGE, gl.NEAREST)
    newTexture(gl, UNITS.dust, gl.CLAMP_TO_EDGE, gl.LINEAR)
    const random = seeded(7)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, DUST.width, DUST.height, 0, gl.RED, gl.UNSIGNED_BYTE, Uint8Array.from({ length: DUST.width * DUST.height }, () => random() * 256))
  }
  async paint(island: Island, season: Season, parts: readonly Window[]): Promise<ImageBitmap[]> {
    const { gl, canvas } = this
    // Both the chapter choices and the full next season use the same source textures.
    if (island !== this.source?.island) {
      this.source = undefined
      const map = await loadUnpacked(island.dye)
      try {
        gl.activeTexture(gl.TEXTURE0 + UNITS.areas)
        gl.bindTexture(gl.TEXTURE_2D, this.areas)
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, gl.RED, gl.UNSIGNED_BYTE, map)
        gl.uniform1i(gl.getUniformLocation(this.program, 'cove'), Number(island === COVE))
      } finally { map.close() }
      const picture = await loadUnpacked(island.summer)
      try {
        gl.activeTexture(gl.TEXTURE0 + UNITS.summer)
        gl.bindTexture(gl.TEXTURE_2D, this.summer)
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, picture)
        this.source = { island, width: picture.width, height: picture.height }
      } finally { picture.close() }
    }
    const source = this.source
    const painted: ImageBitmap[] = []
    const loading = document.getElementById('loading') !== null
    try {
      gl.uniform1i(gl.getUniformLocation(this.program, 'season'), SEASONS.indexOf(season))
      for (const part of parts) {
        const [left, top, width, height] = inDots(part, source)
        canvas.width = width
        canvas.height = height
        gl.viewport(0, 0, width, height)
        gl.uniform3f(gl.getUniformLocation(this.program, 'part'), left, top, height)
        const whole = width === source.width && height === source.height
        if (whole) {
          // Give the visible scene GPU time between strips without changing image coordinates.
          // Behind the loading sign nothing else has to be drawn.
          const strip = Math.ceil(height / 4)
          gl.enable(gl.SCISSOR_TEST)
          try {
            for (let y = 0; y < height; y += strip) {
              gl.scissor(0, y, width, Math.min(strip, height - y))
              gl.drawArrays(gl.TRIANGLES, 0, 3)
              if (!loading) await finishPainting(gl)
            }
          } finally { gl.disable(gl.SCISSOR_TEST) }
        } else gl.drawArrays(gl.TRIANGLES, 0, 3)
        painted.push(await createImageBitmap(canvas))
        // Shrinking a full-size canvas immediately would block the UI on the GPU.
        if (whole && !loading) await finishPainting(gl)
      }
      if (gl.isContextLost()) throw new Error('The graphics were taken away')
      return painted
    } catch (error) {
      for (const p of painted) p.close()
      throw error
    } finally {
      canvas.width = canvas.height = 1
    }
  }
}

/** For browsers without WebGL 2: the summer painting under a few veils of colour. */
const VEILS: Record<Season, readonly (readonly [GlobalCompositeOperation, string])[]> = {
  autumn: [['source-over', 'rgba(226, 122, 34, 0.14)'], ['soft-light', 'rgba(255, 150, 50, 0.5)']],
  winter: [['saturation', 'rgba(128, 128, 128, 0.75)'], ['color-dodge', '#4a5058']],
  spring: [['soft-light', 'rgba(205, 255, 170, 0.3)']],
  night: [['multiply', '#5f73b4']],
  heather: [['soft-light', 'rgba(170, 90, 210, 0.4)'], ['multiply', '#c4b8e3']],
  sunset: [['source-over', 'rgba(236, 84, 118, 0.26)'], ['soft-light', 'rgba(255, 170, 60, 0.55)']],
  aurora: [['saturation', 'rgba(128, 128, 128, 0.6)'], ['color-dodge', '#30363c'], ['multiply', '#5f84cc'], ['screen', '#04201c']],
  mist: [['source-over', 'rgba(226, 233, 235, 0.42)']],
}
function veil(season: Season, summer: ImageBitmap): Promise<ImageBitmap> {
  const canvas = document.createElement('canvas')
  canvas.width = summer.width
  canvas.height = summer.height
  const pen = canvas.getContext('2d')!
  pen.drawImage(summer, 0, 0)
  for (const [how, colour] of VEILS[season]) {
    pen.globalCompositeOperation = how
    pen.fillStyle = colour
    pen.fillRect(0, 0, canvas.width, canvas.height)
  }
  return createImageBitmap(canvas)
}

let dyer: Dyer | undefined
/** Turns true when the first try fails. A later failure passes, because the graphics were only taken away for a moment. */
let plain = false
async function paintSeason(island: Island, season: Season, parts: readonly Window[]): Promise<ImageBitmap[]> {
  if (!plain && (!dyer || dyer.gl.isContextLost())) {
    try { dyer = new Dyer() } catch (error) {
      if (dyer) throw error
      console.warn('The seasons get simpler colours.', error)
      plain = true
    }
  }
  if (dyer) return dyer.paint(island, season, parts)
  const summer = await loadUnpacked(island.summer)
  try {
    const dots = parts.map((p) => inDots(p, summer))
    const veiled = await veil(season, summer)
    try { return await cut(veiled, dots) } finally { veiled.close() }
  } finally { summer.close() }
}
/** Only one season is painted at a time: there is one canvas, and each painting takes much memory while it is made. */
let queue: Promise<unknown> = Promise.resolve()

// Keep just the current restoration painting for the small choices on the win card.
let preview: { look: Look; island: Island; picture: ImageBitmap } | undefined
export function keepPreview(look: Look, island: Island, picture: ImageBitmap): void {
  preview?.picture.close()
  preview = { look, island, picture }
}
/** Parts of the painting of the island in one look, given in shares of it. Small parts cost little. Whoever asks for them also closes them. */
export async function partsOf(look: Look, parts: readonly Window[], island: Island): Promise<ImageBitmap[]> {
  if (parts !== WHOLE && preview?.look === look && preview.island === island) {
    const { picture } = preview
    return cut(picture, parts.map(p => inDots(p, picture)))
  }
  if (look === 'grey' || look === 'summer') {
    const painting = await loadUnpacked(look === 'grey' ? island.grey : island.summer)
    if (parts === WHOLE) return [painting]
    try { return await cut(painting, parts.map((p) => inDots(p, painting))) } finally { painting.close() }
  }
  if (parts === WHOLE) {
    const kept = await recall(island, look)
    if (kept) return [kept]
  }
  const painted = queue.then(() => paintSeason(island, look, parts))
  queue = painted.catch(() => undefined)
  return painted
}
const WHOLE: readonly Window[] = [{ x: 0, y: 0, width: 1, height: 1 }]
export const paintingOf = async (look: Look, island: Island): Promise<ImageBitmap> => (await partsOf(look, WHOLE, island))[0]!

/** Puts the seasons of this chapter away for the next start. The simple colours are not worth it, and must not stay when the better ones work again. */
export async function keepPaintings(island: Island, looks: readonly Look[]): Promise<void> {
  if (plain) return
  await keep(island, looks.filter((look) => look !== 'grey' && look !== 'summer'), (look) =>
    preview?.look === look && preview.island === island ? createImageBitmap(preview.picture) : paintingOf(look, island))
}

/** Makes what is wanted and not there yet, and lets go of what is not wanted any more. */
export async function renew<K, T>(have: Map<K, T>, wanted: readonly K[], make: (key: K) => Promise<T>, drop: (thing: T) => void, current?: () => boolean): Promise<void> {
  const missing = [...new Set(wanted)].filter((key) => !have.has(key))
  const made = await collect(missing.map(async (key) => [key, await make(key)] as const), ([, thing]) => drop(thing))
  if (current && !current()) {
    for (const [, thing] of made) drop(thing)
    throw new Error('Painting preparation interrupted')
  }
  // From here on nothing waits, so two calls at once cannot take things from each other.
  for (const [key, thing] of made) if (have.has(key)) drop(thing); else have.set(key, thing)
  for (const [key, thing] of have) if (!wanted.includes(key)) { drop(thing); have.delete(key) }
}
