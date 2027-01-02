import atlas from './island-sprites.json' with { type: 'json' }

/** Relative to the page, so the game runs from any folder. */
export const artUrl = (path: string): string => `./art/${path}`
export const GOLDEN_SAIL = artUrl('golden-sail.svg')
export const findUrl = (object: string, art: '' | '-after' = ''): string => artUrl(`finds/${object}${art}.webp`)
/** Pictures of the interface that the code places. The style sheet has its own. */
export const UI_URL = {
  pip: artUrl('ui/pip.webp'), coin: artUrl('ui/coin.webp'), closedCrate: artUrl('ui/crate-closed.webp'), openCrate: artUrl('ui/crate-open.webp'),
  ice: artUrl('ui/ice.webp'), lock: artUrl('ui/lock.webp'), key: artUrl('ui/key.webp'),
}

const RETRY_MS = 1000
const RETRY_MOST_MS = 15_000
/** Does work that needs the connection again and again, with longer and longer pauses, until it succeeds. */
export async function persist<T>(work: () => Promise<T>, failed?: () => void): Promise<T> {
  for (let pause = RETRY_MS; ; pause = Math.min(pause * 2, RETRY_MOST_MS)) {
    try { return await work() } catch {
      failed?.()
      await new Promise((again) => setTimeout(again, pause))
    }
  }
}

/** Makes something once for each address. What has failed can be asked for again. */
function once<T>(made: Map<string, Promise<T>>, url: string, make: () => Promise<T>): Promise<T> {
  let pending = made.get(url)
  if (!pending) {
    pending = make()
    pending.catch(() => made.delete(url))
    made.set(url, pending)
  }
  return pending
}

const fetching = new Map<string, Promise<Blob>>()
const held = new Map<string, Blob>()
const addresses = new Map<string, string>()
/** The address of the copy in memory, once there is one. It is made when it is first needed, because each takes a slow phone a few milliseconds. */
export function heldUrl(url: string): string | undefined {
  const copy = held.get(url)
  if (copy && !addresses.has(url)) addresses.set(url, URL.createObjectURL(copy))
  return addresses.get(url)
}
/** Keeps a picture in memory, so play goes on when the connection breaks. */
export const hold = (url: string): Promise<Blob> => once(fetching, url, async () => {
  const response = await fetch(url)
  if (!response.ok) throw new Error(`Missing image ${url}`)
  const copy = await response.blob()
  held.set(url, copy)
  return copy
})

const images = new Map<string, Promise<HTMLImageElement>>()
function discard(url: string, copy: Blob): void {
  if (held.get(url) !== copy) return
  const address = addresses.get(url)
  if (address) URL.revokeObjectURL(address)
  addresses.delete(url)
  held.delete(url)
  fetching.delete(url)
}
export const loadImage = (url: string): Promise<HTMLImageElement> => once(images, url, async () => {
  const copy = await hold(url)
  return new Promise((resolve, reject) => {
    const image = new Image()
    image.onload = () => resolve(image)
    image.onerror = () => { discard(url, copy); reject(new Error(`Broken image ${url}`)) }
    image.src = heldUrl(url)!
  })
})
/** Loads a picture and unpacks it from its file. If the browser unpacks the picture itself, everything else waits meanwhile. */
export async function loadUnpacked(url: string): Promise<ImageBitmap> {
  const copy = await hold(url)
  try { return await createImageBitmap(copy) } catch (error) { discard(url, copy); throw error }
}

export const LIFE_URL = artUrl('life.webp')
export const SAILS_URL = artUrl('sails.webp')
export const ATLAS_URL = artUrl('island-sprites.webp')
export const VOYAGE_URL = artUrl('voyage.webp')
export const NEIGHBOURS_URL = artUrl('neighbours.webp')
const voyageNames = [
  'otters', 'stag', 'pup', 'whale',
  'merchant', 'oars', 'message', 'pearl',
  'fountain', 'rose-arch', 'hammock', 'lantern-bridge',
  'rose', 'falls', 'star', 'chart',
]
export const isVoyage = (name: string): boolean => voyageNames.includes(name)
const VOYAGE_ROWS = [[0, 314], [318, 302], [624, 312], [940, 312]] as const
const FRAMES = atlas.frames as unknown as Record<string, [number, number, number, number]>
export function frameOf(name: string): readonly [number, number, number, number] {
  const slot = voyageNames.indexOf(name)
  if (slot >= 0) {
    const x = [0, 314, 629, 944][slot % 4]!
    const [y, height] = VOYAGE_ROWS[Math.floor(slot / 4)]!
    return [x, y, 310, height]
  }
  const frame = FRAMES[name]
  if (!frame) throw new Error(`Unknown sprite ${name}`)
  return frame
}
export const hasFrame = (name: string): boolean => name in FRAMES || isVoyage(name)

/** WebView can evict the full sheet and decode it again when a helper becomes disabled.
 * Keep the five frequently repainted controls as individual pictures for this session. */
export async function prepareControls(): Promise<void> {
  const sheet = await loadUnpacked(artUrl('ui/treasure.webp'))
  try {
    const side = sheet.width / 4
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = Math.ceil(side)
    const pen = canvas.getContext('2d')
    if (!pen) return
    for (const [name, column, row] of [
      ['undo', 0, 0], ['magnet', 1, 0], ['shuffle', 2, 0], ['closed', 1, 1], ['open', 0, 1],
    ] as const) {
      pen.clearRect(0, 0, canvas.width, canvas.height)
      pen.drawImage(sheet, column * side, row * side, side, side, 0, 0, canvas.width, canvas.height)
      canvas.toBlob(copy => {
        if (!copy) return
        const key = `control:${name}`
        held.set(key, copy)
        document.documentElement.style.setProperty(`--${name}-art`, `url("${heldUrl(key)}") center / 100% 100%`)
      })
    }
  } finally { sheet.close() }
}

/** A tiny HUD icon can otherwise make WebView decode a whole sheet mid-pick.
 * Use the island's decoded pixels once. The normal sheet works until the crop is ready. */
export function cacheFrame(sheet: ImageBitmap, name: string): void {
  const [x, y, w, h] = frameOf(name)
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const pen = canvas.getContext('2d')
  if (!pen) return
  pen.drawImage(sheet, x, y, w, h, 0, 0, w, h)
  canvas.toBlob(copy => { if (copy) held.set(`frame:${name}`, copy) })
}

/** Inline style that shows one atlas frame inside a square box. */
export function atlasStyle(name: string, box: number): string {
  const [x, y, w, h] = frameOf(name)
  const voyage = isVoyage(name)
  const [pageW, pageH] = voyage ? [1254, 1254] as const : atlas.size as [number, number]
  const s = Math.min(box / w, box / h)
  const size = `width:${w * s}px;height:${h * s}px`
  const frame = heldUrl(`frame:${name}`)
  if (frame) return `${size};background:url("${frame}") center/100% 100% no-repeat`
  return `${size};background:var(${voyage ? '--voyage' : '--atlas'}) ${-x * s}px ${-y * s}px/${pageW * s}px ${pageH * s}px no-repeat`
}
