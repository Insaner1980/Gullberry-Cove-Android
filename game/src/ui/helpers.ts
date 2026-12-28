import { HELPER_NAMES, type Helper } from '../save/progress.ts'

/** The helpers of a level: how they look, from which level on they are there, and what one costs when none is left. */
export const HELPERS: Record<Helper, { name: string; from: number; price: number }> = {
  undo: { name: 'Undo', from: 2, price: 20 },
  magnet: { name: 'Magnet', from: 3, price: 80 },
  shuffle: { name: 'Shuffle', from: 4, price: 50 },
}
export const helpersAt = (level: number): readonly Helper[] => HELPER_NAMES.filter((name) => level >= HELPERS[name].from)
