import type { Modifier } from '@lovye/shared'
import type { Context } from './mode.ts'
import { takeShot } from './screen.ts'

type Run = (context: Context) => unknown

const key = (k: string, m?: Modifier[]): Run => ({ link }) => link.input({ t: 'key', k, m })
const volume = (change: number): Run => ({ link }) => {
  for (let i = 0; i < Math.abs(change); i++) link.input({ t: 'key', k: change > 0 ? 'VolumeUp' : 'VolumeDown' })
}
const light = (change: number): Run => async ({ link, say }) => {
  const level = await link.call('brightness.get')
  if (level === null) return say('Bu ekranın parlaklığı buradan değiştirilemiyor')
  await link.call('brightness.set', { level: Math.min(1, Math.max(0, level + change)) })
}
const power = (action: 'lock' | 'display' | 'sleep'): Run => ({ link }) => link.call('system.power', { action })
const command = (ref: string): Run => ({ link }) => link.call('deck.open', { kind: 'command', ref })

export const ACTIONS: Record<string, { label: string; icon: string; run: Run }> = {
  play: { label: 'Çal, duraklat', icon: 'M4 5v14l9-7zM15 5h2.5v14H15zM19.5 5H22v14h-2.5z', run: key('PlayPause') },
  previous: { label: 'Önceki parça', icon: 'M4 5h3v14H4zM20 5v14L8 12z', run: key('PreviousTrack') },
  next: { label: 'Sonraki parça', icon: 'M17 5h3v14h-3zM4 5v14l12-7z', run: key('NextTrack') },
  mute: { label: 'Sustur', icon: 'M3 9v6h4l5 5V4L7 9zM15 9l1.5-1.5L19 10l2.500-2.500L23 9l-2.500 2.500L23 14l-1.500 1.500L19 13l-2.500 2.500L15 14l2.500-2.500z', run: key('VolumeMute') },
  louder: { label: 'Sesi aç', icon: 'M3 9v6h4l5 5V4L7 9zM17 8h2v3h3v2h-3v3h-2v-3h-3v-2h3z', run: volume(3) },
  quieter: { label: 'Sesi kıs', icon: 'M3 9v6h4l5 5V4L7 9zM14 11h8v2h-8z', run: volume(-3) },
  brighter: { label: 'Aydınlat', icon: 'M12 7a5 5 0 100 10 5 5 0 000-10zM11 1h2v4h-2zM11 19h2v4h-2zM1 11h4v2H1zM19 11h4v2h-4z', run: light(0.1) },
  dimmer: { label: 'Karart', icon: 'M12 8a4 4 0 100 8 4 4 0 000-8zM11 3h2v3h-2zM11 18h2v3h-2zM3 11h3v2H3zM18 11h3v2h-3z', run: light(-0.1) },
  desktop: { label: 'Masaüstü', icon: 'M2 4h20v13H2zM8 19h8v2H8z', run: key('d', ['win']) },
  shot: { label: 'Ekran görüntüsü', icon: 'M8 4l-2 3H2v13h20V7h-4l-2-3zM12 9a4.500 4.500 0 110 9 4.500 4.500 0 010-9z', run: async (context) => {
    const displays = await context.link.call('screen.list')
    await takeShot(context, (displays.find((d) => d.primary) ?? displays[0])!.id)
  } },
  tasks: { label: 'Görev Yöneticisi', icon: 'M3 13h4v8H3zM10 7h4v14h-4zM17 3h4v18h-4z', run: key('Escape', ['ctrl', 'shift']) },
  lock: { label: 'Kilitle', icon: 'M5 10h2V7a5 5 0 0110 0v3h2v11H5zM9.500 10h5V7a2.500 2.500 0 00-5 0z', run: power('lock') },
  sleep: { label: 'Uyut', icon: 'M20 15A9 9 0 119 4a7 7 0 0011 11z', run: power('sleep') },
  display: { label: 'Ekranı kapat', icon: 'M11 2h2v10h-2zM7 5l1.200 1.600a7 7 0 107.600 0L17 5a9 9 0 11-10 0z', run: power('display') },
  calculator: { label: 'Hesap makinesi', icon: 'M5 2h14v20H5zM8 5v4h8V5zM8 12v2h2v-2zM11 12v2h2v-2zM14 12v2h2v-2zM8 16v2h2v-2zM11 16v2h2v-2zM14 16v2h2v-2z', run: command('start calc') },
  prompt: { label: 'Komut İstemi', icon: 'M2 4h20v16H2zM5 8l4 4-4 4 1.500 1.500L12 12 6.500 6.500zM12 15v2h6v-2z', run: command('start cmd') },
}

export const KIND_ICONS = {
  folder: 'M2 5h7l2 3h11v12H2z',
  url: 'M12 2a10 10 0 100 20 10 10 0 000-20zM4.200 11h15.600v2H4.200zM11 4h2v16h-2z',
  shortcut: 'M2 5h20v14H2zM5 8v2h2V8zM9 8v2h2V8zM13 8v2h2V8zM17 8v2h2V8zM7 14v2h10v-2z',
  command: 'M2 4h20v16H2zM5 8l4 4-4 4 1.500 1.500L12 12 6.500 6.500zM12 15v2h6v-2z',
  app: 'M3 3h8v8H3zM13 3h8v8h-8zM3 13h8v8H3zM13 13h8v8h-8z',
}
