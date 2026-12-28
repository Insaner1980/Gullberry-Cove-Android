import type { Look } from '../content/seasons.ts'
import type { Size } from './camera.ts'

// Soft shafts shared by the moving curtains and their reflections.
function shaft(colour: string): HTMLCanvasElement {
  const canvas = document.createElement('canvas')
  canvas.width = 4
  canvas.height = 128
  const p = canvas.getContext('2d')!
  const g = p.createLinearGradient(0, 0, 0, 128)
  for (const [at, alpha] of [[0, '00'], [0.23, '09'], [0.55, '68'], [0.76, 'ed'], [0.82, '88'], [0.94, '0c'], [1, '00']] as const) g.addColorStop(at, colour + alpha)
  p.fillStyle = g
  p.fillRect(0, 0, 4, 128)
  return canvas
}
const lights = [shaft('#7a78fe'), shaft('#26d9ce'), shaft('#7dfaba')]

type Pen = CanvasRenderingContext2D

function aurora(pen: Pen, { width: w, height: h }: Size, t: number, wave: number): void {
  pen.fillStyle = 'rgba(10,12,60,' + wave * 0.3 + ')'
  pen.fillRect(0, 0, w, h)
  pen.globalCompositeOperation = 'screen'
  for (const [layer, light] of lights.entries()) {
    const rays = 96
    for (let i = 0; i < rays; i++) {
      const f = i / rays
      const y = 0.073 + layer * 0.016 + 0.04 * Math.sin(9 * f + t * 0.56 + layer * 0.31) + 0.022 * Math.sin(18 * f - t * 0.61)
      const height = 0.25 + 0.045 * Math.sin(31 * f + t + layer)
      const strength = 0.72 + 0.14 * Math.sin(3 * i + t) + 0.14 * Math.cos(13 * f + layer + t)
      pen.globalAlpha = (0.105 + 0.16 * wave) * strength
      pen.drawImage(light, f * w, (y - height * 0.76) * h, w / rays + 0.25, height * h)
      pen.globalAlpha *= 0.4
      pen.drawImage(light, f * w, (0.86 - y * 0.3) * h, w / rays + 0.25, 0.24 * h)
    }
  }
}

function sunlight(pen: Pen, { width: w, height: h }: Size, look: Look, t: number, cycle: number): void {
  const x = w * ((t % 43) / 43 * 1.8 - 0.4)
  const sun = pen.createLinearGradient(x, 0, x - w * 0.42, -h * 0.25)
  sun.addColorStop(0, '#fff0'); sun.addColorStop(0.34, '#17396315')
  sun.addColorStop(0.64, look === 'winter' ? '#d9fbff20' : '#ffeb9c21')
  sun.addColorStop(0.68, '#fff0'); sun.addColorStop(0.76, '#ffefae19'); sun.addColorStop(1, '#fff0')
  pen.fillStyle = sun
  pen.fillRect(0, 0, w, h)
  if (look === 'mist' || cycle > 57) {
    const fog = pen.createLinearGradient(0, h * 0.7, 0, h)
    fog.addColorStop(0, '#ffffff00'); fog.addColorStop(1, '#e1faff')
    pen.globalAlpha = look === 'mist' ? 0.27 : 0.22 * Math.sin((cycle - 57) * Math.PI / 27)
    pen.fillStyle = fog
    pen.fillRect(0, h * 0.7, w, h * 0.3)
  }
}

function rain(pen: Pen, { width: w, height: h }: Size, t: number, cycle: number): void {
  pen.globalAlpha = Math.sin((cycle - 34) * Math.PI / 9)
  pen.fillStyle = '#0c38562b'
  pen.fillRect(0, 0, w, h)
  pen.strokeStyle = '#dcfcff82'
  pen.beginPath()
  for (let i = 0; i < 86; i++) {
    const y = (t * 0.94 + i * 0.3571) % 1 * h, x = ((i * 0.618 + t * 0.22) % 1) * w
    pen.moveTo(x, y); pen.lineTo(x + 3, y + 11)
  }
  pen.stroke()
  const flash = Math.max(0, 1 - Math.abs(cycle - 39) * 3)
  if (flash) {
    const g = pen.createRadialGradient(w * 0.75, 0, 0, w * 0.75, 0, w * 0.35)
    g.addColorStop(0, '#e2e8ff'); g.addColorStop(1, '#efffff00')
    pen.globalAlpha = 0.34 * flash
    pen.fillStyle = g
    pen.fillRect(0, 0, w, h * 0.5)
  }
}

function finaleColour(look: Look): string {
  if (look === 'winter') return '#dbfaff'
  if (look === 'night') return '#998bff'
  return look === 'spring' || look === 'heather' ? '#ffb9cf' : '#ffbf52'
}

function finaleLight(pen: Pen, { width: w, height: h }: Size, look: Look, t: number, wave: number): void {
  pen.globalAlpha = wave
  pen.globalCompositeOperation = 'screen'
  const hue = finaleColour(look)
  const rays = pen.createRadialGradient(w * 0.48, 0, 0, w * 0.48, 0, w * 0.72)
  rays.addColorStop(0, hue + 'a0'); rays.addColorStop(1, hue + '00')
  pen.fillStyle = rays
  pen.fillRect(0, 0, w, h)
  pen.fillStyle = hue
  for (let i = 0; i < 46; i++) {
    const d = t * 2 + i
    pen.beginPath()
    pen.ellipse(((i * 0.618 + t * 0.046) % 1) * w, ((i * 0.2 + t * 0.28) % 1) * h, look === 'autumn' ? 8 : 4, 2.3, d, 0, 2 * Math.PI)
    pen.fill()
  }
}

/** Painted only over the open island, never over a puzzle. The night lights also reach the water. */
export function sky(pen: Pen, size: Size, look: Look, t: number, raining: boolean, finale?: number): void {
  pen.save()
  const wave = finale === undefined || finale > 3 ? 0 : Math.sin(Math.PI * finale / 3)
  if (look === 'aurora') aurora(pen, size, t, wave)
  else if (look !== 'night' && look !== 'grey') {
    const cycle = t % 84
    sunlight(pen, size, look, t, cycle)
    if (raining) rain(pen, size, t, cycle)
  }
  if (wave > 0 && look !== 'aurora') finaleLight(pen, size, look, t, wave)
  pen.restore()
}
