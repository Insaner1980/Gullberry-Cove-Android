import { score, type Work } from './levels.ts'

self.onmessage = (event: MessageEvent<Work>) => {
  const result = score(event.data)
  self.postMessage('tiles' in event.data.trial ? result.wins : result)
}
