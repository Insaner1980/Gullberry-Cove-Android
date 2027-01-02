import type { Scenery } from '../content/archipelago.ts'
import { loadUnpacked, persist } from '../art/assets.ts'
import type { Look } from '../content/seasons.ts'
import { WORLD } from '../content/island.ts'
import { around, fitTo, RATIO } from './camera.ts'
import { keepPreview, paintingOf, renew } from './dye.ts'
import { finishPainting, newTexture, useProgram } from './gl.ts'
import type { Frame, Painter } from './painter.ts'

/** How the air moves in each look: shadows of clouds, fog, northern lights, glitter on the water and its colour. */
type Mood = { clouds: number; fog: number; aurora: number; glitter: number; shine: readonly [number, number, number] }
const mood = (clouds: number, glitter: number, shine: Mood['shine'], fog = 0, aurora = 0): Mood => ({ clouds, fog, aurora, glitter, shine })
const MOODS: Record<Look, Mood> = {
  grey: mood(0.22, 0.12, [0.8, 0.86, 0.9]),
  summer: mood(0.42, 0.9, [1, 0.97, 0.84]),
  autumn: mood(0.32, 0.55, [1, 0.9, 0.72]),
  winter: mood(0.2, 0.5, [0.92, 0.97, 1]),
  spring: mood(0.26, 0.8, [1, 0.96, 0.9]),
  night: mood(0, 0.5, [0.6, 0.7, 1]),
  aurora: mood(0, 0.45, [0.55, 0.95, 0.85], 0, 1),
  heather: mood(0.32, 0.7, [1, 0.94, 0.86]),
  sunset: mood(0.18, 1, [1, 0.72, 0.4]),
  mist: mood(0.06, 0.25, [1, 1, 1], 0.74),
}

export const CLOTH = 256
/** Looks up the soft pattern, laid over the painting so many times across and down. Its fineness is worked out here and not by the graphics processor, so it can be left out where it is not needed. */
const cloth = (across: number, down: number, shift: string): string =>
  `textureLod(cloth, at * vec2(${across.toFixed(2)}, ${down.toFixed(2)}) + time * vec2(${shift}), grain + ${Math.log2(Math.max(across, down / RATIO)).toFixed(3)})`

/** Nothing is looked up that does not show: land has no waves, water no wind, and only few looks have fog or northern lights. On a phone these look-ups are most of the cost.
 * The map `life` tells where water (red, brighter further out), leaves (green), running water on land and foam in the sea (blue) are. */
const FRAGMENT = `#version 300 es
precision highp float;
uniform sampler2D base, fresh, mask, life, cloth;
uniform vec4 lies;     // left, bottom, width and height of the painting in dots
uniform vec2 detail;   // which copy of each painting is as fine as the screen
uniform float time;
uniform float grain;   // the fineness of the pattern when it lies over the painting once
uniform vec4 airBase, airFresh;     // clouds, fog, aurora, glitter
uniform vec3 shineBase, shineFresh;
out vec4 colour;

const vec2 PIXEL = 1.0 / vec2(${WORLD.width}.0, ${WORLD.height}.0);
void main() {
  vec2 at = (gl_FragCoord.xy - lies.xy) / lies.zw;
  at.y = 1.0 - at.y;
  // Continue the sea with unbroken swells, fading out painted detail at the edge.
  vec2 p = clamp(at, 0.0, 1.0);
  float distanceOut = length((at - p) / PIXEL);
  float outside = smoothstep(0.0, 96.0, distanceOut);
  vec3 here = mix(texture(life, p).rgb, vec3(1.0, 0.0, 0.0), outside);
  float wet = smoothstep(0.03, 0.3, here.r);
  float fresher = texture(mask, p).a;
  if (distanceOut > 0.0) {
    // Soften the boundary between restored and grey water beyond the painting.
    vec2 spread = min(distanceOut, 180.0) * 0.42 * PIXEL;
    fresher = 0.5 * fresher + 0.25 * (textureLod(mask, p - spread, 0.0).a + textureLod(mask, p + spread, 0.0).a);
  }
  vec4 air = mix(airBase, airFresh, fresher);
  vec3 shine = mix(shineBase, shineFresh, fresher);

  // Two swells cross each other. Near the shore they are small.
  vec4 swellA = vec4(0.5), swellB = vec4(0.5);
  vec2 push = vec2(0.0);
  if (wet > 0.0) {
    swellA = ${cloth(2.4, 6, '0.012, 0.008')};
    swellB = ${cloth(3.9, 9, '-0.010, 0.013')};
    push = (vec2(swellA.r + swellB.g, swellA.g + swellB.r) - 1.0) * vec2(15.0, 9.0) * wet;
  }
  // Gusts cross the island and bend the crowns. Leaves tremble on top of that.
  if (here.g > 0.01) {
    float gust = smoothstep(0.35, 0.75, ${cloth(1.1, 0.7, '-0.035, -0.008')}.r);
    float sway = sin(time * 1.25 + at.x * 34.0 + at.y * 9.0) * (0.45 + gust) + gust * 0.9;
    float tremble = sin(time * 4.1 + at.x * 260.0 + at.y * 170.0) * (0.25 + gust * 0.6);
    push += vec2(sway * 3.7 + tremble * 0.65, tremble * 0.65) * here.g;
  }
  vec2 q = p + push * PIXEL;
  // Water never carries a piece of the shore along.
  if (wet > 0.0) q = mix(p, q, max(1.0 - wet, smoothstep(0.02, 0.2, textureLod(life, q, 0.0).r)));
  vec3 c = vec3(0.0);
  // Carry the local water colour (including fog and unrestored areas) out to sea.
  // Widen the sample gradually, without stretching individual pixels into stripes.
  float blur = log2(1.0 + min(distanceOut, 210.0) * 0.36);
  if (fresher < 1.0) c = textureLod(base, q, detail.x + blur).rgb * (1.0 - fresher);
  if (fresher > 0.0) c += textureLod(fresh, q, detail.y + blur).rgb * fresher;

  if (wet > 0.0) {
    if (outside > 0.0) {
      c *= 1.0 + outside * (0.22 * swellA.g + 0.16 * swellB.r - 0.23);
    }
    // Bright lines wander over the open water, and here and there the light catches a wave.
    float line = 1.0 - abs(swellA.r + swellB.r - 1.0) * 5.0;
    c += shine * smoothstep(0.55, 1.0, line) * wet * (0.02 + 0.045 * air.w);
    float bright = smoothstep(0.42, 0.62, swellB.g);
    if (bright > 0.0) {
      float spark = ${cloth(9, 21, '0.02, -0.013')}.b * ${cloth(12, 17, '-0.017, -0.021')}.b;
      c += shine * smoothstep(0.50, 0.66, spark) * wet * air.w * bright * 0.75;
    }
    // Foam washes in and out along the shore.
    float wash = here.r * 13.0 + time * 0.9 + swellA.g * 3.0;
    float foam = smoothstep(0.72, 1.0, sin(wash)) * smoothstep(0.10, 0.2, here.r) * (1.0 - smoothstep(0.34, 0.62, here.r));
    c += mix(vec3(0.8), shine, 0.4) * foam * here.b * (0.16 + 0.18 * swellB.r) * (0.35 + dot(c, vec3(0.6)));
  }
  // The brook runs down the hill.
  if (wet < 1.0 && here.b > 0.01) {
    float run = textureLod(cloth, vec2(p.x * 30.0, p.y * 11.0 - time * 0.42), grain + ${Math.log2(30).toFixed(3)}).g;
    c += (run - 0.5) * here.b * (1.0 - wet) * 0.5 * (0.3 + dot(c, vec3(0.4)));
  }

  // Shadows of clouds drift over land and sea.
  if (air.x > 0.0) c *= 1.0 - smoothstep(0.50, 0.70, ${cloth(0.85, 0.6, '-0.0085, -0.002')}.r) * air.x * vec3(1.0, 0.94, 0.82);
  // Banks of fog.
  if (air.y > 0.0) {
    float bank = smoothstep(0.36, 0.74, ${cloth(0.9, 1.5, '0.010, 0.001')}.r * 0.6 + ${cloth(1.7, 2.6, '-0.006, 0.002')}.g * 0.4);
    c = mix(c, vec3(0.92, 0.945, 0.95), bank * air.y * (0.22 + 0.3 * wet));
  }
  // Curtains of northern lights shine back from the sea.
  if (air.z > 0.0) {
    float curtain = textureLod(cloth, vec2(at.x * 1.6 + time * 0.012, time * 0.009), 0.0).r;
    float ray = textureLod(cloth, vec2(at.x * 7.0 - time * 0.02, time * 0.02), max(0.0, grain + ${Math.log2(7).toFixed(3)})).g;
    float glow = smoothstep(0.42, 0.75, curtain) * (0.5 + ray);
    c += mix(vec3(0.10, 0.55, 0.36), vec3(0.34, 0.2, 0.6), smoothstep(0.35, 0.7, textureLod(cloth, vec2(at.x + 0.4, time * 0.006), 0.0).g)) * glow * air.z * (0.10 + 0.42 * wet) * (0.35 + abs(at.y - 0.5));
  }
  colour = vec4(c, 1.0);
}`

/** A soft pattern that repeats without a seam. The third part is finer and sharper than the first two. */
export function weave(): Uint8Array {
  const data = new Uint8Array(CLOTH * CLOTH * 4).fill(255)
  const part = (channel: number, first: number, octaves: number): void => {
    const sum = new Float32Array(CLOTH * CLOTH)
    let low = Infinity, high = -Infinity
    for (let o = 0, cells = first, loud = 1; o < octaves; o++, cells *= 2, loud /= 2) {
      const knots = Float32Array.from({ length: cells * cells }, Math.random)
      // Between which two knots each dot lies, and how near the second one. Across and down it is the same.
      const between = Array.from({ length: CLOTH }, (_, x) => { const u = (x / CLOTH) * cells, i = Math.floor(u); return { i, next: (i + 1) % cells, s: (u - i) ** 2 * (3 - 2 * (u - i)) } })
      for (const [y, { i: j, next: below, s: t }] of between.entries()) for (let x = 0; x < CLOTH; x++) {
        const { i, next, s } = between[x]!
        sum[y * CLOTH + x]! += loud * ((knots[j * cells + i]! * (1 - s) + knots[j * cells + next]! * s) * (1 - t) + (knots[below * cells + i]! * (1 - s) + knots[below * cells + next]! * s) * t)
      }
    }
    for (const v of sum) {
      if (v < low) low = v
      if (v > high) high = v
    }
    for (let i = 0; i < sum.length; i++) data[i * 4 + channel] = ((sum[i]! - low) / (high - low)) * 255
  }
  part(0, 4, 4)
  part(1, 5, 4)
  part(2, 32, 2)
  return data
}

type Upload = { texture: WebGLTexture; width: number }
const UNITS = { base: 0, fresh: 1, mask: 2, life: 3, cloth: 4 } as const

/** The painting with waves, wind, drifting clouds and fog, drawn by the graphics processor. */
export class LivingPainter implements Painter {
  readonly living = true
  private readonly canvas: HTMLCanvasElement
  private readonly gl: WebGL2RenderingContext
  private readonly cloth = weave()
  private looks: Scenery | null = null
  private loading?: Scenery
  private generation = 0
  private uploads = new Map<Look | 'life', Upload>()
  private maskTexture: WebGLTexture | null = null
  private spread = -1
  private places = new Map<string, WebGLUniformLocation | null>()

  constructor(canvas: HTMLCanvasElement, gl: WebGL2RenderingContext, repaint: () => void) {
    this.canvas = canvas
    this.gl = gl
    this.begin()
    // The system may take the graphics away, on phones often after a pause. Then everything is made again.
    canvas.addEventListener('webglcontextlost', (event) => {
      event.preventDefault()
      this.generation++
    })
    canvas.addEventListener('webglcontextrestored', () => {
      this.uploads.clear()
      this.begin()
      const { looks } = this
      if (looks) void persist(async () => { if (this.looks === looks) await this.prepare(looks) }).then(repaint)
    })
  }
  private begin(): void {
    const { gl } = this
    const program = useProgram(gl, FRAGMENT, UNITS)
    this.places = new Map(['lies', 'detail', 'time', 'grain', 'airBase', 'airFresh', 'shineBase', 'shineFresh'].map((name) => [name, gl.getUniformLocation(program, name)]))
    this.maskTexture = newTexture(gl, UNITS.mask, gl.CLAMP_TO_EDGE, gl.LINEAR)
    this.spread = -1
    newTexture(gl, UNITS.cloth, gl.REPEAT, gl.LINEAR_MIPMAP_NEAREST)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, CLOTH, CLOTH, 0, gl.RGBA, gl.UNSIGNED_BYTE, this.cloth)
    gl.generateMipmap(gl.TEXTURE_2D)
  }
  private async upload({ island, fresh }: Scenery, name: Look | 'life'): Promise<Upload> {
    const { gl } = this, picture = await (name === 'life' ? loadUnpacked(island.life) : paintingOf(name, island)), { width } = picture
    let texture: WebGLTexture | undefined
    try {
      texture = newTexture(gl, UNITS.base, gl.CLAMP_TO_EDGE, gl.LINEAR_MIPMAP_LINEAR)
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, picture)
      gl.generateMipmap(gl.TEXTURE_2D)
      if (name === fresh) {
        if (this.looks && this.looks.fresh !== fresh) await finishPainting(gl)
        keepPreview(name, island, picture)
      } else picture.close()
      return { texture, width }
    } catch (error) {
      picture.close()
      if (texture) gl.deleteTexture(texture)
      throw error
    }
  }
  async prepare(looks: Scenery): Promise<void> {
    if (this.gl.isContextLost()) throw new Error('Graphics unavailable')
    const generation = this.generation
    this.loading = looks
    const next = this.looks?.island === looks.island ? this.uploads : new Map<Look | 'life', Upload>()
    await renew<Look | 'life', Upload>(next, [looks.base, looks.fresh, 'life'], (name) => this.upload(looks, name),
      ({ texture }) => this.gl.deleteTexture(texture),
      () => generation === this.generation && this.loading === looks && !this.gl.isContextLost())
    if (next !== this.uploads) for (const old of this.uploads.values()) this.gl.deleteTexture(old.texture)
    this.uploads = next
    this.looks = looks
  }
  finishFrame(): Promise<void> { return finishPainting(this.gl) }
  resize(ratio: number): void {
    fitTo(this.canvas, { width: innerWidth, height: innerHeight }, ratio)
  }
  paint({ screen, left, top, width, height, looks, mask, spread, time, hidden }: Frame): void {
    const { gl, canvas } = this, base = this.uploads.get(looks.base), fresh = this.uploads.get(looks.fresh), life = this.uploads.get('life')
    if (!base || !fresh || !life || gl.isContextLost()) return
    const ratio = canvas.width / screen.width
    for (const [name, { texture }] of Object.entries({ base, fresh, life })) {
      gl.activeTexture(gl.TEXTURE0 + UNITS[name as 'base' | 'fresh' | 'life'])
      gl.bindTexture(gl.TEXTURE_2D, texture)
    }
    if (spread !== this.spread) {
      gl.activeTexture(gl.TEXTURE0 + UNITS.mask)
      gl.bindTexture(gl.TEXTURE_2D, this.maskTexture)
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, mask)
      this.spread = spread
    }
    gl.viewport(0, 0, canvas.width, canvas.height)
    const place = (name: string): WebGLUniformLocation | null => this.places.get(name) ?? null
    gl.uniform4f(place('lies'), left * ratio, canvas.height - (top + height) * ratio, width * ratio, height * ratio)
    const finer = (painting: Upload): number => Math.max(0, Math.log2(painting.width / (width * ratio)) - 0.35)
    gl.uniform2f(place('detail'), finer(base), finer(fresh))
    gl.uniform1f(place('time'), time)
    gl.uniform1f(place('grain'), Math.log2(CLOTH / (width * ratio)))
    for (const [name, look] of [['Base', looks.base], ['Fresh', looks.fresh]] as const) {
      const { clouds, fog, aurora, glitter, shine } = MOODS[look]
      gl.uniform4f(place(`air${name}`), clouds, fog, aurora, glitter)
      gl.uniform3f(place(`shine${name}`), ...shine)
    }
    if (!hidden) { gl.drawArrays(gl.TRIANGLES, 0, 3); return }
    gl.enable(gl.SCISSOR_TEST)
    for (const part of around(hidden, screen)) {
      const [x, y, right, bottom] = [part.x, part.y, part.x + part.width, part.y + part.height].map((v) => Math.round(v * ratio)) as [number, number, number, number]
      gl.scissor(x, canvas.height - bottom, right - x, bottom - y)
      gl.drawArrays(gl.TRIANGLES, 0, 3)
    }
    gl.disable(gl.SCISSOR_TEST)
  }
}
