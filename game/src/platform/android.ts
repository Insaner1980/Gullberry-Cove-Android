import { browserStore, type RewardOutcome } from './platform.ts'
import { runRewardRequest, type AdCallbacks } from './reward.ts'

type Bridge = { postMessage(data: string): void; onmessage?: (event: { data: string }) => void }
declare global {
  interface Window { Cove?: Bridge; coveBack?: () => boolean }
}

export type Status = 'unavailable' | 'checking' | 'free' | 'checkout' | 'pending' | 'owned'
type Services = { status: Status; price?: string; breakReady?: boolean; canRestore?: boolean; privacy: boolean; ready: boolean }
export type Platform = ReturnType<typeof createPlatform>

export function createPlatform(bridge: Bridge | undefined = globalThis.window?.Cove) {
  let state: Services = { status: 'unavailable', privacy: false, ready: false }
  const listeners = new Set<() => void>()
  let pause: (paused: boolean) => void = () => undefined
  let sequence = 0
  let pending: AdCallbacks | undefined
  let photo: { id: string; finish(result: string): void } | undefined
  const post = (action: string, data = {}): boolean => {
    if (!bridge) return false
    try { bridge.postMessage(JSON.stringify({ action, ...data })); return true } catch { return false }
  }
  // Loading and animations can finish while Android ignores background messages.
  // Only screen state may be deferred, never a purchase, export or ad request.
  let paused = false
  const deferred: { action: string; data: object }[] = []
  function notify(action: string, data = {}): void {
    if (!paused) { post(action, data); return }
    if (action === 'board' || action === 'island') deferred.length = 0
    deferred.push({ action, data })
  }
  if (bridge) bridge.onmessage = ({ data }) => {
    let msg: Record<string, unknown>
    try { msg = JSON.parse(data) } catch { return }
    if (!msg || typeof msg !== 'object') return
    if (typeof msg.paused === 'boolean') {
      paused = msg.paused
      if (!paused) for (const event of deferred.splice(0)) post(event.action, event.data)
      pause(paused)
    }
    if (photo && msg.id === photo.id && typeof msg.photo === 'string') photo.finish(msg.photo)
    if (typeof msg.status === 'string' && ['unavailable', 'checking', 'free', 'checkout', 'pending', 'owned'].includes(msg.status)) {
      state = { status: msg.status as Status, price: typeof msg.price === 'string' ? msg.price : undefined,
        breakReady: msg.status === 'free' && msg.breakReady === true,
        canRestore: msg.canRestore !== false, privacy: msg.privacy === true, ready: msg.status === 'free' && msg.ready === true }
      listeners.forEach((draw) => draw())
    }
    if (pending && msg.id === sequence) {
      if (msg.reward === 'started') pending.adStarted()
      if (msg.reward === 'granted') pending.adFinished()
      if (msg.reward === 'declined' || msg.reward === 'dismissed') pending.adError(null)
    }
  }
  async function show(action: 'show' | 'break', hooks: { started(): void; ended(): void }): Promise<RewardOutcome> {
    if (pending) return 'declined'
    const id = ++sequence
    const result = await runRewardRequest((callbacks) => {
      pending = callbacks
      if (!post(action, { id })) callbacks.adError(null)
    }, hooks)
    pending = undefined
    return result
  }
  return {
    store: browserStore,
    get state() { return state },
    observe(draw: () => void) {
      listeners.add(draw)
      draw()
      return () => { listeners.delete(draw) }
    },
    ready(listener: (paused: boolean) => void) { pause = listener; post('ready') },
    island(level: number) { notify('island', { level }) },
    action(action: 'buy' | 'restore' | 'privacy' | 'board' | 'prepare' | 'clear') {
      if (action === 'board' || action === 'prepare' || action === 'clear') notify(action)
      else post(action)
    },
    async requestReward(hooks: { started(): void; ended(): void }): Promise<RewardOutcome> {
      return state.ready ? show('show', hooks) : 'declined'
    },
    won(level: number) {
      if (level >= 15 && state.status === 'free') notify('won', { level })
    },
    async betweenLevels() {
      if (state.breakReady) await show('break', { started() {}, ended() {} })
    },
    savePhoto(jpeg: string, done: (result: string) => void, share = false) {
      if (photo || jpeg.length > 4194304) return done('failed')
      const id = crypto.randomUUID()
      const timer = setTimeout(() => finish('failed'), 120_000)
      function finish(result: string): void {
        clearTimeout(timer)
        photo = undefined
        done(result)
      }
      photo = { id, finish }
      if (!post(share ? 'share' : 'photo', { id, jpeg })) finish('failed')
    },
  }
}

export const platform = createPlatform()
