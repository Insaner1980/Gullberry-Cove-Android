import { describe, expect, it } from 'vitest'
import { hasFoley, renderFoley } from '../../src/audio/foley.ts'
import { OBJECTS } from '../../src/content/objects.ts'

const RATE = 22050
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
