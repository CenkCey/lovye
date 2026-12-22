import { randomId, type AppInfo, type Deck, type Modifier, type Tile } from '@lovye/shared'
import { h, s } from '../dom.ts'
import { feel } from '../native.ts'
import { settings } from '../settings.ts'
import { ACTIONS, KIND_ICONS } from './actions.ts'
import { Picker } from './list.ts'
import type { Context, Key, Mode } from './mode.ts'

const WORDS: Record<string, Modifier> = { ctrl: 'ctrl', control: 'ctrl', alt: 'alt', shift: 'shift', win: 'win', windows: 'win' }
const KEY_NAMES: Record<string, string> = { enter: 'Enter', esc: 'Escape', tab: 'Tab', space: 'Space', boşluk: 'Space', del: 'Delete', delete: 'Delete', home: 'Home', end: 'End', up: 'Up', down: 'Down', left: 'Left', right: 'Right' }
const icons = new Map<string, Promise<string>>()

export function parseShortcut(value: string): { k: string; m: Modifier[] } | null {
  const parts = value.toLowerCase().split('+').map((p) => p.trim()).filter(Boolean)
  const last = parts.pop()
  if (!last) return null
  const m = parts.map((p) => WORDS[p])
  if (m.some((x) => x === undefined)) return null
  const k = KEY_NAMES[last] ?? (/^[a-z0-9]$/.test(last) ? last : /^f([1-9]|1\d|2[0-4])$/.test(last) ? last.toUpperCase() : null)
  return k ? { k, m: m as Modifier[] } : null
}

export async function addTile(context: Context, tile: Omit<Tile, 'id'>) {
  const deck = structuredClone(await context.link.call('deck.get'))
  deck.at(-1)!.push({ ...tile, label: tile.label.slice(0, 60), id: randomId(8) })
  await context.link.call('deck.set', { deck })
  context.say(`${tile.label} tuşlara eklendi`)
}

const glyph = (path: string) => s('svg', { viewBox: '0 0 24 24', class: 'glyph' }, s('path', { d: path, 'fill-rule': 'evenodd' })) as unknown as Node

export function deck(): Mode {
  let context: Context
  let pages: Deck = [[]]
  let chosen = 0
  let editing = false
  let grid: HTMLElement
  let dots: HTMLElement
  let body: HTMLElement
  let list: Picker<AppInfo> | Picker<string> | null = null
  let stop: () => void

  const flat = () => {
    const slots: { page: number; at: number; tile: Tile | null }[][] = []
    pages.forEach((tiles, page) => {
      for (let i = 0; i === 0 || i < tiles.length; i += settings.density) {
        slots.push(tiles.length ? tiles.slice(i, i + settings.density).map((tile, j) => ({ page, at: i + j, tile })) : [{ page, at: 0, tile: null }])
      }
    })
    return slots
  }
  const all = () => flat().flat()
  const current = () => all()[chosen]
  const sheet = () => {
    let left = chosen
    const sheets = flat()
    const index = sheets.findIndex((slots) => (left -= slots.length) < 0)
    return { sheets, index: Math.max(0, index) }
  }

  const run = async (tile: Tile) => {
    if (tile.kind === 'action') return ACTIONS[tile.ref]?.run(context)
    if (tile.kind === 'app') return context.link.call('apps.launch', { id: tile.ref })
    if (tile.kind === 'shortcut') {
      const keys = parseShortcut(tile.ref)
      return keys && context.link.input({ t: 'key', ...keys })
    }
    return context.link.call('deck.open', { kind: tile.kind, ref: tile.ref })
  }
  const press = (tile: Tile) => void Promise.resolve(run(tile)).catch(context.report)

  const save = () => context.link.call('deck.set', { deck: pages }).catch(context.report)
  const image = (tile: Tile): Node => {
    if (tile.kind !== 'app') return glyph(tile.kind === 'action' ? (ACTIONS[tile.ref]?.icon ?? KIND_ICONS.app) : KIND_ICONS[tile.kind])
    const holder = h('span', { className: 'icon' }, glyph(KIND_ICONS.app))
    let icon = icons.get(tile.ref)
    if (!icon) {
      icon = context.link.call('apps.icon', { id: tile.ref })
      icon.catch(() => icons.delete(tile.ref))
      icons.set(tile.ref, icon)
    }
    icon.then((src) => src && holder.replaceChildren(h('img', { src, alt: '' })), () => undefined)
    return holder
  }

  const draw = () => {
    if (list) return
    const { sheets, index } = sheet()
    const start = sheets.slice(0, index).reduce((n, slots) => n + slots.length, 0)
    grid.dataset.density = String(settings.density)
    grid.classList.toggle('editing', editing)
    grid.classList.toggle('named', settings.labels)
    grid.replaceChildren(
      ...sheets[index]!.map(({ tile }, i) => {
        if (!tile) return h('p', {}, 'Bu sayfa boş. Tuş ekle’ye dokun.')
        const button = h('button', { type: 'button', className: 'tile', aria: { label: tile.label, current: String(start + i === chosen) }, onclick: () => {
          chosen = start + i
          if (!editing) {
            feel('press')
            press(tile)
          }
          mark()
        } }, image(tile), settings.labels || (tile.kind !== 'app' && tile.kind !== 'action') ? h('b', {}, tile.label) : '')
        return button
      }),
    )
    dots.replaceChildren(...(sheets.length > 1 ? sheets.map((_, i) => h('i', { className: i === index ? 'on' : '' })) : []))
    context.setHub(editing ? 'Bitti' : (current()?.tile?.label ?? 'Ekle'))
    drawKeys()
  }
  const mark = () => {
    const { sheets, index } = sheet()
    const start = sheets.slice(0, index).reduce((n, slots) => n + slots.length, 0)
    ;[...grid.children].forEach((tile, i) => tile.setAttribute('aria-current', String(start + i === chosen)))
    context.setHub(editing ? 'Bitti' : (current()?.tile?.label ?? 'Ekle'))
  }

  const add = async (tile: Omit<Tile, 'id'>) => {
    const page = current()?.page ?? 0
    pages[page]!.push({ ...tile, label: tile.label.slice(0, 60), id: randomId(8) })
    chosen = all().findIndex((slot) => slot.page === page && slot.at === pages[page]!.length - 1)
    closeList()
    await save()
  }
  const closeList = () => {
    list = null
    body.replaceChildren(grid, dots)
    draw()
  }
  const ask = (question: string) => window.prompt(question)?.trim() ?? ''
  const pickApp = () => {
    const picker = new Picker<AppInfo>((app) => [h('i', { className: 'letter' }, app.name.slice(0, 1).toLocaleUpperCase('tr')), h('span', {}, h('b', {}, app.name))], (app) => void add({ kind: 'app', ref: app.id, label: app.name }))
    let apps: AppInfo[] = []
    const search = h('input', { type: 'search', placeholder: 'Uygulama ara', oninput: () => fill() })
    const fill = () => picker.fill(apps.filter((a) => a.name.toLocaleLowerCase('tr').includes(search.value.toLocaleLowerCase('tr').trim())), 'Bu adla uygulama yok')
    list = picker
    body.replaceChildren(h('div', { className: 'column' }, search, picker.element))
    picker.fill([], 'Uygulamalar getiriliyor')
    context.link.call('apps.list').then((found) => ((apps = found), fill()), context.report)
    context.setHub('Ekle')
  }
  const pickAction = () => {
    const picker = new Picker<string>((id) => [glyph(ACTIONS[id]!.icon), h('span', {}, h('b', {}, ACTIONS[id]!.label))], (id) => void add({ kind: 'action', ref: id, label: ACTIONS[id]!.label }))
    list = picker
    body.replaceChildren(h('div', { className: 'column' }, picker.element))
    picker.fill(Object.keys(ACTIONS), '')
    context.setHub('Ekle')
  }
  const askUrl = () => {
    const ref = ask('Açılacak adres')
    if (!ref) return
    const address = /^https?:\/\//i.test(ref) ? ref : `https://${ref}`
    void add({ kind: 'url', ref: address, label: ref.replace(/^https?:\/\/(www\.)?/i, '').split('/')[0]! })
  }
  const askShortcut = () => {
    const ref = ask('Kısayol, örnek: ctrl+shift+t')
    if (!ref) return
    if (!parseShortcut(ref)) return context.say('Bu kısayol anlaşılamadı')
    void add({ kind: 'shortcut', ref, label: ask('Tuşun adı') || ref })
  }
  const askCommand = () => {
    const ref = ask('Çalışacak komut')
    if (ref) void add({ kind: 'command', ref, label: ask('Tuşun adı') || ref })
  }
  const askFolder = () => {
    const ref = ask('Klasör yolu, örnek: D:\\Projeler')
    if (ref) void add({ kind: 'folder', ref, label: ref.split(/[\\/]/).filter(Boolean).at(-1) ?? ref })
  }
  const choose = () => {
    context.setKeys([
      { label: 'Vazgeç', press: closeList },
      { label: 'Uygulama', press: pickApp },
      { label: 'Hazır işlem', press: pickAction },
      { label: 'Klasör', press: askFolder },
      { label: 'Bağlantı', press: askUrl },
      { label: 'Kısayol', press: askShortcut },
      { label: 'Komut', press: askCommand },
    ])
  }
  const shift = (step: number) => {
    const slot = current()
    if (!slot?.tile) return
    const tiles = pages[slot.page]!
    const to = slot.at + step
    if (to >= 0 && to < tiles.length) {
      tiles.splice(slot.at, 1)
      tiles.splice(to, 0, slot.tile)
    } else {
      const target = pages[slot.page + step]
      if (!target) return
      tiles.splice(slot.at, 1)
      if (step > 0) target.unshift(slot.tile)
      else target.push(slot.tile)
    }
    chosen = all().findIndex((s) => s.tile === slot.tile)
  }
  const removeTile = () => {
    const slot = current()
    if (!slot) return
    if (slot.tile) pages[slot.page]!.splice(slot.at, 1)
    else if (pages.length > 1) pages.splice(slot.page, 1)
    chosen = Math.max(0, Math.min(chosen, all().length - 1))
    draw()
    void save()
  }
  const drawKeys = () => {
    const keys: Key[] = editing
      ? [
          { label: 'Tuş ekle', press: choose },
          { label: current()?.tile ? 'Tuşu kaldır' : 'Sayfayı kaldır', press: removeTile },
          { label: 'Yeni sayfa', press: () => {
            pages.push([])
            chosen = all().length - 1
            draw()
            void save()
          } },
        ]
      : [{ label: 'Tuş ekle', press: choose }, { label: 'Düzenle', press: () => ((editing = true), draw(), context.say('Kadranı çevirerek tuşun yerini değiştir')) }]
    context.setKeys(keys)
  }

  return {
    name: 'Tuşlar',
    detent: 18,
    open(stage, ctx) {
      context = ctx
      editing = false
      grid = h('div', { className: 'grid' })
      dots = h('div', { className: 'dots' })
      body = h('div', { className: 'fill deck' })
      stage.append(body)
      closeList()
      let startX = 0
      body.onpointerdown = (event) => (startX = event.clientX)
      body.onpointerup = (event) => {
        const travel = event.clientX - startX
        if (list || Math.abs(travel) < 60) return
        const { sheets, index } = sheet()
        const next = index + (travel < 0 ? 1 : -1)
        if (!sheets[next]) return
        chosen = sheets.slice(0, next).reduce((n, slots) => n + slots.length, 0)
        feel('detent')
        draw()
      }
      const take = (next: Deck) => {
        pages = structuredClone(next)
        chosen = Math.min(chosen, all().length - 1)
        draw()
      }
      stop = ctx.link.on('deck', take)
      ctx.link.call('deck.get').then(take, ctx.report)
    },
    close: () => stop(),
    turn: (steps) => {
      if (list) return list.move(steps)
      const before = sheet().index
      if (editing) {
        for (let i = 0; i < Math.abs(steps); i++) shift(Math.sign(steps))
        return draw()
      }
      chosen = Math.max(0, Math.min(chosen + steps, all().length - 1))
      if (sheet().index === before) mark()
      else draw()
    },
    hub: (down) => {
      if (!down) return
      if (list) return list.confirm()
      if (editing) {
        editing = false
        draw()
        return void save()
      }
      const tile = current()?.tile
      if (tile) press(tile)
      else choose()
    },
  }
}
