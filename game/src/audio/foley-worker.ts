import { renderFoley, type FoleyName } from './foley.ts'

self.onmessage = ({ data: name }: MessageEvent<FoleyName>) => {
  const samples = renderFoley(name)
  self.postMessage({ name, samples }, { transfer: [samples.buffer] })
}
