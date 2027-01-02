import { describe, expect, it, vi } from 'vitest'
import { Sound } from '../../src/audio/audio.ts'
import { FOLEY_RATE as RATE, hasFoley, renderFoley } from '../../src/audio/foley.ts'
import { OBJECTS } from '../../src/content/objects.ts'
import { freshProgress } from '../../src/save/progress.ts'

it('shares pending sounds across level loads and retries after a worker failure', () => {
  const postMessage = vi.fn(), terminate = vi.fn(), set = vi.fn()
  class Renderer {
    static current: Renderer
    constructor() { Renderer.current = this }
    postMessage = postMessage
    terminate = terminate
    onerror!: () => void
    onmessage!: (event: { data: { name: string; samples: Float32Array } }) => void
  }
  vi.stubGlobal('Worker', Renderer)
  vi.stubGlobal('AudioBuffer', class { getChannelData() { return { set } } })
  vi.stubGlobal('window', globalThis)
  try {
    const sound = new Sound(freshProgress().settings)
    sound.prepare(['bell', 'bell'])
    sound.prepare(['bell', 'stool'])
    expect(postMessage.mock.calls).toEqual([['bell'], ['stool']])
    const samples = new Float32Array([0.25, 0.1])
    Renderer.current.onmessage({ data: { name: 'bell', samples } })
    expect(set).toHaveBeenCalledWith(samples)
    expect(terminate).not.toHaveBeenCalled()
    Renderer.current.onerror()
    sound.prepare(['bell', 'stool'])
    expect(postMessage.mock.calls).toEqual([['bell'], ['stool'], ['stool']])
    Renderer.current.onmessage({ data: { name: 'stool', samples } })
    expect(terminate).toHaveBeenCalledTimes(2)
  } finally { vi.unstubAllGlobals() }
})

/** How often the wave crosses zero in a second, a rough measure of how bright a sound is. */
const brightness = (data: Float32Array): number => data.reduce((n, v, i) => n + (i > 0 && v * data[i - 1]! < 0 ? 1 : 0), 0) / (data.length / RATE)
/** The share of the energy that falls in the first tenth of a second. */
const early = (data: Float32Array): number => {
  const energy = (part: Float32Array): number => part.reduce((sum, v) => sum + v * v, 0)
  return energy(data.subarray(0, RATE / 10)) / energy(data)
}

describe('sounds of the finds', () => {
  const names = Object.keys(OBJECTS).filter(hasFoley)
  const sounds = new Map(names.map((name) => [name as string, renderFoley(name, RATE)]))

  it('gives every find its own sound', () => {
    expect(names).toHaveLength(Object.keys(OBJECTS).length)
    expect(new Set([...sounds.values()].map((d) => d.join())).size).toBe(names.length)
  })
  it('keeps them short, clean and equally loud', () => {
    for (const [name, data] of sounds) {
      expect(data.every(Number.isFinite), name).toBe(true)
      const peak = data.reduce((m, v) => Math.max(m, Math.abs(v)), 0)
      expect(peak, name).toBeGreaterThan(0.4)
      expect(peak, name).toBeLessThan(0.9)
      expect(data.length / RATE, name).toBeLessThan(2)
      expect(Math.abs(data.at(-1)!), name).toBeLessThan(0.001)
    }
  })
  it('crumples paper, rings glass and knocks on wood', () => {
    const [paper, glass, wood] = ['newspaper', 'bottle', 'stool'].map((n) => sounds.get(n)!) as [Float32Array, Float32Array, Float32Array]
    expect(early(paper)).toBeLessThan(0.6)
    expect(early(wood)).toBeGreaterThan(0.8)
    expect(brightness(glass)).toBeGreaterThan(brightness(wood) * 3)
  })
})
