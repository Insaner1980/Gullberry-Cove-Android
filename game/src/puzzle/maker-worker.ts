import { score, type Work } from './levels.ts'

self.onmessage = (event: MessageEvent<Work>) => {
  const { tiles, wins, early } = score(event.data)
  self.postMessage('tiles' in event.data.trial ? { wins, early } : { tiles, wins, early })
}
