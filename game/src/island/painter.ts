import type { Scenery } from '../content/archipelago.ts'
import type { Size, Window } from './camera.ts'
import { LivingPainter } from './living.ts'
import { StillPainter } from './still.ts'

export type Frame = {
  screen: Size
  left: number; top: number; width: number; height: number
  looks: Scenery
  /** White where the fresh look has spread. `spread` rises whenever it changes. */
  mask: HTMLCanvasElement; spread: number
  /** Seconds, for everything that moves. */
  time: number
  /** The part of the screen that something else hides. It need not be painted. */
  hidden: Window | null
}
export interface Painter {
  /** Whether water and leaves move, so that it has to be painted all the time. */
  readonly living: boolean
  /** Makes the paintings of both looks ready, so that the next frame can show them at once. */
  prepare(looks: Scenery): Promise<void>
  /** Let queued GPU work finish before replacing the drawing buffer. */
  finishFrame?(): Promise<void>
  /** `ratio` is the number of dots for each pixel. */
  resize(ratio: number): void
  paint(frame: Frame): void
}

/** Moves the painting where the browser has a graphics processor for it. Elsewhere it stands still, and the game is the same. */
export function createPainter(canvas: HTMLCanvasElement, repaint: () => void): Painter {
  const pen = canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false, failIfMajorPerformanceCaveat: true })
  if (pen) {
    try { return new LivingPainter(canvas, pen, repaint) } catch (error) { console.warn('The painting stands still.', error) }
    // A canvas keeps its first kind of pen, so the still painting needs a new one.
    const fresh = canvas.cloneNode() as HTMLCanvasElement
    canvas.replaceWith(fresh)
    return new StillPainter(fresh)
  }
  return new StillPainter(canvas)
}
