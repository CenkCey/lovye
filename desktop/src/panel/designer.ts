import {
  CHARTS, DEFAULT_DESIGN, GLASS_IDS, LEVELS, MODE_IDS, SMALLEST, TILE_KINDS, WIDGET_KINDS, sameDesign, webAddress,
  type AppInfo, type Design, type Look, type ModeId, type Size, type Tile, type TileKind, type Widget, type WidgetKind,
} from '@lovye/shared'
import { ACTIONS, Board, CHART_NAMES, GLASSES, MODE_ICONS, THEMES, WIDGET_ICONS, WIDGET_NAMES, applyLook, h, icon, parseShortcut, wallpaper, type ActionId, type Source } from '@lovye/ui'
import type { PanelBridge } from '../types.ts'

const SAVE_DELAY = 250
const HISTORY = 40
const PHONE = { width: 852, height: 393 }
const START: Record<WidgetKind, Size> = {
  key: { w: 1, h: 1 }, clock: { w: 2, h: 1 }, chart: { w: 3, h: 2 }, meters: { w: 2, h: 2 }, media: { w: 4, h: 2 },
  level: { w: 3, h: 1 }, mixer: { w: 3, h: 2 }, processes: { w: 3, h: 2 }, windows: { w: 3, h: 2 },
}
const TILE_NAMES: Record<TileKind, string> = { action: 'Hazır işlem', app: 'Uygulama', folder: 'Klasör', url: 'Bağlantı', shortcut: 'Kısayol', command: 'Komut' }
const LEVEL_NAMES = { volume: 'Ses', brightness: 'Parlaklık' }

export class Designer {
  private root: HTMLElement
  private panel: PanelBridge
  private design: Design = DEFAULT_DESIGN
  private board: Board
  private frame = h('div', { className: 'phone' })
  private rail = h('div', { className: 'mini-rail glass' })
  private tabs = h('div', { className: 'pages' })
  private side = h('div', { className: 'side glass' })
  private hint = h('p', { className: 'hint' })
  private undoButton = h('button', { type: 'button', className: 'pill', onclick: () => this.undo() }, 'Geri al')
  private past: string[] = []
  private saveTimer?: ReturnType<typeof setTimeout>
  private apps: AppInfo[] = []

  constructor(root: HTMLElement, panel: PanelBridge) {
    this.root = root
    this.panel = panel
    const source: Source = {
      call: ((op: string, args?: unknown) => panel.run(op, args)) as Source['call'],
      input: (message) => panel.input(message),
      say: () => undefined,
      report: () => undefined,
      shot: async () => undefined,
    }
    this.board = new Board(source, {
      change: (pages) => this.change({ ...this.design, pages: structuredClone(pages) }),
      select: () => this.drawSide(),
      page: () => this.drawTabs(),
      feel: () => undefined,
    })
    this.frame.append(this.board.element, this.rail)
    const gallery = h('div', { className: 'gallery' }, ...WIDGET_KINDS.map((kind) => h('button', { type: 'button', className: 'glass', onclick: () => this.add(kind) }, icon(WIDGET_ICONS[kind]), WIDGET_NAMES[kind])))
    const stand = h('div', { className: 'stand' }, this.frame)
    new ResizeObserver(() => {
      const { clientWidth, clientHeight } = stand
      this.frame.style.setProperty('zoom', String(Math.max(0.3, Math.min(1.25, (clientWidth - 26) / PHONE.width, (clientHeight - 46) / PHONE.height))))
    }).observe(stand)
    this.root.append(
      h('div', { className: 'work' }, h('div', { className: 'bar' }, h('h2', {}, 'Tasarım'), this.tabs, this.undoButton), stand, this.hint, gallery),
      this.side,
    )
    panel.run('apps.list', undefined).then((apps) => (this.apps = apps as AppInfo[]), () => undefined)
  }

  show(design: Design) {
    this.design = structuredClone(design)
    this.applyLook()
    this.board.show(this.design.pages)
    this.board.edit(true)
    this.drawTabs()
    this.drawSide()
    this.undoButton.disabled = this.past.length === 0
  }

  receive(design: Design) {
    if (this.saveTimer || this.board.isDragging || sameDesign(design, this.design)) return
    this.show(design)
  }

  stop() {
    this.board.stop()
  }

  private applyLook() {
    applyLook(this.design.look, document.documentElement)
    this.board.element.classList.toggle('unlabelled', !this.design.look.labels)
    const { modes } = this.design.look
    this.rail.replaceChildren(...modes.map((mode) => h('i', { className: mode === 'Pano' ? 'on' : '' }, icon(MODE_ICONS[mode]))))
    this.panel.tint(getComputedStyle(document.documentElement).getPropertyValue('--ink').trim())
  }

  private change(next: Design) {
    this.past = [...this.past, JSON.stringify(this.design)].slice(-HISTORY)
    this.design = next
    this.undoButton.disabled = false
    this.save()
  }

  private save() {
    clearTimeout(this.saveTimer)
    this.saveTimer = setTimeout(() => {
      this.saveTimer = undefined
      this.panel.run('design.set', { design: this.design }).catch((error: Error) => this.say(error.message))
    }, SAVE_DELAY)
  }

  private undo() {
    const last = this.past.pop()
    if (!last) return
    this.show(JSON.parse(last) as Design)
    this.save()
  }

  private look(change: Partial<Look>) {
    this.change({ ...this.design, look: { ...this.design.look, ...change } })
    this.applyLook()
    this.drawSide()
  }

  private say(message: string) {
    this.hint.textContent = message
  }

  private add(kind: WidgetKind) {
    const extra: Partial<Widget> =
      kind === 'key' ? { tile: { kind: 'action', ref: 'play', label: 'Çal' } } : kind === 'chart' ? { chart: 'network' } : kind === 'level' ? { level: 'volume' } : {}
    const hasAdded = this.board.add({ kind, ...START[kind], ...extra })
    this.say(hasAdded ? '' : 'Bu sayfada yer kalmadı. Bir widget’ı küçült ya da yeni sayfa aç.')
  }

  private drawTabs() {
    this.tabs.replaceChildren(
      ...this.board.pages.map((page, i) => h('button', { type: 'button', aria: { pressed: String(i === this.board.index) }, onclick: () => this.board.open(i) }, page.name)),
      h('button', { type: 'button', onclick: () => {
        this.board.addPage(`Sayfa ${this.board.pages.length + 1}`)
        this.drawTabs()
      } }, 'Yeni sayfa'),
    )
  }

  private drawSide() {
    const widget = this.board.chosen
    this.side.replaceChildren(...(widget ? this.widgetSide(widget) : this.lookSide()))
    if (!this.hint.textContent) this.say('Sürükleyerek taşı, köşesinden boyutlandır. Değişiklik telefona hemen geçer.')
  }

  private stepper(name: string, value: number, change: (step: number) => boolean) {
    const step = (by: number) => () => {
      if (!change(by)) this.say('Bu yönde yer yok.')
      this.drawSide()
    }
    return h('div', { className: 'row' }, h('span', {}, name), h('div', { className: 'stepper' },
      h('button', { type: 'button', aria: { label: `${name} azalt` }, onclick: step(-1) }, '−'), h('b', {}, String(value)), h('button', { type: 'button', aria: { label: `${name} artır` }, onclick: step(1) }, '+')))
  }

  private choice<T extends string>(name: string, options: readonly T[], names: Record<T, string>, value: T, pick: (value: T) => void) {
    const select = h('select', { onchange: () => pick(select.value as T) }, ...options.map((o) => h('option', { value: o, selected: o === value }, names[o])))
    return h('label', { className: 'field' }, name, select)
  }

  private widgetSide(widget: Widget): (Node | string)[] {
    const { id, kind } = widget
    const update = (change: Partial<Widget>) => {
      this.board.update(id, change)
      this.drawSide()
    }
    const least = SMALLEST[kind]
    return [
      h('button', { type: 'button', className: 'back', onclick: () => this.board.clear() }, '← Tema ve modlar'),
      h('h3', {}, WIDGET_NAMES[kind]),
      this.stepper('En', widget.w, (s) => widget.w + s >= least.w && this.board.update(id, { w: widget.w + s })),
      this.stepper('Boy', widget.h, (s) => widget.h + s >= least.h && this.board.update(id, { h: widget.h + s })),
      ...(kind === 'chart' ? [this.choice('Ölçüm', CHARTS, CHART_NAMES, widget.chart!, (chart) => update({ chart }))] : []),
      ...(kind === 'level' ? [this.choice('Neyi ayarlasın', LEVELS, LEVEL_NAMES, widget.level!, (level) => update({ level }))] : []),
      ...(kind === 'key' ? this.tileFields(widget.tile!, (tile) => update({ tile })) : []),
      h('button', { type: 'button', className: 'pill danger', onclick: () => this.board.remove(id) }, 'Kaldır'),
    ]
  }

  private tileFields(tile: Tile, save: (tile: Tile) => void): Node[] {
    const text = (name: string, value: string, change: (value: string) => void, placeholder = '') => {
      const input = h('input', { value, placeholder, spellcheck: false, onchange: () => input.value.trim() && change(input.value.trim()) })
      return h('label', { className: 'field' }, name, input)
    }
    const start = (kind: TileKind): Tile => {
      if (kind === 'action') return { kind, ref: 'play', label: 'Çal' }
      if (kind === 'app') return { kind, ref: this.apps[0]?.id ?? 'app:', label: this.apps[0]?.name ?? 'Uygulama' }
      if (kind === 'url') return { kind, ref: 'https://www.google.com/', label: 'Google' }
      if (kind === 'shortcut') return { kind, ref: 'ctrl+c', label: 'Kopyala' }
      if (kind === 'command') return { kind, ref: 'notepad', label: 'Not Defteri' }
      return tile
    }
    const pickFolder = async () => {
      const ref = await this.panel.pickFolder()
      if (ref) save({ kind: 'folder', ref, label: ref.split(/[\\/]/).filter(Boolean).at(-1) ?? ref })
    }
    const fields: Node[] = [this.choice('Ne yapsın', TILE_KINDS, TILE_NAMES, tile.kind, (kind) => (kind === 'folder' ? void pickFolder().then(() => this.drawSide()) : save(start(kind))))]
    if (tile.kind === 'action') {
      const ids = Object.keys(ACTIONS) as ActionId[]
      const names = Object.fromEntries(ids.map((id) => [id, ACTIONS[id].label])) as Record<ActionId, string>
      fields.push(this.choice('İşlem', ids, names, tile.ref as ActionId, (ref) => save({ kind: 'action', ref, label: names[ref].split(',')[0]! })))
    } else if (tile.kind === 'app') {
      const names = Object.fromEntries(this.apps.map((a) => [a.id, a.name]))
      fields.push(this.choice('Uygulama', this.apps.map((a) => a.id), names, tile.ref, (ref) => save({ kind: 'app', ref, label: names[ref]! })))
    } else if (tile.kind === 'folder') {
      fields.push(h('p', { className: 'where' }, tile.ref), h('button', { type: 'button', className: 'pill', onclick: () => void pickFolder() }, 'Klasör seç'))
    } else if (tile.kind === 'url') {
      fields.push(text('Adres', tile.ref, (value) => {
        const ref = webAddress(value)
        if (ref) save({ kind: 'url', ref, label: new URL(ref).hostname.replace(/^www\./, '') })
        else this.say('Bu adres açılamıyor.')
      }))
    } else if (tile.kind === 'shortcut') {
      fields.push(text('Tuşlar', tile.ref, (ref) => (parseShortcut(ref) ? save({ ...tile, ref }) : this.say('Kısayolu ctrl+shift+t gibi yaz.')), 'ctrl+shift+t'))
    } else fields.push(text('Komut', tile.ref, (ref) => save({ ...tile, ref })))
    fields.push(text('Ad', tile.label, (label) => save({ ...tile, label: label.slice(0, 60) })))
    return fields
  }

  private lookSide(): Node[] {
    const { look } = this.design
    const toggle = (name: string, on: boolean, change: (on: boolean) => void) => {
      const input = h('input', { type: 'checkbox', role: 'switch', checked: on, onchange: () => change(input.checked) })
      return h('label', { className: 'row' }, h('span', {}, name), input)
    }
    const glassNames = Object.fromEntries(GLASSES.map((g) => [g.id, g.name])) as Record<(typeof GLASS_IDS)[number], string>
    const ordered = [...look.modes, ...MODE_IDS.filter((m) => !look.modes.includes(m))]
    const move = (mode: ModeId, step: number) => {
      const modes = [...look.modes]
      const at = modes.indexOf(mode)
      if (at < 0 || !modes[at + step]) return
      modes.splice(at, 1)
      modes.splice(at + step, 0, mode)
      this.look({ modes })
    }
    const page = this.board.page
    const name = h('input', { value: page.name, aria: { label: 'Sayfa adı' }, onchange: () => {
      this.board.renamePage(name.value)
      this.drawTabs()
    } })
    return [
      h('h3', {}, 'Tema'),
      h('div', { className: 'themes', role: 'radiogroup', aria: { label: 'Tema' } },
        ...THEMES.map((t) => h('button', { type: 'button', role: 'radio', aria: { checked: String(t.id === look.theme) }, style: `background: ${wallpaper(t)}; color: ${t.ink}`, onclick: () => this.look({ theme: t.id }) }, t.name))),
      this.choice('Cam', GLASS_IDS, glassNames, look.glass, (glass) => this.look({ glass })),
      toggle('Tuş adları', look.labels, (labels) => this.look({ labels })),
      toggle('Bilgisayar adını gizle', look.immersive, (immersive) => this.look({ immersive })),
      toggle('Sade ve hızlı', look.performance, (performance) => this.look({ performance })),
      h('h3', {}, 'Modlar'),
      h('div', { className: 'modes' }, ...ordered.map((mode) => {
        const on = look.modes.includes(mode)
        return h('div', { className: 'row' }, h('span', {}, icon(MODE_ICONS[mode]), mode),
          h('button', { type: 'button', aria: { label: `${mode} yukarı` }, disabled: !on || look.modes[0] === mode, onclick: () => move(mode, -1) }, '↑'),
          h('button', { type: 'button', aria: { label: `${mode} aşağı` }, disabled: !on || look.modes.at(-1) === mode, onclick: () => move(mode, 1) }, '↓'),
          h('input', { type: 'checkbox', role: 'switch', checked: on, disabled: on && look.modes.length === 1, aria: { label: mode }, onchange: () => this.look({ modes: on ? look.modes.filter((m) => m !== mode) : [...look.modes, mode] }) }))
      })),
      h('h3', {}, 'Bu sayfa'),
      h('label', { className: 'field' }, 'Ad', name),
      h('button', { type: 'button', className: 'pill danger', disabled: this.board.pages.length < 2, onclick: () => {
        this.board.removePage()
        this.drawTabs()
      } }, 'Sayfayı kaldır'),
    ]
  }
}
