type Point = { x: number; y: number }

/** A fixed viewport, with one movable image inside. A drag must never activate a button underneath. */
export function explore(view: HTMLElement, image: HTMLElement, swipe?: (direction: number) => void, redraw?: () => void) {
  const fingers = new Map<number, Point>()
  let scale = 1, x = 0, y = 0, moved = false
  let pinched = false
  let start: Point = { x: 0, y: 0 }
  const clamp = (value: number, size: number, limit: number): number => {
    const over = Math.max(0, (size * scale - limit) / 2)
    return Math.max(-over, Math.min(over, value))
  }
  function draw(): void {
    x = clamp(x, image.offsetWidth, view.clientWidth)
    y = clamp(y, image.offsetHeight, view.clientHeight)
    view.classList.toggle('magnified', scale > 1)
    image.style.transform = `translate(${x}px,${y}px) scale(${scale})`
    redraw?.()
  }
  function zoom(next: number, cx = 0, cy = 0): void {
    const bounded = Math.min(4, Math.max(1, next))
    x = cx - (cx - x) * bounded / scale
    y = cy - (cy - y) * bounded / scale
    scale = bounded
    draw()
  }
  view.addEventListener('pointerdown', e => {
    if (e.button !== 0 || fingers.size >= 2 || (e.target as Element).closest('input')) return
    if (!fingers.size) { start = e; moved = false; pinched = false }
    else pinched = moved = true
    fingers.set(e.pointerId, e)
    if (e.target instanceof Element) e.target.setPointerCapture(e.pointerId)
  })
  view.addEventListener('pointermove', e => {
    const old = fingers.get(e.pointerId)
    if (!old) return
    const other = [...fingers.values()].find(p => p !== old)
    if (!moved && Math.hypot(e.x - start.x, e.y - start.y) < 7) return
    moved = true
    view.setPointerCapture(e.pointerId)
    if (other) {
      const box = view.getBoundingClientRect()
      const distance = (p: Point): number => Math.hypot(p.x - other.x, p.y - other.y)
      x += (e.x - old.x) / 2
      y += (e.y - old.y) / 2
      zoom(scale * distance(e) / Math.max(1, distance(old)), (e.x + other.x - box.left - box.right) / 2, (e.y + other.y - box.top - box.bottom) / 2)
    } else {
      x += e.x - old.x
      y += e.y - old.y
      draw()
    }
    fingers.set(e.pointerId, e)
  })
  const end = (e: PointerEvent): void => {
    if (!fingers.delete(e.pointerId)) return
    if (e.type === 'pointerup' && e.isPrimary && !fingers.size && scale === 1 && !pinched && moved &&
        Math.abs(e.x - start.x) > Math.max(image.offsetWidth > view.clientWidth ? view.clientWidth * .46 : 45, Math.abs(e.y - start.y) * 1.5)) swipe?.(e.x < start.x ? 1 : -1)
  }
  for (const name of ['pointerup', 'pointercancel'] as const) view.addEventListener(name, end)
  view.addEventListener('click', e => {
    if (moved && e.detail && !(e.target as Element).closest('input')) e.stopImmediatePropagation()
  }, true)
  const observer = new ResizeObserver(draw)
  observer.observe(view)
  return { zoom, reset() { x = y = 0; zoom(1) }, close() { observer.disconnect() } }
}
