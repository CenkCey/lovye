import { Pause, Play, SkipBack, SkipForward, Sun, Volume2, VolumeX } from 'lucide'
import { CHARTS, HISTORY_LENGTH, type ChartKind, type Metric, type SystemStats, type Tile, type Widget, type WidgetKind } from '@lovye/shared'
import { ACTIONS, runTile, type ActionId, type Source } from './actions.ts'
import { h, percent, s, size } from './dom.ts'
import type { Feed } from './feed.ts'
import { ACTION_ICONS, TILE_ICONS, icon } from './icons.ts'

export const WIDGET_NAMES: Record<WidgetKind, string> = {
  key: 'Tuş', clock: 'Saat', chart: 'Grafik', meters: 'Göstergeler', media: 'Çalan parça', level: 'Düzey', mixer: 'Uygulama sesleri', processes: 'İşlemler', windows: 'Pencereler',
}

export const CHART_NAMES: Record<ChartKind, string> = { cpu: 'İşlemci', gpu: 'Ekran kartı', memory: 'Bellek', network: 'Ağ' }

const HEIGHT = 100
const WIDTH = 236
const icons = new Map<string, Promise<string>>()

export interface Live {
  element: HTMLElement
  stop(): void
}

type Build = (widget: Widget, feed: Feed, source: Source) => Live

function path(values: number[], top: number): string {
  const start = HISTORY_LENGTH - values.length
  return values.map((v, i) => `${i ? 'L' : 'M'}${(((start + i) * WIDTH) / (HISTORY_LENGTH - 1)).toFixed(1)} ${(HEIGHT - 3 - Math.min(1, v / top) * (HEIGHT - 8)).toFixed(1)}`).join('')
}

const rate = (bytes: number) => `${size(bytes)}/sn`

function chartValue(kind: ChartKind, stats: SystemStats): string {
  if (kind === 'cpu') return percent(stats.cpu)
  if (kind === 'gpu') return stats.gpu === null ? 'Yok' : percent(stats.gpu)
  if (kind === 'memory') return percent(stats.memory)
  return ''
}

const chart: Build = (widget, feed) => {
  const kind = widget.chart ?? CHARTS[0]
  const metrics: Metric[] = kind === 'network' ? ['down', 'up'] : [kind]
  const value = h('b', {})
  const legend = h('small', { className: 'legend' })
  const lines = metrics.map((_, i) => s('path', { class: `line line${i + 1}`, 'vector-effect': 'non-scaling-stroke' }))
  const area = s('path', { class: 'area' })
  const plot = s('svg', { viewBox: `0 0 ${WIDTH} ${HEIGHT}`, preserveAspectRatio: 'none', class: 'plot' }, ...[0.25, 0.5, 0.75].map((y) => s('line', { x1: 0, x2: WIDTH, y1: HEIGHT * y, y2: HEIGHT * y, 'vector-effect': 'non-scaling-stroke' })), area, ...lines)
  const tip = h('span', { className: 'tip', hidden: true })
  const element = h('div', { className: 'w-chart' }, h('header', {}, h('span', {}, CHART_NAMES[kind]), value, legend), h('div', { className: 'plot-box' }, plot as unknown as Node, tip))
  let last: SystemStats | undefined

  const show = (event: PointerEvent) => {
    if (!last) return
    const box = plot.getBoundingClientRect()
    const ratio = Math.min(1, Math.max(0, (event.clientX - box.left) / box.width))
    const ago = Math.round((1 - ratio) * (HISTORY_LENGTH - 1))
    const texts = metrics.map((m) => {
      const v = last!.history[m].at(-1 - ago)
      return v === undefined ? '' : kind === 'network' ? `${m === 'down' ? 'İnen' : 'Giden'} ${rate(v)}` : percent(v)
    })
    if (!texts[0]) return
    tip.textContent = `${texts.join(', ')}${ago ? `, ${ago} sn önce` : ''}`
    tip.style.left = `${Math.min(82, Math.max(18, ratio * 100))}%`
    tip.hidden = false
  }
  element.addEventListener('pointerdown', show)
  element.addEventListener('pointermove', show)
  for (const name of ['pointerup', 'pointerleave', 'pointercancel']) element.addEventListener(name, () => (tip.hidden = true))

  const stop = feed.watch('stats', (stats) => {
    last = stats
    const rows = metrics.map((m) => stats.history[m])
    const top = kind === 'network' ? Math.max(100_000, ...rows.flat()) * 1.1 : 1
    rows.forEach((row, i) => lines[i]!.setAttribute('d', path(row, top)))
    const first = rows[0]!
    const from = ((HISTORY_LENGTH - first.length) * WIDTH) / (HISTORY_LENGTH - 1)
    area.setAttribute('d', first.length > 1 ? `${path(first, top)}L${WIDTH} ${HEIGHT}L${from.toFixed(1)} ${HEIGHT}Z` : '')
    value.textContent = chartValue(kind, stats)
    if (kind === 'network') legend.replaceChildren(h('i', {}), `İnen ${rate(stats.down)}`, h('i', { className: 'second' }), `Giden ${rate(stats.up)}`)
    else if (kind === 'memory') legend.textContent = `${size(stats.memoryUsed)} / ${size(stats.memoryTotal)}`
  })
  return { element, stop }
}

const meters: Build = (_widget, feed) => {
  const element = h('div', { className: 'w-meters' })
  const stop = feed.watch('stats', (stats) => {
    const rows: [string, number | null][] = [['İşlemci', stats.cpu], ['Ekran kartı', stats.gpu], ['Bellek', stats.memory], ['Disk', stats.disk], ['Pil', stats.battery]]
    element.replaceChildren(
      ...rows.filter((row): row is [string, number] => row[1] !== null).map(([name, value]) => h('div', {}, h('span', {}, name, h('b', {}, percent(value))), h('u', { style: `--level: ${value}` }))),
    )
  })
  return { element, stop }
}

const clock: Build = (_widget, feed) => {
  const time = h('b', {})
  const date = h('span', {})
  const element = h('div', { className: 'w-clock' }, time, date)
  const stop = feed.watch('clock', (now) => {
    time.textContent = now.toLocaleTimeString('tr', { hour: '2-digit', minute: '2-digit' })
    date.textContent = now.toLocaleDateString('tr', { weekday: 'long', day: 'numeric', month: 'long' })
  })
  return { element, stop }
}

const media: Build = (_widget, feed, source) => {
  const cover = h('div', { className: 'cover' })
  const title = h('b', {})
  const artist = h('span', {})
  const press = (k: string) => () => {
    source.input({ t: 'key', k })
    setTimeout(() => void feed.refresh('media'), 600)
  }
  const play = h('button', { type: 'button', className: 'main', aria: { label: 'Çal veya duraklat' }, onclick: press('PlayPause') })
  const controls = h('div', { className: 'controls' },
    h('button', { type: 'button', aria: { label: 'Önceki parça' }, onclick: press('PreviousTrack') }, icon(SkipBack)), play,
    h('button', { type: 'button', aria: { label: 'Sonraki parça' }, onclick: press('NextTrack') }, icon(SkipForward)))
  const element = h('div', { className: 'w-media' }, cover, h('div', { className: 'track' }, title, artist), controls)
  const stop = feed.watch('media', (now) => {
    title.textContent = now?.title ?? 'Çalan parça yok'
    artist.textContent = now?.artist ?? ''
    cover.style.backgroundImage = now?.cover ? `url(${now.cover})` : ''
    play.replaceChildren(icon(now?.playing ? Pause : Play))
  })
  return { element, stop }
}

const level: Build = (widget, feed, source) => {
  const isVolume = widget.level !== 'brightness'
  const isTall = widget.h > widget.w
  const text = h('b', {})
  const mark = h('span', { className: 'mark' })
  const element = h('div', { className: `w-level${isTall ? ' tall' : ''}`, role: 'slider', aria: { label: isVolume ? 'Ses' : 'Parlaklık' } }, h('i', {}), mark, text)
  let value = 0
  let busy = 0
  let timer: ReturnType<typeof setTimeout> | undefined
  const draw = (muted = false, usable = true) => {
    element.style.setProperty('--level', usable && !muted ? String(value) : '0')
    element.setAttribute('aria-valuenow', String(Math.round(value * 100)))
    text.textContent = !usable ? 'Yok' : muted ? 'Sessiz' : percent(value)
    mark.replaceChildren(icon(isVolume ? (muted ? VolumeX : Volume2) : Sun))
  }
  const drag = (event: PointerEvent) => {
    const box = element.getBoundingClientRect()
    value = Math.min(1, Math.max(0, isTall ? 1 - (event.clientY - box.top) / box.height : (event.clientX - box.left) / box.width))
    busy = Date.now()
    draw()
    timer ??= setTimeout(() => {
      timer = undefined
      const work = isVolume ? source.call('volume.set', { level: value, muted: false }) : source.call('brightness.set', { level: value })
      work.catch(source.report)
    }, isVolume ? 30 : 120)
  }
  element.addEventListener('pointerdown', (event) => {
    element.setPointerCapture(event.pointerId)
    drag(event)
  })
  element.addEventListener('pointermove', (event) => element.hasPointerCapture(event.pointerId) && drag(event))
  draw()
  const isBusy = () => Date.now() - busy < 1500
  const stop = isVolume
    ? feed.watch('volume', (v) => {
        if (isBusy()) return
        value = v.level
        draw(v.muted, v.exact)
      })
    : feed.watch('brightness', (v) => {
        if (isBusy()) return
        value = v ?? 0
        draw(false, v !== null)
      })
  return { element, stop }
}

const letter = (name: string) => h('i', { className: 'letter' }, name.slice(0, 1).toLocaleUpperCase('tr'))

const mixer: Build = (_widget, feed, source) => {
  const list = h('div', { className: 'rows' })
  const element = h('div', { className: 'w-list' }, h('header', {}, WIDGET_NAMES.mixer), list)
  let held = false
  const stop = feed.watch('mixer', (entries) => {
    if (held) return
    list.replaceChildren(
      ...entries.map((entry) => {
        const bar = h('u', { style: `--level: ${entry.muted ? 0 : entry.level}` })
        const row = h('div', { className: 'mix' }, entry.icon ? h('img', { src: entry.icon, alt: '' }) : letter(entry.name), h('span', {}, entry.name, bar))
        let timer: ReturnType<typeof setTimeout> | undefined
        const drag = (event: PointerEvent) => {
          const box = bar.getBoundingClientRect()
          entry.level = Math.min(1, Math.max(0, (event.clientX - box.left) / box.width))
          bar.style.setProperty('--level', String(entry.level))
          timer ??= setTimeout(() => {
            timer = undefined
            source.call('mixer.set', { pid: entry.pid, level: entry.level, muted: false }).catch(source.report)
          }, 40)
        }
        row.addEventListener('pointerdown', (event) => {
          held = true
          row.setPointerCapture(event.pointerId)
          drag(event)
        })
        row.addEventListener('pointermove', (event) => row.hasPointerCapture(event.pointerId) && drag(event))
        for (const name of ['pointerup', 'pointercancel']) row.addEventListener(name, () => (held = false))
        return row
      }),
      entries.length ? '' : h('p', {}, 'Şu an ses çıkaran uygulama yok'),
    )
  })
  return { element, stop }
}

const processes: Build = (_widget, feed) => {
  const list = h('div', { className: 'rows' })
  const element = h('div', { className: 'w-list' }, h('header', {}, WIDGET_NAMES.processes), list)
  const stop = feed.watch('processes', (entries) => list.replaceChildren(...entries.slice(0, 12).map((p) => h('div', { className: 'pair' }, h('span', {}, p.name), h('small', {}, percent(p.cpu)), h('small', {}, size(p.memory))))))
  return { element, stop }
}

const windows: Build = (_widget, feed, source) => {
  const list = h('div', { className: 'rows' })
  const element = h('div', { className: 'w-list' }, h('header', {}, WIDGET_NAMES.windows), list)
  const stop = feed.watch('windows', (entries) =>
    list.replaceChildren(
      ...entries.map((w) =>
        h('button', { type: 'button', aria: { current: String(w.active) }, onclick: () => {
          source.call('windows.act', { id: w.id, action: 'focus' }).then(() => feed.refresh('windows'), source.report)
        } }, w.icon ? h('img', { src: w.icon, alt: '' }) : letter(w.app), h('span', {}, w.title))),
      entries.length ? '' : h('p', {}, 'Açık pencere yok'),
    ))
  return { element, stop }
}

export function tileArt(tile: Tile, source: Source): HTMLElement {
  const isAction = tile.kind === 'action'
  const holder = h('span', { className: 'art' }, icon(isAction ? (ACTION_ICONS[tile.ref as ActionId] ?? TILE_ICONS.action) : TILE_ICONS[tile.kind]))
  if (tile.kind !== 'app') return holder
  let found = icons.get(tile.ref)
  if (!found) {
    found = source.call('apps.icon', { id: tile.ref })
    found.catch(() => icons.delete(tile.ref))
    icons.set(tile.ref, found)
  }
  found.then((src) => src && holder.replaceChildren(h('img', { src, alt: '' })), () => undefined)
  return holder
}

const key: Build = (widget, _feed, source) => {
  const tile = widget.tile!
  const tone = tile.kind === 'action' ? (ACTIONS[tile.ref as ActionId]?.tone ?? 1) : tile.kind === 'app' ? 0 : tile.kind === 'folder' ? 2 : 1
  const element = h('button', { type: 'button', className: `w-key tone${tone}`, aria: { label: tile.label }, onclick: () => void runTile(tile, source).catch(source.report) }, tileArt(tile, source), h('b', {}, tile.label))
  return { element, stop: () => undefined }
}

const BUILDERS: Record<WidgetKind, Build> = { key, clock, chart, meters, media, level, mixer, processes, windows }

export const buildWidget: Build = (widget, feed, source) => BUILDERS[widget.kind](widget, feed, source)
