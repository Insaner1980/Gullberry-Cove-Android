/** Everything the game may ask of the site that hosts it. */
export type KeyValueStore = {
  get(key: string): string | null
  /** Throws when the value cannot be stored. */
  set(key: string, value: string): void
}

export type RewardOutcome = 'granted' | 'declined'

/** Local storage that reports failure instead of hiding it. */
export const browserStore: KeyValueStore = {
  get: (key) => window.localStorage.getItem(key),
  set: (key, value) => window.localStorage.setItem(key, value),
}
