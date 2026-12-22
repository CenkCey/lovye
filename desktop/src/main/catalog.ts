import { execFile } from 'node:child_process'
import { readdir } from 'node:fs/promises'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { app, shell } from 'electron'
import type { AppInfo } from '@lovye/shared'

const run = promisify(execFile)
const FRESH_FOR = 5 * 60_000
const LIST_COMMAND =
  '[Console]::OutputEncoding=[Text.Encoding]::UTF8; Get-StartApps | Select-Object Name,AppID | ConvertTo-Json -Compress'

let cached: AppInfo[] = []
let cachedAt = 0

async function shortcuts(folder: string): Promise<AppInfo[]> {
  const items = await readdir(folder, { withFileTypes: true, recursive: true }).catch(() => [])
  return items
    .filter((item) => item.isFile() && item.name.toLowerCase().endsWith('.lnk'))
    .map((item) => ({ id: `lnk:${join(item.parentPath, item.name)}`, name: item.name.slice(0, -4) }))
}

async function startMenu(): Promise<AppInfo[]> {
  const options = { windowsHide: true, timeout: 20_000, maxBuffer: 4 * 1024 * 1024 }
  const { stdout } = await run('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', LIST_COMMAND], options)
  const items = [JSON.parse(stdout)].flat() as { Name: string; AppID: string }[]
  return items.filter((i) => i.Name && i.AppID).map((i) => ({ id: `app:${i.AppID}`, name: i.Name }))
}

async function load(): Promise<AppInfo[]> {
  if (process.platform !== 'win32') return ['Fotoğraflar', 'Müzik', 'Not Defteri', 'Sunum', 'Tablo', 'Takvim'].map((name) => ({ id: `app:${name}`, name }))
  try {
    return await startMenu()
  } catch {
    const roots = [process.env.ProgramData, app.getPath('appData')].filter((r) => r !== undefined)
    return (await Promise.all(roots.map((r) => shortcuts(join(r, 'Microsoft', 'Windows', 'Start Menu', 'Programs'))))).flat()
  }
}

export async function listApps(): Promise<AppInfo[]> {
  if (Date.now() - cachedAt > FRESH_FOR || cached.length === 0) {
    const unique = new Map((await load()).map((item) => [item.id, item]))
    cached = [...unique.values()].sort((a, b) => a.name.localeCompare(b.name, 'tr'))
    cachedAt = Date.now()
  }
  return cached
}

export async function launchApp(id: string): Promise<void> {
  const known = (await listApps()).find((item) => item.id === id)
  if (!known) throw new Error('Uygulama bulunamadı.')
  if (process.platform !== 'win32') return
  if (id.startsWith('lnk:')) {
    const problem = await shell.openPath(id.slice(4))
    if (problem) throw new Error(problem)
    return
  }
  await run('explorer.exe', [`shell:AppsFolder\\${id.slice(4)}`]).catch(() => undefined)
}
