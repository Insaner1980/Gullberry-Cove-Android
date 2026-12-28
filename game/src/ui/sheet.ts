import { focusOn, h } from './dom.ts'
import { icon } from './icons.ts'
import { wideButton } from './parts.ts'

export type Sheet = { close(): void }
type SheetOptions = {
  title: string
  look: 'wide' | 'note'
  content: (Node | string)[]
  actions?: Node[]
  onClose?: () => void
}

const open: Sheet[] = []
export function closeTopSheet(): boolean {
  const top = open.at(-1)
  top?.close()
  return !!top
}
/** Tells the game when the first sheet opens and the last one closes. */
export const sheetEvents: { changed: () => void } = { changed: () => undefined }
export const sheetIsOpen = (): boolean => open.length > 0

/** A modal paper panel. The browser keeps focus inside and gives it back on close. */
export function openSheet(options: SheetOptions): Sheet {
  const element = h('dialog', { class: `sheet ${options.look}`, 'aria-label': options.title },
    h('div', { class: 'sheet-frame' },
      h('header', { class: 'sheet-head' },
        h('h2', { text: options.title }),
        h('button', { class: 'round', type: 'button', 'aria-label': 'Close', onclick: () => sheet.close() }, icon('close'))),
      h('div', { class: 'sheet-body' }, ...options.content),
      options.actions?.length ? h('footer', { class: 'sheet-actions' }, ...options.actions) : null))
  let closed = false
  const before = document.activeElement
  const sheet: Sheet = {
    close: () => {
      if (closed) return
      closed = true
      behind?.classList.remove('behind')
      options.onClose?.()
      open.splice(open.indexOf(sheet), 1)
      element.close()
      element.remove()
      if (before instanceof HTMLElement && before.isConnected) focusOn(before)
      if (open.length === 0) sheetEvents.changed()
    },
  }
  element.addEventListener('cancel', (event) => { event.preventDefault(); sheet.close() })
  element.addEventListener('close', () => sheet.close())
  element.addEventListener('pointerdown', (event) => { if (event.target === element) sheet.close() })
  const behind = document.querySelectorAll<HTMLDialogElement>('dialog.sheet[open]').item(open.length - 1)
  behind?.classList.add('behind')
  document.body.append(element)
  open.push(sheet)
  if (open.length === 1) sheetEvents.changed()
  element.showModal()
  return sheet
}

type Choice = { label: string; run: () => void; look?: 'primary' | 'plain' | 'danger' }
/** A button that closes its sheet and then does what it says. */
export const choiceButton = ({ label, look = 'plain', run }: Choice, sheet: () => Sheet): HTMLButtonElement => wideButton(label, look, () => { sheet().close(); run() })

export function ask(title: string, text: string, choices: Choice[]): void {
  const sheet: Sheet = openSheet({ title, look: 'note', content: [h('p', { text })], actions: choices.map((c) => choiceButton(c, () => sheet)) })
}
