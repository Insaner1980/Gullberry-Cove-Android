import { afterEach, expect, it, vi } from 'vitest'
import { createPlatform } from '../../src/platform/android.ts'

function setup() {
  const postMessage = vi.fn()
  const bridge = { postMessage, onmessage: vi.fn<(event: { data: string }) => void>() }
  const android = createPlatform(bridge)
  const receive = (msg: object) => bridge.onmessage({ data: JSON.stringify(msg) })
  const hooks = { started: vi.fn(), ended: vi.fn() }
  receive({ status: 'free', ready: true })
  return { android, postMessage, receive, hooks }
}

afterEach(() => vi.useRealTimers())

it('releases an unanswered postcard and ignores its late reply', async () => {
  vi.useFakeTimers()
  const { android, postMessage, receive } = setup()
  const first = vi.fn(), second = vi.fn()
  android.savePhoto('one', first)
  await vi.advanceTimersByTimeAsync(120_000)
  expect(first).toHaveBeenCalledWith('failed')
  android.savePhoto('two', second, true)
  const [old, current] = postMessage.mock.calls.map(([text]) => JSON.parse(text).id)
  receive({ id: old, photo: 'saved' })
  expect(second).not.toHaveBeenCalled()
  receive({ id: current, photo: 'chooser' })
  await vi.advanceTimersByTimeAsync(120_000)
  expect(second).toHaveBeenCalledExactlyOnceWith('chooser')
})

it('settles and releases a reward even if sound recovery throws', async () => {
  const { android, receive, hooks } = setup()
  hooks.ended.mockImplementationOnce(() => { throw Error('Audio unavailable') })
  const reward = android.requestReward(hooks)
  receive({ id: 1, reward: 'started' })
  receive({ id: 1, reward: 'granted' })
  expect(await reward).toBe('granted')
  const next = android.requestReward(hooks)
  receive({ id: 2, reward: 'granted' })
  expect(await next).toBe('granted')
})

it('delivers the current screen once when preparation finishes in the background', () => {
  const { android, postMessage, receive } = setup()
  receive({ paused: true })
  android.island(12)
  expect(postMessage).not.toHaveBeenCalled()
  receive({ paused: false })
  receive({ paused: true })
  android.won(15)
  android.action('board')
  android.action('prepare')
  receive({ paused: false })
  receive({ paused: false })
  expect(postMessage.mock.calls.map(([text]) => JSON.parse(text))).toEqual([
    { action: 'island', level: 12 }, { action: 'board' }, { action: 'prepare' },
  ])
})

it('only a matching result pays, once, and only one request can run', async () => {
  const { android, postMessage, receive, hooks } = setup()
  const reward = android.requestReward(hooks)
  expect(await android.requestReward(hooks)).toBe('declined')
  expect(postMessage).toHaveBeenCalledTimes(1)
  receive({ id: 1, reward: 'started' })
  receive({ id: 1, reward: 'started' })
  receive({ id: 2, reward: 'declined' })
  receive({ id: 1, reward: 'granted' })
  receive({ id: 1, reward: 'granted' })
  expect(await reward).toBe('granted')
  expect(hooks.started).toHaveBeenCalledTimes(1)
  expect(hooks.ended).toHaveBeenCalledTimes(1)
})

it('recovers after missing start and dismissal, ignoring late callbacks', async () => {
  vi.useFakeTimers()
  const { android, receive, hooks } = setup()
  const first = android.requestReward(hooks)
  await vi.advanceTimersByTimeAsync(10000)
  expect(await first).toBe('declined')
  const second = android.requestReward(hooks)
  receive({ id: 1, reward: 'granted' })
  receive({ id: 2, reward: 'started' })
  await vi.advanceTimersByTimeAsync(120000)
  expect(await second).toBe('declined')
  expect(hooks.ended).toHaveBeenCalledOnce()
})

it('never accepts ad readiness while ownership is unresolved or verified', async () => {
  const { android, receive, postMessage, hooks } = setup()
  for (const status of ['checking', 'unavailable', 'pending', 'checkout', 'owned']) {
    receive({ status, ready: true })
    expect(await android.requestReward(hooks)).toBe('declined')
  }
  expect(postMessage).not.toHaveBeenCalled()
})
