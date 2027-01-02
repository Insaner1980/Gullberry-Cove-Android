import { platform } from '#platform'
import type { Scene } from '../island/scene.ts'
import { LOOK_TEXT, type Look } from '../content/seasons.ts'
import { paintingOf } from '../island/dye.ts'
import { h } from './dom.ts'
import { explore } from './gestures.ts'
import { icon } from './icons.ts'
import { openSheet } from './sheet.ts'

/** Panning and comparison only affect the preview. Exports keep the complete island. */
export function openPhoto(scene: Scene, season: Look | undefined, gallery: (Look | undefined)[]): void {
  const island = scene.island
  let index = gallery.indexOf(season)
  let pending = false
  let exporting = false
  const title = (): string => {
    const look = gallery[index]
    return look ? LOOK_TEXT[look].name : 'My island'
  }
  const note = h('p', { class: 'photo-note', role: 'status' })
  const photo = h('canvas', { role: 'img' })
  const backdrop = h('canvas', { class: 'photo-sky', width: 120, height: 68, 'aria-hidden': 'true' })
  const before = h('canvas', { class: 'original', 'aria-hidden': 'true', hidden: true })
  const slider = h('input', { type: 'range', min: 0, max: 100, value: 100, 'aria-label': 'Reveal restored island', oninput: compare })
  const divider = h('span', { class: 'divider', text: '↔', 'aria-hidden': 'true', hidden: true })
  const view = h('button', { type: 'button', class: 'print', 'aria-label': 'View without controls', hidden: true, onclick: toggle }, photo, before)
  divider.addEventListener('pointerdown', e => {
    e.stopPropagation()
    divider.setPointerCapture(e.pointerId)
  })
  divider.addEventListener('pointermove', e => {
    if (!divider.hasPointerCapture(e.pointerId)) return
    const box = stage.getBoundingClientRect()
    slider.value = String(100 * (box.right - e.x) / box.width)
    compare()
  })
  divider.addEventListener('click', e => e.stopPropagation())
  const stage = h('div', { class: 'photo-stage' }, view, divider)
  const gestures = explore(stage, view, step => { if (!sheet.classList.contains('only-photo')) void show(step) }, compare)
  function reveal(text: string, value: number): HTMLButtonElement {
    return h('button', { type: 'button', text, onclick: () => { slider.valueAsNumber = value; compare() } })
  }
  const row = h('div', { class: 'compare', hidden: true }, reveal('Before', 0), slider, reveal('Now', 100))
  function tool(name: Parameters<typeof icon>[0], label: string, run: () => void): HTMLButtonElement {
    return h('button', { type: 'button', class: 'round', 'aria-label': label, onclick: run }, icon(name))
  }
  const download = tool('save', 'Save photo', () => send(false))
  const share = tool('share', 'Share photo', () => send(true))
  function send(sharing: boolean): void {
    if (view.hidden || exporting) return
    exporting = share.disabled = download.disabled = true
    const done = (result: string): void => {
      exporting = share.disabled = download.disabled = false
      note.textContent = result === 'saved' ? 'Photo saved.' : result === 'cancelled' ? 'Save cancelled.' :
        result === 'chooser' ? '' : sharing ? 'Could not share photo.' : 'Could not save photo.'
    }
    try {
      const jpeg = photo.toDataURL('image/jpeg', 0.94).split(',')[1]
      if (jpeg) platform.savePhoto(jpeg, done, sharing)
      else done('failed')
    } catch { done('failed') }
  }
  const many = gallery.length > 1
  const album = h('div', { class: 'postcards', 'aria-label': 'Season postcards' })
  gallery.forEach((look, i) => {
    const canvas = h('canvas', { width: 192, height: 108, 'aria-hidden': 'true' })
    album.append(h('button', { type: 'button', onclick: () => void show(i - index) }, canvas, h('span', { text: look ? LOOK_TEXT[look].name : 'My island' })))
  })
  const fit = tool('expand', 'Fit whole picture', () => {
    const whole = stage.classList.toggle('fit')
    fit.lastElementChild!.textContent = whole ? 'Fill' : 'Fit'
    fit.setAttribute('aria-label', whole ? 'Fill screen' : 'Fit whole picture')
    gestures.reset()
  })
  for (const [button, label] of [[fit, 'Fit'], [download, 'Save'], [share, 'Share']] as const) button.append(h('span', { text: label }))
  const actions = h('div', { class: 'photo-actions', hidden: true }, fit)
  if (window.Cove) {
    actions.append(download, share, h('small', { class: 'export-hint', text: 'Save and share the full island without the comparison.' }))
  }
  const strip = h('div', { class: 'filmstrip', hidden: !many },
    tool('previous', 'Previous postcard', () => void show(-1)), album, tool('next', 'Next postcard', () => void show(1)))
  // The fitted print can finish resizing after its frame. Rotation also changes the strip's scroll axis.
  const layout = new ResizeObserver(() => {
    if (!view.hidden) compare()
    if (many) album.children[index]!.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  })
  layout.observe(view)
  layout.observe(album)
  openSheet({ title: title(), look: 'wide', content: [backdrop, stage, row, note, strip, actions],
    onClose: () => { layout.disconnect(); gestures.close() } })
  const sheet = view.closest('dialog')!
  sheet.querySelector('.sheet-head')!.insertBefore(tool('view', 'Hide controls', toggle), sheet.querySelector('.sheet-head .round'))
  function compare(): void {
    const cut = 100 - Number(slider.value)
    const box = view.getBoundingClientRect()
    const frame = stage.getBoundingClientRect()
    const x = frame.left + frame.width * cut / 100
    const reveal = box.width ? (x - box.left) * 100 / box.width : cut
    view.style.setProperty('--reveal', (cut === 100 || !cut ? cut : reveal) + '%')
    stage.style.setProperty('--reveal', cut + '%')
    view.classList.toggle('split', !before.hidden && cut !== 100 && cut !== 0)
  }
  async function thumbnails(): Promise<void> {
    for (const [i, canvas] of album.querySelectorAll('canvas').entries()) {
      if (!album.isConnected || scene.island !== island) break
      const season = gallery[i]
      if (!season) continue
      const image = await paintingOf(season, island)
      try { canvas.getContext('2d')!.drawImage(image, 0, 0, 192, 108) } finally { image.close() }
    }
  }
  function toggle(): void {
    const hidden = sheet.classList.toggle('only-photo')
    view.ariaLabel = hidden ? 'Show controls' : 'View without controls'
    compare()
    view.focus({ preventScroll: true })
  }
  async function show(step: number): Promise<void> {
    if (pending || exporting) return
    pending = true
    for (const button of strip.querySelectorAll('button')) button.disabled = true
    index = (index + step + gallery.length) % gallery.length
    sheet.querySelector('h2')!.textContent = sheet.ariaLabel = photo.ariaLabel = title()
    const selected = album.children[index]!
    for (const item of album.children) item.setAttribute('aria-pressed', String(item === selected))
    selected.scrollIntoView({ block: 'nearest', inline: 'nearest' })
    slider.value = many ? '75' : '100'
    compare()
    gestures.reset()
    divider.hidden = view.hidden = row.hidden = actions.hidden = true
    note.textContent = 'Painting your postcard…'
    try {
      await scene.postcard(photo, gallery[index])
      if (!view.isConnected || scene.island !== island) return
      backdrop.getContext('2d')!.drawImage(photo, 0, 0, 120, 68)
      if (!index && many) album.querySelector('canvas')!.getContext('2d')!.drawImage(photo, 0, 0, 192, 108)
      view.hidden = actions.hidden = false
      compare()
      note.textContent = ''
      if (before.hidden) {
        const image = await paintingOf('grey', island)
        try {
          before.width = photo.width
          before.height = photo.height
          before.getContext('2d')!.drawImage(image, 0, 0, photo.width, photo.height)
          before.hidden = false
        } finally { image.close() }
      }
      divider.hidden = row.hidden = false
      compare()
    } catch { if (!note.textContent || view.hidden) note.textContent = view.hidden ? 'Could not load postcard.' : 'Comparison unavailable.' }
    finally {
      pending = false
      for (const button of strip.querySelectorAll('button')) button.disabled = false
    }
  }
  void show(0).then(() => many && sheet.isConnected ? thumbnails() : undefined).catch(() => undefined)
}
