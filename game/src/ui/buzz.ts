/** Short shakes of the phone. Only Chromium on Android has them, and not inside the page of another site. */
const PATTERNS = {
  set: [12],
  combo: [10, 28, 12],
  open: [10, 40, 10, 40, 50],
  mended: [20, 60, 20, 60, 70],
  win: [30, 70, 30, 70, 110],
} as const

let on = true
export const setBuzz = (value: boolean): void => { on = value }
/** A computer accepts the call too, but has nothing to shake. */
export const canBuzz = (): boolean => 'vibrate' in navigator && matchMedia('(pointer: coarse)').matches
export function buzz(name: keyof typeof PATTERNS): void { if (on && canBuzz()) navigator.vibrate([...PATTERNS[name]]) }
