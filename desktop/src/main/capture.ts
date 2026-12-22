import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { ClipboardItem, app, clipboard, desktopCapturer, nativeImage } from 'electron'
import type { Rect } from './desk.ts'

const MAX_SIGNATURE = 2 * 1024 * 1024

function stamp(): string {
  const now = new Date()
  const local = new Date(now.getTime() - now.getTimezoneOffset() * 60_000)
  return local.toISOString().slice(0, 23).replace('T', ' ').replaceAll(':', '.')
}

async function save(folder: string, name: string, data: Buffer): Promise<string> {
  const dir = join(app.getPath('pictures'), 'Lövye', folder)
  await mkdir(dir, { recursive: true })
  const file = join(dir, `${name} ${stamp()}.png`)
  await writeFile(file, data, { flag: 'wx' })
  return file
}

export async function saveScreenshot(id: string, { width, height }: Rect): Promise<string> {
  const isWindow = id.startsWith('window:')
  const sources = await desktopCapturer.getSources({ types: [isWindow ? 'window' : 'screen'], thumbnailSize: { width, height } })
  const source = sources.find((s) => (isWindow ? s.id.startsWith(`${id}:`) : s.display_id === id)) ?? (isWindow ? undefined : sources[0])
  if (!source || source.thumbnail.isEmpty()) throw new Error('Ekran görüntüsü alınamadı.')
  return save('', 'Ekran görüntüsü', source.thumbnail.toPNG())
}

export async function saveSignature(png: string, copy: boolean): Promise<string> {
  const data = Buffer.from(png, 'base64')
  const image = nativeImage.createFromBuffer(data)
  if (data.length > MAX_SIGNATURE || image.isEmpty()) throw new Error('İmza okunamadı.')
  if (copy) await clipboard.write([new ClipboardItem({ 'image/png': new Blob([data], { type: 'image/png' }) })])
  return save('İmzalar', 'İmza', data)
}
