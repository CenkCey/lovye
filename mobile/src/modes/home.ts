import { DEFAULT_DESIGN, SMALLEST, WIDGET_KINDS, freeSpot, randomId, sameDesign, webAddress, type AppInfo, type Design, type Tile, type Widget, type WidgetKind } from '@lovye/shared'
import { ACTIONS, Board, WIDGET_NAMES, h, icon, ACTION_ICONS, parseShortcut, type ActionId } from '@lovye/ui'
import { feel } from '../native.ts'
import { Picker } from './list.ts'
import type { Context, Key, Mode } from './mode.ts'

export async function addTile(context: Context, tile: Tile) {
  const design = structuredClone(await context.link.call('design.get'))
  const size = SMALLEST.key
  const page = design.pages.find((p) => freeSpot(p, size)) ?? { id: randomId(6), name: `Sayfa ${design.pages.length + 1}`, widgets: [] }
  if (!design.pages.includes(page)) design.pages.push(page)
  page.widgets.push({ id: randomId(8), kind: 'key', ...freeSpot(page, size)!, ...size, tile: { ...tile, label: tile.label.slice(0, 60) } })
  await context.link.call('design.set', { design })
  context.say(`${tile.label} panoya eklendi`)
}

export function home(): Mode {
  let context: Context
  let design: Design = DEFAULT_DESIGN
  let board: Board
  let body: HTMLElement
  let dots: HTMLElement
  let stops: (() => void)[] = []

  const save = () => context.link.call('design.set', { design }).catch(context.report)
  const drawDots = () => dots.replaceChildren(...(board.pages.length > 1 ? board.pages.map((page, i) => h('button', { type: 'button', aria: { label: page.name, current: String(i === board.index) }, onclick: () => board.open(i) })) : []))
  const back = () => {
    body.replaceChildren(board.element, dots)
    drawKeys()
  }
  const add = (widget: Omit<Widget, 'id' | 'x' | 'y'>) => {
    back()
    if (!board.add(widget)) context.say('Bu sayfada yer kalmadı')
  }
  const addKey = (tile: Tile) => add({ kind: 'key', w: 1, h: 1, tile: { ...tile, label: tile.label.slice(0, 60) } })
  const ask = (question: string) => window.prompt(question)?.trim() ?? ''

  const pickApp = () => {
    let apps: AppInfo[] = []
    const picker = new Picker<AppInfo>((app) => [h('i', { className: 'letter' }, app.name.slice(0, 1).toLocaleUpperCase('tr')), h('span', {}, h('b', {}, app.name))], (app) => addKey({ kind: 'app', ref: app.id, label: app.name }), true)
    const search = h('input', { type: 'search', placeholder: 'Uygulama ara', oninput: () => fill() })
    const fill = () => picker.fill(apps.filter((a) => a.name.toLocaleLowerCase('tr').includes(search.value.toLocaleLowerCase('tr').trim())), 'Bu adla uygulama yok', -1)
    body.replaceChildren(h('div', { className: 'column glass' }, search, picker.element))
    picker.fill([], 'Uygulamalar getiriliyor')
    context.link.call('apps.list').then((found) => ((apps = found), fill()), context.report)
  }
  const pickAction = () => {
    const picker = new Picker<ActionId>((id) => [icon(ACTION_ICONS[id]), h('span', {}, h('b', {}, ACTIONS[id].label))], (id) => addKey({ kind: 'action', ref: id, label: ACTIONS[id].label.split(',')[0]! }), true)
    body.replaceChildren(h('div', { className: 'column glass' }, picker.element))
    picker.fill(Object.keys(ACTIONS) as ActionId[], '', -1)
  }
  const askUrl = () => {
    const typed = ask('Açılacak adres')
    const ref = typed && webAddress(typed)
    if (ref) addKey({ kind: 'url', ref, label: new URL(ref).hostname.replace(/^www\./, '') })
    else if (typed) context.say('Bu adres açılamıyor')
  }
  const askShortcut = () => {
    const ref = ask('Kısayol, örnek: ctrl+shift+t')
    if (!ref) return
    if (!parseShortcut(ref)) return context.say('Bu kısayol anlaşılamadı')
    addKey({ kind: 'shortcut', ref, label: ask('Tuşun adı') || ref })
  }
  const askCommand = () => {
    const ref = ask('Çalışacak komut')
    if (ref) addKey({ kind: 'command', ref, label: ask('Tuşun adı') || ref })
  }
  const chooseKey = () =>
    context.setKeys([
      { label: 'Vazgeç', press: back },
      { label: 'Uygulama', press: pickApp },
      { label: 'Hazır işlem', press: pickAction },
      { label: 'Bağlantı', press: askUrl },
      { label: 'Kısayol', press: askShortcut },
      { label: 'Komut', press: askCommand },
    ])
  const chooseWidget = () => {
    const start = (kind: WidgetKind): Partial<Widget> => (kind === 'chart' ? { chart: 'cpu', w: 3, h: 2 } : kind === 'level' ? { level: 'volume', w: 3 } : {})
    context.setKeys([
      { label: 'Vazgeç', press: back },
      ...WIDGET_KINDS.filter((kind) => kind !== 'key').map((kind) => ({ label: WIDGET_NAMES[kind], press: () => add({ kind, ...SMALLEST[kind], ...start(kind) }) })),
    ])
  }
  const drawKeys = () => {
    const { chosen } = board
    const keys: Key[] = board.isEditing
      ? [
          { label: 'Bitti', pressed: true, press: () => (board.edit(false), drawKeys()) },
          ...(chosen ? [{ label: 'Kaldır', press: () => board.remove(chosen.id) }] : []),
          { label: 'Tuş ekle', press: chooseKey },
          { label: 'Widget ekle', press: chooseWidget },
          { label: 'Yeni sayfa', press: () => board.addPage(`Sayfa ${board.pages.length + 1}`) },
          ...(board.pages.length > 1 ? [{ label: 'Sayfayı kaldır', press: () => board.removePage() }] : []),
        ]
      : [{ label: 'Düzenle', press: () => {
          board.edit(true)
          drawKeys()
          context.say('Sürükleyerek taşı, köşesinden boyutlandır')
        } }]
    context.setKeys(keys)
  }

  return {
    name: 'Pano',
    still: true,
    open(stage, ctx) {
      context = ctx
      dots = h('div', { className: 'dots' })
      board = new Board(ctx.source, {
        change: (pages) => {
          design = { ...design, pages: structuredClone(pages) }
          drawDots()
          drawKeys()
          void save()
        },
        select: () => drawKeys(),
        page: () => {
          feel('detent')
          drawDots()
        },
        feel: () => feel('tick'),
      })
      body = h('div', { className: 'home' }, board.element, dots)
      stage.append(body)
      const take = (next: Design) => {
        if (board.isDragging) return
        design = structuredClone(next)
        board.element.classList.toggle('unlabelled', !design.look.labels)
        if (board.pages.length === 0 || !sameDesign({ ...design, pages: board.pages }, design)) board.show(design.pages)
        drawDots()
      }
      take(ctx.link.design)
      drawKeys()
      stops = [ctx.link.on('design', take), () => board.stop()]
    },
    close: () => stops.forEach((stop) => stop()),
    turn: () => undefined,
    hub: () => undefined,
  }
}
