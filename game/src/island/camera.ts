import { WORLD } from '../content/island.ts'

/** Which part of the painting the screen shows: the middle in shares of the painting, and its width in screens. */
export type Camera = { x: number; y: number; zoom: number }
export type Size = { width: number; height: number }
/** A point of the screen, or of the painting in shares. */
export type Spot = { x: number; y: number }
export type Window = Spot & Size

export const RATIO = WORLD.height / WORLD.width
/** How much of an upright screen the painting fills. Below it is open water, where the buttons are. */
const UPRIGHT = 0.90
/** The view of the home screen. An upright screen shows the middle of the island from top to bottom, with the buttons on the water below. */
export function wholeIsland({ width, height }: Size, pinewood = false): Camera {
  if (pinewood) {
    const across = Math.max(width, height * .78 / RATIO)
    return { x: width < height ? .56 : .5, y: height / 2 / (across * RATIO) + (width > height ? .07 : 0), zoom: across / width }
  }
  const across = width > height ? Math.max(width, height / RATIO) : (height * UPRIGHT) / RATIO
  return { x: width > height ? 0.5 : 0.477, y: width > height ? 0.5 : height / 2 / (across * RATIO), zoom: across / width }
}
/** Gives a canvas its dots. Even the same size again would throw its memory away and take new. */
export function fitTo(canvas: HTMLCanvasElement, { width, height }: Size, ratio: number): void {
  const across = Math.round(width * ratio), down = Math.round(height * ratio)
  if (canvas.width !== across) canvas.width = across
  if (canvas.height !== down) canvas.height = down
}
/** Where a point of the painting, in shares, is on the screen. */
export function project(camera: Camera, { width, height }: Size, x: number, y: number): Spot {
  const across = width * camera.zoom
  return { x: width / 2 + (x - camera.x) * across, y: height / 2 + (y - camera.y) * across * RATIO }
}
/** What is left of the screen around something that hides its middle: above, below, left and right of it. */
export function around({ x, y, width, height }: Window, screen: Size): Window[] {
  const right = x + width, bottom = y + height
  return [
    { x: 0, y: 0, width: screen.width, height: y }, { x: 0, y: bottom, width: screen.width, height: screen.height - bottom },
    { x: 0, y, width: x, height }, { x: right, y, width: screen.width - right, height },
  ].filter((part) => part.width > 0 && part.height > 0)
}
