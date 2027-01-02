import type { Island } from '../content/archipelago.ts'
import type { Look } from '../content/seasons.ts'

/** Finished paintings on the phone. A season lasts ten levels, and painting it again on every start took about half of the start.
 * They are no part of the progress: without them the seasons are only painted again. Everything that failed here counts as nothing kept. */
const PREFIX = 'finnvek.gullberryCove.paintings.'
/** Changes with the pictures and the shader that a season is made of, see `vite.config.ts`. */
const NAME = PREFIX + (import.meta.env.PAINTINGS_VERSION as string | undefined ?? 'dev')
const addressOf = (island: Island, look: Look): string => new URL(`./kept/${island.id}-${look}`, location.href).href

export async function recall(island: Island, look: Look): Promise<ImageBitmap | undefined> {
  try {
    const shelf = await caches.open(NAME), address = addressOf(island, look)
    const found = await shelf.match(address)
    if (!found) return undefined
    try { return await createImageBitmap(await found.blob()) } catch { await shelf.delete(address) }
  } catch { /* There is no such storage, or it is broken. */ }
  return undefined
}

/** Packs without loss, away from the thread that answers touches. */
function pack(picture: ImageBitmap): Promise<Blob> {
  const worker = new Worker(new URL('./kept-worker.ts', import.meta.url), { type: 'module' })
  return new Promise<Blob>((resolve, reject) => {
    worker.onmessage = ({ data }: MessageEvent<Blob | null>) => { if (data) resolve(data); else reject(new Error('The painting was not packed')) }
    worker.onerror = () => reject(new Error('The painting was not packed'))
    worker.postMessage(picture, [picture])
  }).finally(() => worker.terminate())
}

/** Keeps these looks and nothing else, so at most two paintings take room. `paint` gives a copy of its own. */
export async function keep(island: Island, looks: readonly Look[], paint: (look: Look) => Promise<ImageBitmap>): Promise<void> {
  try {
    for (const name of await caches.keys()) if (name.startsWith(PREFIX) && name !== NAME) await caches.delete(name)
    const shelf = await caches.open(NAME)
    const wanted = new Map(looks.map((look) => [addressOf(island, look), look]))
    for (const { url } of await shelf.keys()) if (!wanted.delete(url)) await shelf.delete(url)
    for (const [address, look] of wanted) await shelf.put(address, new Response(await pack(await paint(look))))
  } catch { /* There is no room, or the graphics were taken away. The next start paints again. */ }
}
