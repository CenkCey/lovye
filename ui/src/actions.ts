import type { Args, Input, Modifier, Operation, Result, Tile } from '@lovye/shared'
import { ACTION_ICONS } from './icons.ts'

export interface Source {
  call<K extends Operation>(op: K, ...rest: Args<K> extends void ? [] : [Args<K>]): Promise<Result<K>>
  input(message: Input): void
  say(message: string): void
  report(error: unknown): void
  shot(): Promise<void>
}

type Run = (source: Source) => unknown

const key = (k: string, m?: Modifier[]): Run => ({ input }) => input({ t: 'key', k, m })
const volume = (step: 'VolumeUp' | 'VolumeDown'): Run => ({ input }) => {
  for (let i = 0; i < 3; i++) input({ t: 'key', k: step })
}
const light = (change: number): Run => async ({ call, say }) => {
  const level = await call('brightness.get')
  if (level === null) return say('Bu ekranın parlaklığı buradan değiştirilemiyor')
  await call('brightness.set', { level: Math.min(1, Math.max(0, level + change)) })
}
const power = (action: 'lock' | 'display' | 'sleep'): Run => ({ call }) => call('system.power', { action })
const command = (ref: string): Run => ({ call }) => call('key.open', { kind: 'command', ref })

export type ActionId = keyof typeof ACTION_ICONS

export const ACTIONS: Record<ActionId, { label: string; tone: number; run: Run }> = {
  play: { label: 'Çal, duraklat', tone: 1, run: key('PlayPause') },
  previous: { label: 'Önceki parça', tone: 1, run: key('PreviousTrack') },
  next: { label: 'Sonraki parça', tone: 1, run: key('NextTrack') },
  mute: { label: 'Sustur', tone: 3, run: key('VolumeMute') },
  louder: { label: 'Sesi aç', tone: 3, run: volume('VolumeUp') },
  quieter: { label: 'Sesi kıs', tone: 3, run: volume('VolumeDown') },
  brighter: { label: 'Aydınlat', tone: 2, run: light(0.1) },
  dimmer: { label: 'Karart', tone: 2, run: light(-0.1) },
  desktop: { label: 'Masaüstü', tone: 4, run: key('d', ['win']) },
  shot: { label: 'Ekran görüntüsü', tone: 4, run: ({ shot }) => shot() },
  tasks: { label: 'Görev Yöneticisi', tone: 4, run: key('Escape', ['ctrl', 'shift']) },
  lock: { label: 'Kilitle', tone: 2, run: power('lock') },
  sleep: { label: 'Uyut', tone: 2, run: power('sleep') },
  display: { label: 'Ekranı kapat', tone: 2, run: power('display') },
  calculator: { label: 'Hesap makinesi', tone: 4, run: command('start calc') },
  prompt: { label: 'Komut İstemi', tone: 4, run: command('start cmd') },
}

const WORDS: Record<string, Modifier> = { ctrl: 'ctrl', control: 'ctrl', alt: 'alt', shift: 'shift', win: 'win', windows: 'win' }
const KEY_NAMES: Record<string, string> = {
  enter: 'Enter', esc: 'Escape', tab: 'Tab', space: 'Space', boşluk: 'Space', del: 'Delete', delete: 'Delete', backspace: 'Backspace', home: 'Home', end: 'End',
  up: 'Up', down: 'Down', left: 'Left', right: 'Right', pageup: 'PageUp', pagedown: 'PageDown',
}

export function parseShortcut(value: string): { k: string; m: Modifier[] } | null {
  const parts = value.toLowerCase().split('+').map((p) => p.trim()).filter(Boolean)
  const last = parts.pop()
  if (!last) return null
  const m = parts.map((p) => WORDS[p])
  const k = KEY_NAMES[last] ?? (/^[a-z0-9]$/.test(last) ? last : /^f([1-9]|1\d|2[0-4])$/.test(last) ? last.toUpperCase() : null)
  return k && m.every((x) => x !== undefined) ? { k, m } : null
}

export async function runTile(tile: Tile, source: Source): Promise<void> {
  if (tile.kind === 'action') await ACTIONS[tile.ref as ActionId]?.run(source)
  else if (tile.kind === 'app') await source.call('apps.launch', { id: tile.ref })
  else if (tile.kind === 'shortcut') {
    const keys = parseShortcut(tile.ref)
    if (keys) source.input({ t: 'key', ...keys })
  } else await source.call('key.open', { kind: tile.kind, ref: tile.ref })
}
