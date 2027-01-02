import type { Pile, Tile } from '../puzzle/rules.ts'
import { h } from './dom.ts'

export const TILE_BASE = new URL('./tile-base.png', import.meta.url).href
/** Match the offset of the buttons, including half-tile overlaps. */
export const THICK = 0.055
/** From how many tiles on a pile is large, and its covered part is painted as one surface. */
export const LARGE = 36
const COLOURS: Record<string, [string, string]> = {
  parcel: ['#dcae74', '#c08a50'], ice: ['#f4fcff', '#499eca'], gift: ['#ffe9a3', '#f7bf4d'],
  wish: ['#fff6d2', '#f4bf52'], gold: ['#fff5b4', '#f39508'],
}

/** Paint the stationary part of a large pile as one surface. The actual
 * buttons still own hit testing, labels, hints and all playable tiles. */
export class Covered {
  readonly canvas = h('canvas', { class: 'covered-pile', 'aria-hidden': 'true' })
  private readonly pen = this.canvas.getContext('2d')
  private readonly order: Tile[]
  private readonly base: HTMLImageElement
  private readonly pictures: Map<string, HTMLImageElement | ImageBitmap>
  private question?: HTMLCanvasElement

  constructor(pile: Pile, base: HTMLImageElement, pictures: Map<string, HTMLImageElement | ImageBitmap>) {
    this.order = [...pile.tiles].sort((a, b) => a.z - b.z || a.y - b.y)
    this.base = base
    this.pictures = pictures
  }

  draw(pile: Pile, nodes: Map<number, HTMLButtonElement>, side: number, left: number, top: number, columns: number, rows: number, changed?: Tile[]): boolean {
    const pen = this.pen
    if (!pen) return false
    const width = (columns + 1) * side, height = (rows + 2) * side
    const ratio = Math.min(2, devicePixelRatio)
    const canvas = this.canvas
    const size = side * ratio
    if (!changed) {
      if (canvas.width !== Math.ceil(width * ratio)) canvas.width = Math.ceil(width * ratio)
      if (canvas.height !== Math.ceil(height * ratio)) canvas.height = Math.ceil(height * ratio)
      canvas.style.cssText = `width:${width}px;height:${height}px;left:${left - side / 2}px;top:${top - side * 1.5}px`
    }
    pen.save()
    if (changed) {
      // Include shadows and round outwards to avoid seams after repeated picks.
      pen.beginPath()
      for (const t of changed) {
        pen.rect(Math.floor(size * (0.2 + t.x / 2)), Math.floor(size * (1.2 + t.y / 2 - t.z * THICK)),
          Math.ceil(size * 1.6) + 1, Math.ceil(size * 1.6) + 1)
      }
      pen.clip()
    }
    pen.clearRect(0, 0, canvas.width, canvas.height)
    const unit = size / 100
    for (const t of this.order) {
      if (!pile.lying.has(t.id) || pile.isOpen(t)) continue
      if (changed && !changed.some(c => Math.abs(c.x - t.x) <= 3 && Math.abs((c.y - t.y) / 2 - (c.z - t.z) * THICK) < 1.65)) continue
      const style = nodes.get(t.id)!.classList
      const paper = t.wrap === 'parcel' ? 'parcel' : t.wrap === 'ice' ? 'ice' : style.contains('gilded') ? 'gold'
        : style.contains('wished') ? 'wish' : style.contains('gift') ? 'gift' : ''
      pen.setTransform(unit, 0, 0, unit, size * (0.5 + t.x / 2), size * (1.5 + t.y / 2 - t.z * THICK))
      if (!this.paint(pen, t, paper)) {
        pen.restore()
        return false
      }
    }
    pen.restore()
    return true
  }

  /** Draw directly in tile percentages. Copying a canvas per face stalls mobile GPUs. */
  private paint(pen: CanvasRenderingContext2D, t: Tile, paper: string): boolean {
    pen.drawImage(this.base, -22.75, -22.75, 145.5, 145.5)
    if (paper) {
      const fill = pen.createLinearGradient(23, 0, 77, 100)
      const [light, dark] = COLOURS[paper]!
      fill.addColorStop(0, light)
      fill.addColorStop(1, dark)
      pen.fillStyle = fill
      pen.beginPath()
      pen.roundRect(4, 4, 92, 92, 15)
      pen.fill()
    }
    if (paper === 'parcel') {
      pen.fillStyle = '#b3452f'
      pen.fillRect(6, 81, 88, 6)
      // Text on the visible canvas forces a style update during a pick.
      if (!this.question) {
        const mark = h('canvas', { width: 150, height: 150 })
        const ink = mark.getContext('2d')
        if (!ink) return false
        ink.fillStyle = '#fff1d0'
        ink.font = '800 90px Bitter, Georgia, serif'
        ink.textAlign = 'center'
        ink.fillText('?', 75, 100)
        this.question = mark
      }
      pen.drawImage(this.question, 0, 0, 100, 100)
    } else {
      const image = this.pictures.get(t.kind)
      if (!image) return false
      const scale = 82.45 / Math.max(image.width, image.height)
      const w = image.width * scale, h = image.height * scale
      pen.drawImage(image, 50 - w / 2, 50 - h / 2, w, h)
      if (t.wrap === 'rope') {
        for (const angle of [-38, 38]) {
          pen.save()
          pen.translate(50, 50)
          pen.rotate(angle * Math.PI / 180)
          pen.fillStyle = '#653719'
          pen.fillRect(-50, -8, 100, 16)
          pen.transform(1, 0, -.45, 1, 0, 0)
          pen.fillStyle = '#f3ce88'
          for (let x = -46; x < 46; x += 9) pen.fillRect(x, -8, 6, 16)
          pen.restore()
        }
      }
    }
    const shade = pen.createLinearGradient(0, 0, 0, 104)
    shade.addColorStop(0, '#1b14169e')
    shade.addColorStop(1, '#100d17b5')
    pen.fillStyle = shade
    pen.beginPath()
    pen.roundRect(1.5, 1.5, 97, 102.5, 16.5)
    pen.fill()
    // These are above the cover in the CSS version, too.
    if (t.wrap === 'ice' || t.wrap === 'lock' || t.wrap === 'key') {
      const art = this.pictures.get('wrap:' + t.wrap)
      if (!art) return false
      if (t.wrap === 'ice') pen.drawImage(art, -4, 14, 89, 89)
      if (t.wrap === 'lock') pen.drawImage(art, 18, 43, 63, 63)
      if (t.wrap === 'key') {
        pen.save()
        pen.shadowColor = '#fff3b0'
        pen.shadowBlur = 10 * pen.getTransform().a
        pen.drawImage(art, 44, -8, 64, 64)
        pen.restore()
      }
    }
    return true
  }
}
