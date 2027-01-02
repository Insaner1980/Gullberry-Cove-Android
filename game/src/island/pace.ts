/** A frame that took longer than this, in milliseconds, has missed a beat of a screen with 60 pictures a second. */
const SLOW = 24
/** A pause is no slow frame: another tab, or a picture that is unpacked. */
const PAUSE = 250
/** Milliseconds that are looked at together, and the share of slow frames that is too much. Single slow frames happen on every device. */
const WATCHED = 1500
const TOO_MANY = 0.25
/** After something large was loaded, or when a level begins, even a fast device stutters for a moment, which says nothing about how it does later. */
const SETTLING = 1500
const TILE_FLIGHT = 210
const PICK_PAUSE = 550

/** What the island may cost, from the best to the cheapest: dots for each pixel, and milliseconds between two paintings and between two pictures of the animals. Both fall on the same frames, so the screen rests in between. */
export const STEPS = [
  { dots: 2, every: 30, animals: 0 },
  { dots: 1.4, every: 30, animals: 30 },
  { dots: 1, every: 60, animals: 30 },
  { dots: 1, every: Infinity, animals: 30 },
] as const

/** Watches the time between frames and gives way on slow devices, step by step and never back, so the picture does not flicker between two states. A phone that saves its battery also shows fewer frames, and a still painting is right for it. */
export class Pace {
  private at = 0
  private last = 0
  private lastSlow = -Infinity
  private lastTap = -Infinity
  private frames = 0
  private slow = 0
  private spent = 0
  get step(): (typeof STEPS)[number] { return STEPS[this.at]! }
  /** Limit background work on a still view. Camera moves and rewards bypass this limit. */
  idleInterval(behindBoard: boolean): number {
    if (behindBoard) return this.at > 0 ? 125 : 66
    return this.at > 0 ? 50 : 30
  }
  /** On a busy screen let the tile move first. While it flies and settles, draw
   * the background at the slower interval, even if several taps follow. */
  tap(now: number): void { this.lastTap = now }
  /** Keep large canvas updates out of a burst of picks on a busy board. */
  picking(now: number, lived: number): boolean {
    const since = now - this.lastTap
    if (this.at === 0) return since < 360 && now - this.lastSlow < 600
    // A match adds its patch after 365 ms, while the flash is still on screen.
    // During continuous picks let it catch up once a second after the tile lands.
    return since < PICK_PAUSE && (since < TILE_FLIGHT || now - lived < 1000)
  }
  /** Skip the intermediate allocation during a burst. If the board stays slow,
   * resize straight to the final resolution once the tile has landed. */
  canResize(now: number): boolean {
    return now - this.lastTap >= (this.at === 1 ? PICK_PAUSE : TILE_FLIGHT)
  }
  waitForTile(now: number, lived: number): boolean {
    const since = now - this.lastTap
    if (since >= 600 || (this.at === 0 && now - this.lastSlow > 600)) return false
    return now - lived < (since < 50 ? 150 : 60)
  }
  /** Looks away for a moment, because something large just happened. Does not start better than `other`, which knows the device already. */
  settle(other?: Pace): void {
    if (other) this.at = Math.max(this.at, other.at)
    this.frames = this.slow = 0
    this.lastSlow = this.lastTap = -Infinity
    this.spent = -SETTLING
  }
  /** Gives true when the step has changed. */
  watch(now: number): boolean {
    const gap = now - this.last
    this.last = now
    if (gap > PAUSE || gap <= 0) return false
    if (gap > SLOW) this.lastSlow = now
    this.spent += gap
    if (this.spent <= 0) return false
    this.frames++
    if (gap > SLOW) this.slow++
    if (this.spent < WATCHED) return false
    // A board can miss every fifth frame during a run of picks without ever
    // crossing the island's threshold. Give the moving tiles priority sooner.
    const slow = this.slow / this.frames > (now - this.lastTap < WATCHED ? 1 / 6 : TOO_MANY)
    this.frames = this.slow = this.spent = 0
    if (!slow || this.at === STEPS.length - 1) return false
    this.at++
    return true
  }
}
