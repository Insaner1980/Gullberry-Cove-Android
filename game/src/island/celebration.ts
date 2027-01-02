import type { Progress } from '../save/progress.ts'
import type { Look } from '../content/seasons.ts'

type Pen = CanvasRenderingContext2D
type Draw = (name: string, x: number, y: number, width: number, angle?: number) => void

/** A flock lifts from the pier. The wing tips rise, fold, then glide. */
export function fly(pen: Pen, x: number, y: number, phase: number): void {
  const lift = Math.sin(phase) * 7 - 3
  pen.save()
  pen.translate(x, y)
  pen.fillStyle = '#fff9e6'
  pen.strokeStyle = '#384355'
  pen.lineWidth = 0.7
  pen.beginPath()
  pen.moveTo(-19, lift)
  pen.quadraticCurveTo(-8, lift - 5, 0, -1)
  pen.quadraticCurveTo(8, lift - 5, 19, lift)
  pen.quadraticCurveTo(8, lift - 1, 1, 3)
  pen.lineTo(-1, 3)
  pen.quadraticCurveTo(-8, lift - 1, -19, lift)
  pen.fill()
  pen.stroke()
  pen.restore()
}

function rowBoat(pen: Pen, draw: Draw, t: number): void {
  const x = 420 + 156 * Math.sin(t * 0.32), y = 806 + 3 * Math.sin(4 * t)
  pen.strokeStyle = '#d7ffffbb'
  pen.lineWidth = 2
  for (let i = 1; i < 4; i++) {
    pen.beginPath()
    pen.ellipse(x - 15 * i, y, 35 + 8 * i, 3 * i, 0, 0, Math.PI * 2)
    pen.stroke()
  }
  draw('oars', x, y, 78, 0.045 * Math.sin(4 * t))
}

function dive(pen: Pen, draw: Draw, t: number): void {
  const jump = Math.min(1, t / 1.15)
  if (jump < 1) draw('saga', 1115 - jump * 58, 702 + 56 * jump - 32 * Math.sin(jump * Math.PI), 42, -jump * 0.5)
  const splash = Math.max(0, t - 1.1)
  if (splash < 1.2) {
    pen.fillStyle = '#dafcff'
    for (let i = -7; i <= 7; i++) {
      const height = 50 + 13 * (i % 3)
      pen.beginPath()
      pen.arc(1057 + i * 7 * splash, 757 - height * splash * (1.2 - splash) * 2, 3 * (1.2 - splash), 0, 2 * Math.PI)
      pen.fill()
    }
  }
  pen.strokeStyle = '#d1f6ff'
  pen.lineWidth = 2
  pen.beginPath()
  pen.ellipse(1057, 758, 18 + 32 * Math.min(1, splash), 3 + 4 * Math.min(1, splash), 0, 0, Math.PI * 2)
  pen.stroke()
}

function cafe(draw: Draw, t: number, enter: number, party: boolean): void {
  draw('cafe-easel', 940, 530, 55 * enter, 0.2 * (1 - enter))
  for (const [i, name] of ['nadia', 'magnus', 'hilda'].entries()) {
    const sway = Math.sin(t * 6 + i * 2)
    draw(name, 796 + 43 * i + (party ? 7 * sway : 40 * Math.max(0, 1 - t)), 517 - (party ? Math.abs(sway) * 9 : 0), 41, sway * 0.09)
  }
}

function hillside(draw: Draw, place: number, t: number, enter: number, arc: number): void {
  if (place === 4) {
    draw('wooden-kite', 496 + enter * 53, 270 - 110 * enter + 7 * Math.sin(t * 3), 49, 0.2 * Math.sin(t * 4))
    draw('pip', 397, 264, 46)
    draw('squirrel', 454, 274 - 12 * Math.abs(Math.sin(t * 4)), 30)
  }
  if (place === 5) {
    for (let i = 0; i < 3; i++) draw('window-basket', 664 + i * 59, 374 - i * 4, 29 * Math.min(1, Math.max(0, 3 * enter - i)))
    draw('swallow', 642 + 95 * Math.sin(t * 1.1), 259 + 12 * Math.cos(t * 4), 35, Math.sin(t * 4) * 0.18)
  }
  if (place === 7) {
    draw('gear-sculpture', 1245, 503, 56, enter * Math.PI * 2)
    draw('rosa', 1330 + 34 * Math.cos(t * 1.4), 472 - 3 * Math.abs(Math.sin(t * 7)), 42)
  }
  if (place === 8) {
    for (let i = 0; i < 3; i++) draw('swallow', 712 + 195 * enter - i * 38, 148 - 85 * arc + i * 18, 30, -0.3 + enter * 0.6)
    draw('magnus', 847, 205, 54)
  }
}

function lighthouse(pen: Pen, draw: Draw, t: number, arc: number): void {
  if (t < 5) for (let i = 0; i < 3; i++) fly(pen, 1250 + i * 43 + 92 * t, 181 - 41 * t - 30 * arc - i * 21, t * 8 + i)
  const x = 1458 + 60 * Math.sin(t * 0.3)
  draw('merchant', x, 165 + 3 * Math.sin(t * 3), 90, 0.05 * Math.sin(t * 3))
  if (t % 4 < 1.8 && t % 0.6 < 0.3) {
    pen.fillStyle = '#fff6a9'
    pen.beginPath()
    pen.arc(x, 101, 6, 0, Math.PI * 2)
    pen.fill()
  }
}

function buntingColours(look: Look): readonly string[] {
  if (look === 'winter' || look === 'aurora') return ['#fff8ca', '#83eeff', '#bdc3ff']
  if (look === 'autumn' || look === 'sunset') return ['#fff5b4', '#ff9354', '#df5347']
  return ['#ffe476', '#e65e81', '#7fe0bf']
}

function bunting(pen: Pen, look: Look, t: number, party: boolean): void {
  const colours = buntingColours(look)
  for (const [x, y, length] of party ? [[620, 280, 390], [710, 402, 295], [396, 640, 380]] as const : [[913, 284, 208]] as const) {
    pen.strokeStyle = '#673c27'
    pen.lineWidth = 2
    pen.beginPath()
    pen.moveTo(x, y)
    pen.quadraticCurveTo(x + length / 2, y + 60, x + length, y)
    pen.stroke()
    for (let i = 1; i < 13; i++) {
      const pos = i / 13, left = x + length * pos, top = y + 120 * pos * (1 - pos)
      pen.fillStyle = colours[i % 3]!
      pen.beginPath()
      if (party) {
        pen.ellipse(left, top + 8, 6, 9, 0.2 * Math.sin(i + t * 3), 0, Math.PI * 2)
        pen.fill()
        pen.fillStyle = '#fff9c9'
        pen.beginPath()
        pen.arc(left, top + 8, 3, 0, Math.PI * 2)
      } else {
        pen.moveTo(left - 6, top)
        pen.lineTo(left + 6, top)
        pen.lineTo(left + 5 * Math.sin(i + t * 3), top + 16)
      }
      pen.fill()
    }
  }
}

export type Celebration = { place: number; party: boolean; rowing: boolean; speaker?: string }

/** All cutouts are anchored at the bottom centre, in painting pixels. */
export function celebrate(pen: Pen, draw: Draw, { place, party, rowing, speaker }: Celebration, t: number, look: Look): void {
  // The ten miniature scenes unfold within the existing victory timing.
  const enter = Math.max(0, Math.min(1, (t - 0.1) / 1.25))
  const arc = Math.sin(Math.PI * enter)
  if (rowing) rowBoat(pen, draw, t)
  if ((place === 0 || party) && t < 3) fly(pen, 310 + 140 * t, 712 - 50 * t - 60 * arc, t * 8)
  if (place === 1) {
    draw('towel-rail', 1014, 715, 48 * enter)
    if (speaker !== 'saga') dive(pen, draw, t)
  }
  if (place === 2) {
    draw('admiral', 205 + 190 * enter, 395 - arc * 62, 33, 0.4 * Math.cos(t * 11))
    for (let i = 0; i < 6; i++) draw('window-basket', 202 + 37 * i, 459 + 8 * Math.cos(i), 36 * Math.min(1, Math.max(0, t * 3 - i * 0.55)))
  }
  if (place === 3 || party) cafe(draw, t, enter, party)
  hillside(draw, place, t, enter, arc)
  if (place === 9 || party) lighthouse(pen, draw, t, arc)
  if (place === 6) {
    draw('market-parasol', 994, 400, 72 * enter)
    draw('crate-open', 1027, 411, 42)
  }
  if (place === 6 || party) bunting(pen, look, t, party)
}

/** Window cutouts and the chimney stay visible in every colour. */
const walls = new Path2D('M177 373 L177 273 219 231 278 304 278 376 263 376 242 401 226 402 214 386 Z M210 302 L247 305 247 365 208 360 Z M214 247 h25 v35 h-25 Z M297 317 L371 303 370 375 353 366 326 358 298 365 Z M317 312 L354 308 356 360 318 365 Z M440 303 L509 278 509 338 456 350 442 346 Z M458 287 L492 283 492 340 458 346 Z')
const roof = new Path2D('M225 214 L297 199 308 218 334 214 333 196 451 179 531 262 294 304 Z')
export function paintHouse(pen: Pen, choice: Progress['cottage'], draw: Draw): void {
  pen.save()
  pen.translate(550, 185)
  pen.scale(0.5, 0.5)
  if (choice.walls) {
    pen.fillStyle = choice.walls === 1 ? '#197e9dc4' : '#fabb4aaa'
    pen.fill(walls, 'evenodd')
  }
  if (choice.roof) {
    pen.fillStyle = choice.roof === 1 ? '#243451ac' : '#1f694ec4'
    pen.fill(roof)
  }
  pen.restore()
  if (choice.flowers) {
    draw('window-basket', 664, 374, 28)
    draw('window-basket', 718, 372, 26)
    draw('window-basket', 788, 364, 25)
  }
}
