import { basename } from 'node:path'
import { app, desktopCapturer, screen, shell, type Display } from 'electron'
import type { Args, DisplayInfo, Operation, Result, WindowInfo } from '@lovye/shared'
import { launchApp, listApps } from './catalog.ts'
import { saveScreenshot, saveSignature } from './capture.ts'
import type { Clipboard } from './clipboard.ts'
import { openTile, type DesignStore } from './design.ts'
import type { Desk, Rect } from './desk.ts'
import type { LeagueWatch } from './league.ts'
import { Transfers, listFiles, makeFolder } from './files.ts'
import { Sampler } from './stats.ts'
import type { Terminals } from './terminals.ts'

type HostOperation = Exclude<Operation, 'screen.start' | 'screen.stop'>
type Handlers = { [K in HostOperation]: (args: Args<K>) => Result<K> | Promise<Result<K>> }

const icons = new Map<string, Promise<string>>()

function iconFor(path: string): Promise<string> {
  if (!path || process.platform !== 'win32') return Promise.resolve('')
  let icon = icons.get(path)
  if (!icon) {
    icon = app.getFileIcon(path, { size: 'normal' }).then((image) => image.toDataURL(), () => '')
    icons.set(path, icon)
  }
  return icon
}

function displayName(display: Display, index: number): string {
  return display.label || `Ekran ${index + 1}`
}

const WINDOW = 'window:'

export function displayBounds(id: string): Rect {
  const display = screen.getAllDisplays().find((d) => String(d.id) === id) ?? screen.getPrimaryDisplay()
  return process.platform === 'win32' ? screen.dipToScreenRect(null, display.bounds) : display.bounds
}

export const targetBounds = (id: string, desk: Desk): Rect =>
  (id.startsWith(WINDOW) ? desk.windowBounds(id.slice(WINDOW.length)) : null) ?? displayBounds(id)

export async function captureSource(id: string, desk: Desk): Promise<{ source: string; width: number; height: number }> {
  if (id.startsWith(WINDOW)) {
    const handle = id.slice(WINDOW.length)
    const windows = await desktopCapturer.getSources({ types: ['window'], thumbnailSize: { width: 0, height: 0 } })
    const found = windows.find((w) => w.id.startsWith(`${WINDOW}${handle}:`))
    const bounds = desk.windowBounds(handle)
    if (!found || !bounds) throw new Error('Pencere görüntülenemiyor. Küçültülmüş olabilir.')
    return { source: found.id, width: bounds.width, height: bounds.height }
  }
  const sources = await desktopCapturer.getSources({ types: ['screen'], thumbnailSize: { width: 0, height: 0 } })
  const source = sources.find((s) => s.display_id === id) ?? sources[0]
  if (!source) throw new Error('Ekran yakalanamadı.')
  const { width, height } = displayBounds(id)
  return { source: source.id, width, height }
}

export class Control {
  readonly transfers = new Transfers()
  private handlers: Handlers

  constructor(desk: Desk, terminals: Terminals, design: DesignStore, clips: Clipboard, league: LeagueWatch) {
    const sampler = new Sampler(desk)
    this.handlers = {
      'windows.list': () =>
        Promise.all(
          desk.windows().map(async (w): Promise<WindowInfo> => {
            const { path, ...rest } = w
            return { ...rest, app: basename(path).replace(/\.exe$/i, ''), icon: await iconFor(path) }
          }),
        ),
      'windows.act': ({ id, action }) => desk.act(id, action),
      'apps.list': () => listApps(),
      'apps.launch': ({ id }) => launchApp(id),
      'apps.icon': async ({ id }) => ((await listApps()).some((item) => item.id === id) ? desk.appIcon(id) : ''),
      'design.get': () => design.get(),
      'design.set': ({ design: next }) => design.set(next),
      'key.open': ({ kind, ref }) => openTile(kind, ref),
      'league.get': () => league.current,
      'league.answer': ({ id, accept }) => league.answer(id, accept),
      'files.list': ({ path }) => listFiles(path),
      'files.open': async ({ path }) => {
        const problem = await shell.openPath(path)
        if (problem) throw new Error(problem)
      },
      'files.trash': ({ path }) => shell.trashItem(path),
      'files.folder': ({ path, name }) => makeFolder(path, name),
      'volume.get': () => desk.volume(),
      'volume.set': (change) => desk.setVolume(change),
      'mixer.list': () =>
        Promise.all(desk.sounds().map(async ({ path, ...sound }) => ({ ...sound, icon: await iconFor(path) }))),
      'mixer.set': ({ pid, ...change }) => desk.setSound(pid, change),
      'media.get': () => desk.nowPlaying(),
      'brightness.get': () => desk.brightness(),
      'brightness.set': ({ level }) => desk.setBrightness(level),
      'system.stats': () => sampler.read(),
      'system.processes': () => desk.processes(),
      'system.kill': ({ pid }) => {
        if (pid === process.pid) throw new Error('Lövye kendini kapatamaz.')
        process.kill(pid)
      },
      'system.power': ({ action }) => desk.power(action),
      'clipboard.read': () => clips.read(),
      'clipboard.write': ({ text }) => clips.write(text),
      'clipboard.history': () => clips.history(),
      'clipboard.paste': async ({ text }) => {
        await clips.write(text)
        desk.input({ t: 'key', k: 'v', m: ['ctrl'] })
      },
      'signature.save': async ({ png, paste }) => {
        const file = await saveSignature(png, paste)
        if (paste) desk.input({ t: 'key', k: 'v', m: ['ctrl'] })
        return file
      },
      'screen.shot': ({ id }) => saveScreenshot(id, targetBounds(id, desk)),
      'terminal.shells': () => terminals.shells(),
      'terminal.list': () => terminals.list(),
      'terminal.open': ({ shell: id, cols, rows }) => terminals.open(id, cols, rows),
      'terminal.attach': ({ id, cols, rows }) => terminals.attach(id, cols, rows),
      'terminal.write': ({ id, data }) => terminals.write(id, data),
      'terminal.resize': ({ id, cols, rows }) => terminals.resize(id, cols, rows),
      'terminal.close': ({ id }) => terminals.close(id),
      'screen.list': (): DisplayInfo[] => {
        const primary = screen.getPrimaryDisplay().id
        return screen.getAllDisplays().map((d, i) => {
          const { width, height } = displayBounds(String(d.id))
          return { id: String(d.id), name: displayName(d, i), width, height, primary: d.id === primary }
        })
      },
    }
  }

  async run(op: string, args: unknown): Promise<unknown> {
    if (!Object.hasOwn(this.handlers, op)) throw new Error('Bilinmeyen komut.')
    const handler = this.handlers[op as HostOperation] as (args: unknown) => unknown
    return handler(args)
  }
}
