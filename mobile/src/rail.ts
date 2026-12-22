import type { ModeId } from '@lovye/shared'
import { MODE_ICONS, h, icon } from '@lovye/ui'
import { feel } from './native.ts'

export class Rail {
  readonly element = h('nav', { className: 'rail', aria: { label: 'Modlar' } })
  private bubble = h('i', { className: 'bubble' })
  private onPick: (mode: ModeId) => void

  constructor(onPick: (mode: ModeId) => void) {
    this.onPick = onPick
  }

  show(modes: ModeId[], current: ModeId) {
    this.element.style.setProperty('--count', String(modes.length))
    this.element.replaceChildren(
      this.bubble,
      ...modes.map((mode) => h('button', { type: 'button', aria: { label: mode }, onclick: () => (feel('detent'), this.onPick(mode)) }, icon(MODE_ICONS[mode]))),
    )
    this.select(modes, current)
  }

  select(modes: ModeId[], current: ModeId) {
    const at = Math.max(0, modes.indexOf(current))
    this.bubble.style.transform = `translateY(${at * 100}%)`
    ;[...this.element.querySelectorAll('button')].forEach((button, i) => button.setAttribute('aria-current', String(i === at)))
  }
}
