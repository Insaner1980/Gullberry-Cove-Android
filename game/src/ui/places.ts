import { loadImage } from '../art/assets.ts'
import { WORLD } from '../content/island.ts'
import { PINEWOOD, type Scenery } from '../content/archipelago.ts'
import { drawFerry, drawMill } from '../island/pinewood.ts'
import { RATIO, type Window } from '../island/camera.ts'
import { partsOf } from '../island/dye.ts'
import { SAILS } from '../island/scene.ts'
import { h } from './dom.ts'

const THUMB = { width: 264, height: 156 }
/** The name covers the lower edge, so the place stands a little above the middle. */
const ABOVE = 0.4
/** Two places as pictures, as they will look after the next win. A tap chooses one and goes on. */
export function placeButtons(places: readonly number[], { island, fresh }: Scenery, choose: (place: number) => void): HTMLElement {
  const parts: Window[] = [], canvases: HTMLCanvasElement[] = []
  const choices = places.map((index) => {
    const { name, x, y, size } = island.places[index]!
    const canvas = h('canvas', { width: THUMB.width, height: THUMB.height, 'aria-hidden': 'true' })
    const width = size * 1.3, height = (width / RATIO) * (THUMB.height / THUMB.width)
    parts.push({ x: Math.max(0, Math.min(1 - width, x - width / 2)), y: Math.min(1 - height, Math.max(0, y - height * (island === PINEWOOD ? .5 : ABOVE))), width, height })
    canvases.push(canvas)
    return h('button', { type: 'button', class: 'place-choice', 'aria-label': `Next: ${name}`, onclick: () => choose(index) }, canvas, h('b', { text: name }))
  })
  void Promise.all([loadImage(island.rotor), island === PINEWOOD ? loadImage(PINEWOOD.ferry) : undefined]).then(async ([sails, ferry]) => {
    const pictures = await partsOf(fresh, parts, island)
    try {
      for (const [i, picture] of pictures.entries()) {
        const pen = canvases[i]!.getContext('2d')!, { x, y, width } = parts[i]!, unit = THUMB.width / width / WORLD.width
        pen.drawImage(picture, 0, 0, THUMB.width, THUMB.height)
        if (ferry) {
          pen.scale(unit, unit)
          pen.translate(-x * WORLD.width, -y * WORLD.height)
          drawMill(pen, sails, 0)
          drawFerry(pen, ferry)
          continue
        }
        const reach = SAILS.size * unit
        pen.drawImage(sails, (SAILS.x - x * WORLD.width) * unit - reach / 2, (SAILS.y - y * WORLD.height) * unit - reach / 2, reach, reach)
      }
    } finally { for (const picture of pictures) picture.close() }
  }).catch(() => undefined)
  return h('div', { class: 'place-choices', 'data-island': island.id }, ...choices)
}
