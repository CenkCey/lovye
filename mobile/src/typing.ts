import { h } from '@lovye/ui'
import { isAndroid } from './native.ts'

const PAD = '\u200b'.repeat(24)

type OnEdit = (text: string, back: number) => void

export function difference(before: string, after: string): { back: number; text: string } {
  const a = [...before]
  const b = [...after]
  let same = 0
  while (same < a.length && same < b.length && a[same] === b[same]) same++
  return { back: a.length - same, text: b.slice(same).join('') }
}

export class Typing {
  readonly element: HTMLTextAreaElement
  private before = PAD
  private onEdit: OnEdit | null = null
  private onToggle: (open: boolean) => void

  constructor(onToggle: (open: boolean) => void) {
    this.onToggle = onToggle
    this.element = h('textarea', { className: 'typing', autocapitalize: 'none', autocomplete: 'off', spellcheck: false, aria: { label: 'Bilgisayara yaz' } })
    this.element.setAttribute('autocorrect', 'off')
    this.element.addEventListener('input', (event) => {
      if (isAndroid || !(event as InputEvent).isComposing) this.read()
    })
    this.element.addEventListener('compositionend', () => this.read())
    this.element.addEventListener('blur', () => this.hide())
  }

  get isOpen() {
    return this.onEdit !== null
  }

  open(onEdit: OnEdit) {
    if (this.isOpen) return this.element.blur()
    this.onEdit = onEdit
    this.reset()
    this.element.focus({ preventScroll: true })
    this.onToggle(true)
  }

  close() {
    this.element.blur()
    this.hide()
  }

  private hide() {
    if (!this.onEdit) return
    this.onEdit = null
    this.onToggle(false)
  }

  private read() {
    const { back, text } = difference(this.before, this.element.value)
    this.before = this.element.value
    if (back || text) this.onEdit?.(text.replaceAll('\u200b', ''), back)
    if (!this.before.startsWith(PAD) || text.includes('\n') || this.before.length > 400) this.reset()
  }

  private reset() {
    this.before = PAD
    this.element.value = PAD
    this.element.setSelectionRange(PAD.length, PAD.length)
  }
}
