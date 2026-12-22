import { COLUMNS, ROWS, SMALLEST, fits, freeSpot, randomId, type Page, type Size, type Widget } from '@lovye/shared'
import type { Source } from './actions.ts'
import { h } from './dom.ts'
import { Feed } from './feed.ts'
import { WIDGET_NAMES, buildWidget, type Live } from './widgets.ts'

export interface BoardEvents {
  change(pages: Page[]): void
  select(widget: Widget | null): void
  page(index: number): void
  feel(): void
}

const SWIPE = 55

export class Board {
  readonly element = h('div', { className: 'board' })
  pages: Page[] = []
  index = 0
  isDragging = false
  private feed: Feed
  private source: Source
  private events: BoardEvents
  private live = new Map<string, { live: Live; frame: HTMLElement; mark: string }>()
  private ghost = h('div', { className: 'ghost', hidden: true })
  private editing = false
  private selected = ''

  constructor(source: Source, events: BoardEvents) {
    this.source = source
    this.events = events
    this.feed = new Feed(source)
    this.element.append(this.ghost)
    this.watchSwipe()
  }

  get page(): Page {
    return this.pages[this.index]!
  }

  get chosen(): Widget | null {
    return this.page?.widgets.find((w) => w.id === this.selected) ?? null
  }

  get isEditing() {
    return this.editing
  }

  show(pages: Page[]) {
    this.pages = structuredClone(pages)
    this.index = Math.min(this.index, pages.length - 1)
    if (!this.chosen) this.selected = ''
    this.draw()
  }

  open(index: number) {
    if (!this.pages[index] || index === this.index) return
    this.index = index
    this.selected = ''
    this.draw()
    this.events.page(index)
    this.events.select(null)
  }

  edit(on: boolean) {
    this.editing = on
    if (!on) this.selected = ''
    this.draw()
  }

  add(widget: Omit<Widget, 'id' | 'x' | 'y'>): boolean {
    const wanted: Size[] = [{ w: widget.w, h: widget.h }, SMALLEST[widget.kind]]
    for (const wantedSize of wanted) {
      const spot = freeSpot(this.page, wantedSize)
      if (!spot) continue
      const added: Widget = { ...widget, ...wantedSize, ...spot, id: randomId(8) }
      this.page.widgets.push(added)
      this.commit()
      this.select(added.id)
      return true
    }
    return false
  }

  update(id: string, change: Partial<Widget>): boolean {
    const widget = this.page.widgets.find((w) => w.id === id)
    if (!widget) return false
    const next = { ...widget, ...change }
    const least = SMALLEST[widget.kind]
    if (next.w < least.w || next.h < least.h || !fits(this.page, next, id)) return false
    Object.assign(widget, change)
    this.commit()
    return true
  }

  remove(id: string) {
    this.page.widgets = this.page.widgets.filter((w) => w.id !== id)
    this.selected = ''
    this.commit()
    this.events.select(null)
  }

  addPage(name: string) {
    this.pages.push({ id: randomId(6), name, widgets: [] })
    this.open(this.pages.length - 1)
    this.commit()
  }

  removePage() {
    if (this.pages.length < 2) return
    this.pages.splice(this.index, 1)
    this.index = Math.max(0, this.index - 1)
    this.selected = ''
    this.commit()
    this.events.page(this.index)
    this.events.select(null)
  }

  renamePage(name: string) {
    this.page.name = name.trim().slice(0, 30) || this.page.name
    this.events.change(this.pages)
  }

  stop() {
    for (const { live, frame } of this.live.values()) {
      live.stop()
      frame.remove()
    }
    this.live.clear()
  }

  clear() {
    this.select('')
  }

  private select(id: string) {
    this.selected = id
    for (const [key, { frame }] of this.live) frame.classList.toggle('chosen', key === id)
    this.events.select(this.chosen)
  }

  private commit() {
    this.draw()
    this.events.change(this.pages)
  }

  private draw() {
    if (!this.page) return
    const wanted = new Set(this.page.widgets.map((w) => w.id))
    for (const [id, { live, frame }] of this.live) {
      if (wanted.has(id)) continue
      live.stop()
      frame.remove()
      this.live.delete(id)
    }
    for (const widget of this.page.widgets) {
      const { x, y, w, h: tall, ...content } = widget
      const mark = JSON.stringify([content, w, tall])
      let entry = this.live.get(widget.id)
      if (entry && entry.mark !== mark) {
        entry.live.stop()
        entry.frame.remove()
        entry = undefined
      }
      if (!entry) {
        const live = buildWidget(widget, this.feed, this.source)
        const frame = h('div', { className: `widget kind-${widget.kind}`, data: { size: `${w}x${tall}` } }, live.element)
        this.makeEditable(frame, widget.id)
        entry = { live, frame, mark }
        this.live.set(widget.id, entry)
        this.element.append(frame)
      }
      this.position(entry.frame, widget)
      entry.frame.classList.toggle('chosen', widget.id === this.selected)
      live(entry.live.element, this.editing)
    }
    this.element.classList.toggle('editing', this.editing)
    this.element.classList.toggle('blank', this.page.widgets.length === 0)
  }

  private position(element: HTMLElement, { x, y, w, h: tall }: Omit<Widget, 'id' | 'kind'>) {
    element.style.gridArea = `${y + 1} / ${x + 1} / span ${tall} / span ${w}`
  }

  private cell() {
    const box = this.element.getBoundingClientRect()
    return { w: box.width / COLUMNS, h: box.height / ROWS }
  }

  private makeEditable(frame: HTMLElement, id: string) {
    const handle = h('i', { className: 'handle' })
    const shield = h('button', { type: 'button', className: 'shield', aria: { label: 'Widget’ı seç' } }, handle)
    frame.append(shield)
    shield.addEventListener('pointerdown', (event) => {
      event.preventDefault()
      event.stopPropagation()
      const widget = this.page.widgets.find((w) => w.id === id)!
      shield.setAttribute('aria-label', WIDGET_NAMES[widget.kind])
      this.select(id)
      shield.setPointerCapture(event.pointerId)
      const isResize = event.target === handle
      const start = { x: event.clientX, y: event.clientY }
      const cell = this.cell()
      const zoom = this.element.currentCSSZoom ?? 1
      let spot = { x: widget.x, y: widget.y, w: widget.w, h: widget.h }
      let swap: Widget | undefined
      const control = new AbortController()
      this.isDragging = true

      const move = (e: PointerEvent) => {
        const dx = e.clientX - start.x
        const dy = e.clientY - start.y
        const least = SMALLEST[widget.kind]
        const next = isResize
          ? { x: widget.x, y: widget.y, w: Math.min(COLUMNS - widget.x, Math.max(least.w, Math.round(widget.w + dx / cell.w))), h: Math.min(ROWS - widget.y, Math.max(least.h, Math.round(widget.h + dy / cell.h))) }
          : { w: widget.w, h: widget.h, x: Math.min(COLUMNS - widget.w, Math.max(0, Math.round(widget.x + dx / cell.w))), y: Math.min(ROWS - widget.h, Math.max(0, Math.round(widget.y + dy / cell.h))) }
        if (!isResize) frame.style.transform = `translate(${dx / zoom}px, ${dy / zoom}px)`
        frame.classList.add('moving')
        if (next.x === spot.x && next.y === spot.y && next.w === spot.w && next.h === spot.h) return
        spot = next
        swap = isResize ? undefined : this.page.widgets.find((w) => w.id !== id && w.x === next.x && w.y === next.y && w.w === next.w && w.h === next.h)
        this.ghost.hidden = false
        this.position(this.ghost, next)
        this.ghost.classList.toggle('blocked', !swap && !fits(this.page, next, id))
        this.events.feel()
      }
      const end = () => {
        control.abort()
        this.isDragging = false
        frame.classList.remove('moving')
        frame.style.transform = ''
        this.ghost.hidden = true
        if (swap) Object.assign(swap, { x: widget.x, y: widget.y })
        else if (!fits(this.page, spot, id)) return
        const hasMoved = spot.x !== widget.x || spot.y !== widget.y || spot.w !== widget.w || spot.h !== widget.h
        if (!hasMoved) return
        Object.assign(widget, spot)
        this.commit()
        this.events.select(this.chosen)
      }
      shield.addEventListener('pointermove', move, { signal: control.signal })
      shield.addEventListener('pointerup', end, { signal: control.signal })
      shield.addEventListener('pointercancel', end, { signal: control.signal })
    })
    shield.addEventListener('focus', () => this.editing && this.select(id))
    shield.addEventListener('keydown', (event) => {
      const widget = this.page.widgets.find((w) => w.id === id)
      const step = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[event.key]
      if (!widget) return
      if (event.key === 'Delete' || event.key === 'Backspace') return this.remove(id)
      if (!step) return
      event.preventDefault()
      const [dx, dy] = step as [number, number]
      this.update(id, event.shiftKey ? { w: widget.w + dx, h: widget.h + dy } : { x: widget.x + dx, y: widget.y + dy })
    })
  }

  private watchSwipe() {
    let from: { x: number; y: number } | null = null
    this.element.addEventListener('pointerdown', (event) => {
      const isSlider = (event.target as Element).closest('.w-level, .mix')
      from = isSlider ? null : { x: event.clientX, y: event.clientY }
      if (this.editing && event.target === this.element) this.select('')
    })
    this.element.addEventListener('pointerup', (event) => {
      if (!from) return
      const dx = event.clientX - from.x
      if (Math.abs(dx) > SWIPE && Math.abs(dx) > Math.abs(event.clientY - from.y) * 1.5) this.open(this.index + (dx < 0 ? 1 : -1))
      from = null
    })
  }
}

function live(element: HTMLElement, inert: boolean) {
  element.inert = inert
}
