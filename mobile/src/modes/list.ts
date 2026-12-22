import { h } from '@lovye/ui'

export class Picker<T> {
  readonly element = h('div', { className: 'list', role: 'listbox' })
  items: T[] = []
  index = 0
  private draw: (item: T) => (Node | string)[]
  private onPick: (item: T) => void
  private isDirect: boolean

  constructor(draw: (item: T) => (Node | string)[], onPick: (item: T) => void, isDirect = false) {
    this.draw = draw
    this.onPick = onPick
    this.isDirect = isDirect
  }

  get chosen(): T | undefined {
    return this.items[this.index]
  }

  fill(items: T[], empty: string, index = 0) {
    this.items = items
    this.index = Math.max(0, Math.min(index, items.length - 1))
    this.element.replaceChildren(
      ...items.map((item, i) =>
        h('button', { type: 'button', role: 'option', onclick: () => (this.isDirect || this.index === i ? this.onPick(item) : this.choose(i)) }, ...this.draw(item)),
      ),
      items.length === 0 ? h('p', {}, empty) : '',
    )
    this.mark()
  }

  confirm() {
    if (this.chosen !== undefined) this.onPick(this.chosen)
  }

  move(steps: number) {
    this.choose(this.index + steps)
  }

  choose(index: number) {
    this.index = Math.max(0, Math.min(index, this.items.length - 1))
    this.mark()
    this.element.children[this.index]?.scrollIntoView({ block: 'nearest' })
  }

  private mark() {
    ;[...this.element.children].forEach((row, i) => row.setAttribute('aria-selected', String(!this.isDirect && i === this.index && this.items.length > 0)))
  }
}
