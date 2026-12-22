import type { AppInfo, WindowInfo } from '@lovye/shared'
import { h } from '@lovye/ui'
import { Picker } from './list.ts'
import { viewWindow } from './screen.ts'
import type { Context, Mode } from './mode.ts'

export function windows(): Mode {
  let context: Context
  let apps: AppInfo[] = []
  let isLauncher = false
  let body: HTMLElement
  let timer: ReturnType<typeof setInterval>
  let signature = ''

  const act = async (action: 'focus' | 'minimize' | 'maximize' | 'close') => {
    const window = open.chosen
    if (!window) return
    await context.link.call('windows.act', { id: window.id, action })
    setTimeout(() => void refresh(), 250)
  }
  const launch = async (app: AppInfo | undefined) => {
    if (!app) return
    await context.link.call('apps.launch', { id: app.id })
    context.say(`${app.name} açılıyor`)
  }
  const open = new Picker<WindowInfo>(
    (w) => [
      w.icon ? h('img', { src: w.icon, alt: '' }) : h('i', { className: 'letter' }, w.app.slice(0, 1).toLocaleUpperCase('tr')),
      h('span', {}, h('b', {}, w.title), h('small', {}, w.minimized ? `${w.app}, küçültülmüş` : w.active ? `${w.app}, önde` : w.app)),
    ],
    () => void act('focus').catch((e) => context.report(e)),
  )
  const catalog = new Picker<AppInfo>(
    (app) => [h('i', { className: 'letter' }, app.name.slice(0, 1).toLocaleUpperCase('tr')), h('span', {}, h('b', {}, app.name))],
    (app) => void launch(app).catch((e) => context.report(e)),
  )
  const refresh = async () => {
    if (isLauncher || context.link.state !== 'online') return
    const next = await context.link.call('windows.list')
    const mark = JSON.stringify(next)
    if (mark === signature) return
    const before = open.chosen?.id
    signature = mark
    open.fill(next, 'Açık pencere yok', Math.max(0, next.findIndex((w) => w.id === before)))
  }
  const draw = () => {
    if (isLauncher) {
      const filter = () => {
        const words = search.value.toLocaleLowerCase('tr').trim()
        catalog.fill(apps.filter((a) => a.name.toLocaleLowerCase('tr').includes(words)), 'Bu adla uygulama yok')
      }
      const search = h('input', { type: 'search', placeholder: 'Uygulama ara', oninput: filter, enterKeyHint: 'go', onkeydown: (e) => {
        if (e.key === 'Enter') void launch(catalog.chosen).catch(context.report)
      } })
      body.replaceChildren(search, catalog.element)
      catalog.fill([], 'Uygulamalar getiriliyor')
      context.link.call('apps.list').then((list) => ((apps = list), filter()), context.report)
    } else {
      body.replaceChildren(open.element)
      signature = ''
      refresh().catch(context.report)
    }
    context.setHub(isLauncher ? 'Başlat' : 'Öne getir')
    const swap = { label: isLauncher ? 'Açık pencereler' : 'Uygulama başlat', press: () => ((isLauncher = !isLauncher), draw()) }
    const run = (label: string, action: 'minimize' | 'maximize' | 'close') => ({ label, press: () => act(action).catch(context.report) })
    context.setKeys(isLauncher ? [swap] : [swap, { label: 'Görüntüle', press: () => open.chosen && (viewWindow(open.chosen), context.go('Ekran')) }, run('Küçült', 'minimize'), run('Büyüt', 'maximize'), run('Kapat', 'close')])
  }

  return {
    name: 'Pencere',
    step: 26,
    open(stage, ctx) {
      context = ctx
      isLauncher = false
      body = h('div', { className: 'column glass' })
      stage.append(body)
      draw()
      timer = setInterval(() => refresh().catch(() => undefined), 2500)
    },
    close: () => clearInterval(timer),
    turn: (steps) => (isLauncher ? catalog : open).move(steps),
    hub: (down) => {
      if (!down) return
      ;(isLauncher ? launch(catalog.chosen) : act('focus')).catch(context.report)
    },
  }
}
