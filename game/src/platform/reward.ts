import type { RewardOutcome } from './platform.ts'

export type AdCallbacks = { adStarted(): void; adFinished(): void; adError(error: unknown): void }

/**
 * Wraps one callback-style ad request. Settles exactly once: finished pays, everything else does not.
 * A request that never answers is released after the start or finish limit, so the game cannot freeze.
 */
export function runRewardRequest(
  request: (callbacks: AdCallbacks) => void,
  hooks: { started(): void; ended(): void },
): Promise<RewardOutcome> {
  return new Promise((resolve) => {
    let settled = false
    let started = false
    let timer = setTimeout(() => settle('declined'), 10_000)
    const settle = (outcome: RewardOutcome): void => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      resolve(outcome)
      if (started) {
        try { hooks.ended() } catch { /* Audio recovery must not block the next request. */ }
      }
    }
    try {
      request({
        adStarted: () => {
          if (settled || started) return
          started = true
          clearTimeout(timer)
          timer = setTimeout(() => settle('declined'), 120_000)
          hooks.started()
        },
        adFinished: () => settle('granted'),
        adError: () => settle('declined'),
      })
    } catch {
      settle('declined')
    }
  })
}
