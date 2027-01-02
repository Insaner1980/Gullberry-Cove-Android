import { fitTo } from './camera.ts'
import type { Scenery } from '../content/archipelago.ts'
import type { Look } from '../content/seasons.ts'
import { paintingOf, renew } from './dye.ts'
import { CLOTH, weave } from './living.ts'
import type { Frame, Painter } from './painter.ts'

/** How far the edge of the painting melts into the open water around it. */
const FADE = 110
/** A copy this small keeps only the colours of the water, so its edge can go on without a pattern. */
const SMALL = { width: 48, height: 27 }
/** How strong the waves are on the open water. */
const SWELL = 0.25
/** The waves lie twice over each other, turned and larger the second time, so that their repetition does not show. */
const TURN = 0.42, GROWN = 2.3
const WAVES: DOMMatrix2DInit[] = [{}, { a: GROWN * Math.cos(TURN), b: GROWN * Math.sin(TURN), c: -GROWN * Math.sin(TURN), d: GROWN * Math.cos(TURN) }]

/** Waves as light and dark spots that repeat without a seam. */
function swells(): HTMLCanvasElement {
  const canvas = Object.assign(document.createElement('canvas'), { width: CLOTH, height: CLOTH }), dots = new ImageData(CLOTH, CLOTH), cloth = weave()
  for (let i = 0; i < cloth.length; i += 4) {
    const lift = (cloth[i]! + cloth[i + 2]!) / 510 - 0.5
    dots.data.fill(lift > 0 ? 255 : 0, i, i + 3)
    dots.data[i + 3] = Math.abs(lift) * 255 * SWELL
  }
  canvas.getContext('2d')!.putImageData(dots, 0, 0)
  return canvas
}

/** The painting without movement, for browsers without WebGL. */
export class StillPainter implements Painter {
  readonly living = false
  private readonly canvas: HTMLCanvasElement
  private readonly pen: CanvasRenderingContext2D
  private readonly fresh = document.createElement('canvas')
  private readonly small = Object.assign(document.createElement('canvas'), SMALL)
  private readonly smallFresh = Object.assign(document.createElement('canvas'), SMALL)
  private waves?: CanvasPattern
  private paintings = new Map<Look, ImageBitmap>()
  private looks?: Scenery
  private loading?: Scenery
  constructor(canvas: HTMLCanvasElement) { this.canvas = canvas; this.pen = canvas.getContext('2d')! }

  async prepare(looks: Scenery): Promise<void> {
    this.loading = looks
    const next = this.looks?.island === looks.island ? this.paintings : new Map<Look, ImageBitmap>()
    await renew(next, [looks.base, looks.fresh], look => paintingOf(look, looks.island), painting => painting.close(), () => this.loading === looks)
    if (next !== this.paintings) for (const old of this.paintings.values()) old.close()
    this.paintings = next
    this.looks = looks
  }
  resize(ratio: number): void {
    for (const canvas of [this.canvas, this.fresh]) fitTo(canvas, { width: innerWidth, height: innerHeight }, ratio)
  }
  paint({ left, top, width, height, looks, mask }: Frame): void {
    const { pen } = this, base = this.paintings.get(looks.base), freshest = this.paintings.get(looks.fresh)
    if (!base || !freshest) return
    const ratio = this.canvas.width / innerWidth
    const layer = this.fresh.getContext('2d')!
    const blend = (to: CanvasRenderingContext2D, scratch: CanvasRenderingContext2D, x: number, y: number, across: number, down: number): void => {
      to.globalCompositeOperation = 'copy'
      to.drawImage(base, x, y, across, down)
      to.globalCompositeOperation = 'source-over'
      scratch.globalCompositeOperation = 'copy'
      scratch.drawImage(mask, x, y, across, down)
      scratch.globalCompositeOperation = 'source-in'
      scratch.drawImage(freshest, x, y, across, down)
      to.save()
      to.resetTransform()
      to.drawImage(scratch.canvas, 0, 0)
      to.restore()
    }
    pen.setTransform(ratio, 0, 0, ratio, 0, 0)
    layer.setTransform(ratio, 0, 0, ratio, 0, 0)
    blend(pen, layer, left, top, width, height)
    if (left <= 0 && top <= 0 && left + width >= innerWidth && top + height >= innerHeight) return
    const small = this.small.getContext('2d')!
    small.imageSmoothingQuality = 'high'
    blend(small, this.smallFresh.getContext('2d')!, 0, 0, SMALL.width, SMALL.height)
    this.openSea(layer, left, top, width, height)
    pen.globalCompositeOperation = 'destination-out'
    this.fadeEdges(left, top, width, height)
    pen.globalCompositeOperation = 'destination-over'
    pen.drawImage(this.fresh, 0, 0, innerWidth, innerHeight)
    pen.globalCompositeOperation = 'source-over'
  }
  /** The water at each edge of the painting goes on to the edge of the screen, with its own colour and soft waves. */
  private openSea(pen: CanvasRenderingContext2D, left: number, top: number, width: number, height: number): void {
    // First the strips outside, which reach one pixel under the painting, then the middle over their seams.
    const parts = (start: number, length: number, dots: number, screen: number): [number, number, number, number][] => [
      [0, 1, 0, start + 1], [dots - 1, 1, start + length - 1, screen - start - length + 1], [0, dots, start, length]]
    pen.globalCompositeOperation = 'source-over'
    for (const [sx, sw, x, w] of parts(left, width, SMALL.width, innerWidth)) for (const [sy, sh, y, h] of parts(top, height, SMALL.height, innerHeight)) {
      if (w > 0 && h > 0) pen.drawImage(this.small, sx, sy, sw, sh, x, y, w, h)
    }
    const waves = pen.fillStyle = this.waves ??= pen.createPattern(swells(), 'repeat')!
    for (const turn of WAVES) {
      waves.setTransform(turn)
      pen.fillRect(0, 0, innerWidth, innerHeight)
    }
  }
  /** Takes away the edges of the painting that lie inside the screen, little by little. */
  private fadeEdges(left: number, top: number, width: number, height: number): void {
    const right = left + width, bottom = top + height
    const fade = (x0: number, y0: number, x1: number, y1: number): void => {
      const g = this.pen.createLinearGradient(x0, y0, x1, y1)
      g.addColorStop(0, '#000'); g.addColorStop(1, 'transparent')
      this.pen.fillStyle = g
      this.pen.fillRect(Math.min(x0, x1) - (x0 === x1 ? innerWidth : 1), Math.min(y0, y1) - (y0 === y1 ? innerHeight : 1), x0 === x1 ? innerWidth * 3 : FADE + 1, y0 === y1 ? innerHeight * 3 : FADE + 1)
    }
    if (left > 0) fade(left, 0, left + FADE, 0)
    if (right < innerWidth) fade(right, 0, right - FADE, 0)
    if (top > 0) fade(0, top, 0, top + FADE)
    if (bottom < innerHeight) fade(0, bottom, 0, bottom - FADE)
  }
}
