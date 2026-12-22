import type { MixerEntry, NowPlaying, Volume } from '@lovye/shared'
import { h, percent } from '@lovye/ui'
import { Picker } from './list.ts'
import type { Context, Mode } from './mode.ts'

export function sound(): Mode {
  let context: Context
  let view: 'volume' | 'mixer' | 'light' = 'volume'
  let volume: Volume = { level: 0, muted: false, exact: true }
  let light: number | null = null
  let media: NowPlaying | null = null
  let body: HTMLElement
  let timer: ReturnType<typeof setInterval>
  const pending = new Map<string, ReturnType<typeof setTimeout>>()

  const cover = h('img', { alt: '' })
  const track = h('div', { className: 'track' }, cover, h('span', {}, h('b', {}), h('small', {})))
  const number = h('output', {})
  const note = h('p', {})
  const meter = h('div', { className: 'sound glass' }, track, number, note)
  const picker = new Picker<MixerEntry>(
    (m) => [
      m.icon ? h('img', { src: m.icon, alt: '' }) : h('i', { className: 'letter' }, m.name.slice(0, 1).toLocaleUpperCase('tr')),
      h('span', {}, h('b', {}, m.name), h('u', { style: `--level: ${m.muted ? 0 : m.level}` })),
      h('small', {}, m.muted ? 'Sessiz' : percent(m.level)),
    ],
    () => toggleApp(),
  )

  const later = (name: string, wait: number, work: () => Promise<unknown>) => {
    if (pending.has(name)) return
    pending.set(name, setTimeout(() => {
      pending.delete(name)
      work().catch(context.report)
    }, wait))
  }
  const key = (label: string, k: string) => ({ label, press: () => context.link.input({ t: 'key', k }) })
  const show = (level: number, lit: boolean, detail: string, text = String(Math.round(level * 100))) => {
    number.textContent = text
    note.textContent = detail
    context.setLevel(lit ? level : 0)
  }
  const draw = () => {
    if (view === 'mixer') {
      context.setHub('Sustur')
      return context.setLevel(picker.chosen ? (picker.chosen.muted ? 0 : picker.chosen.level) : 0)
    }
    if (view === 'light') show(light ?? 0, light !== null, light === null ? 'Bu ekranın parlaklığı buradan değiştirilemiyor' : 'Ekran parlaklığı', light === null ? '0' : undefined)
    else show(volume.level, volume.exact && !volume.muted, volume.muted ? 'Sessiz' : volume.exact ? 'Bilgisayarın ses düzeyi' : 'Sağdaki çubukla sesi değiştir', volume.exact ? undefined : 'Ses')
    track.hidden = view !== 'volume' || !media
    if (media) {
      track.querySelector('b')!.textContent = media.title
      track.querySelector('small')!.textContent = media.artist
      cover.hidden = !media.cover
      if (media.cover && cover.src !== media.cover) cover.src = media.cover
    }
    context.setHub(media?.playing ? 'Duraklat' : 'Çal')
  }
  const drawKeys = () => {
    const open = (label: string, next: typeof view) => ({ label, press: () => ((view = next), arrange()) })
    const tabs = [open('Ana ses', 'volume'), open('Uygulamalar', 'mixer'), open('Parlaklık', 'light')]
    const others = tabs.filter((_, i) => i !== ['volume', 'mixer', 'light'].indexOf(view))
    context.setKeys([
      ...others,
      ...(view === 'volume' ? [{ label: 'Sustur', pressed: volume.muted, press: () => change({ muted: !volume.muted }) }, key('Önceki', 'PreviousTrack'), key('Sonraki', 'NextTrack'), key('Durdur', 'StopMedia')] : []),
    ])
  }
  const arrange = () => {
    context.setLevel(null)
    body.replaceChildren(view === 'mixer' ? h('div', { className: 'column glass' }, picker.element) : meter)
    draw()
    drawKeys()
    void refresh(true).catch(context.report)
  }
  const refresh = async (first = false) => {
    if (context.link.state !== 'online' || pending.size > 0) return
    if (view === 'volume') {
      if (first) volume = await context.link.call('volume.get')
      const next = await context.link.call('media.get')
      media = next
      draw()
      if (first) drawKeys()
    } else if (view === 'mixer') {
      const list = await context.link.call('mixer.list')
      if (pending.size === 0) picker.fill(list, 'Şu an ses çıkaran uygulama yok', Math.max(0, list.findIndex((m) => m.pid === picker.chosen?.pid)))
      draw()
    } else if (first) {
      light = await context.link.call('brightness.get')
      draw()
    }
  }
  const change = (next: { level?: number; muted?: boolean }) => {
    if (!volume.exact) return context.link.input({ t: 'key', k: 'VolumeMute' })
    volume = { ...volume, ...next }
    draw()
    if (next.level === undefined) drawKeys()
    later('volume', 30, () => context.link.call('volume.set', { level: volume.level, muted: volume.muted }))
  }
  const changeApp = (next: { level?: number; muted?: boolean }) => {
    const entry = picker.chosen
    if (!entry) return
    Object.assign(entry, next)
    picker.fill(picker.items, '', picker.index)
    draw()
    later(String(entry.pid), 40, () => context.link.call('mixer.set', { pid: entry.pid, level: entry.level, muted: entry.muted }))
  }
  const toggleApp = () => changeApp({ muted: !picker.chosen?.muted })
  const clamp = (value: number) => Math.min(1, Math.max(0, value))

  return {
    name: 'Ses',
    step: 4,
    rising: true,
    open(stage, ctx) {
      context = ctx
      view = 'volume'
      body = h('div', { className: 'fill' })
      stage.append(body)
      arrange()
      timer = setInterval(() => refresh().catch(() => undefined), 2000)
    },
    close: () => clearInterval(timer),
    turn: (steps) => {
      if (view === 'mixer') return picker.chosen && changeApp({ level: clamp(picker.chosen.level + steps * 0.02), muted: false })
      if (view === 'light') {
        if (light === null) return
        light = clamp(light + steps * 0.02)
        draw()
        return later('light', 120, () => context.link.call('brightness.set', { level: light! }))
      }
      if (volume.exact) return change({ level: clamp(volume.level + steps * 0.02), muted: false })
      for (let i = 0; i < Math.abs(steps); i++) context.link.input({ t: 'key', k: steps > 0 ? 'VolumeUp' : 'VolumeDown' })
    },
    hub: (down) => {
      if (!down) return
      if (view === 'mixer') return toggleApp()
      context.link.input({ t: 'key', k: 'PlayPause' })
      if (media) media = { ...media, playing: !media.playing }
      draw()
    },
  }
}
