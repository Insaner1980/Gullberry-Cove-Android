import { fitTo } from './camera.ts'
import type { Look, Looks } from '../content/seasons.ts'
import { paintingOf, renew } from './dye.ts'
import type { Frame, Painter } from './painter.ts'

/** Open water around the painting. */
const SEA = '#29414f'
const SEA_CLEAR = 'rgba(41, 65, 79, 0)'
const FADE = 110

/** The painting without movement, for browsers without WebGL. */
export class StillPainter implements Painter {
  readonly living = false
  private readonly canvas: HTMLCanvasElement
  private readonly pen: CanvasRenderingContext2D
  private readonly fresh = document.createElement('canvas')
  private readonly paintings = new Map<Look, ImageBitmap>()
  private looks?: Looks
  constructor(canvas: HTMLCanvasElement) { this.canvas = canvas; this.pen = canvas.getContext('2d')! }

  prepare(looks: Looks): Promise<void> {
    this.looks = looks
    return renew(this.paintings, Object.values(looks), paintingOf, (painting) => painting.close(), () => this.looks === looks)
  }
  resize(ratio: number): void {
    for (const canvas of [this.canvas, this.fresh]) fitTo(canvas, { width: innerWidth, height: innerHeight }, ratio)
  }
  paint({ left, top, width, height, looks, mask }: Frame): void {
    const { pen } = this, base = this.paintings.get(looks.base), freshest = this.paintings.get(looks.fresh)
    if (!base || !freshest) return
    const ratio = this.canvas.width / innerWidth
    pen.setTransform(ratio, 0, 0, ratio, 0, 0)
    pen.fillStyle = SEA
    pen.fillRect(0, 0, innerWidth, innerHeight)
    // The landscape helper column can extend past the painting. Continue the
    // open water along its lower edge, fading both sides of the join.
    const right = left + width
    if (right < innerWidth) {
      const strip = height * .034
      const span = innerWidth - right
      pen.save()
      pen.globalAlpha = .64
      for (let y = 0; y < innerHeight; y += strip) {
        const offset = (y * 1.7 % (width - span)) / width
        pen.drawImage(base, offset * base.width, base.height * .966, base.width * span / width, base.height * .034,
          right, y, span, strip + 1)
      }
      pen.restore()
    }
    pen.drawImage(base, left, top, width, height)
    const fresh = this.fresh.getContext('2d')!
    fresh.setTransform(ratio, 0, 0, ratio, 0, 0)
    fresh.globalCompositeOperation = 'copy'
    fresh.fillStyle = 'transparent'
    fresh.fillRect(0, 0, innerWidth, innerHeight)
    fresh.globalCompositeOperation = 'source-over'
    fresh.drawImage(mask, left, top, width, height)
    fresh.globalCompositeOperation = 'source-in'
    fresh.drawImage(freshest, left, top, width, height)
    pen.drawImage(this.fresh, 0, 0, innerWidth, innerHeight)
    this.fadeEdges(left, top, width, height)
  }
  /** Where the painting ends inside the screen it melts into open water. */
  private fadeEdges(left: number, top: number, width: number, height: number): void {
    const right = left + width, bottom = top + height
    const fade = (x0: number, y0: number, x1: number, y1: number): void => {
      const g = this.pen.createLinearGradient(x0, y0, x1, y1)
      g.addColorStop(0, SEA); g.addColorStop(1, SEA_CLEAR)
      this.pen.fillStyle = g
      this.pen.fillRect(Math.min(x0, x1) - (x0 === x1 ? innerWidth : 1), Math.min(y0, y1) - (y0 === y1 ? innerHeight : 1), x0 === x1 ? innerWidth * 3 : FADE + 1, y0 === y1 ? innerHeight * 3 : FADE + 1)
    }
    if (left > 0) fade(left, 0, left + FADE, 0)
    if (right < innerWidth) {
      fade(right, 0, right - FADE, 0)
      fade(right, 0, right + FADE, 0)
    }
    if (top > 0) fade(0, top, 0, top + FADE)
    if (bottom < innerHeight) fade(0, bottom, 0, bottom - FADE)
  }
}
