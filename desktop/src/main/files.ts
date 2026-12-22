import { existsSync } from 'node:fs'
import { mkdir, open, readdir, rename, stat, unlink, type FileHandle } from 'node:fs/promises'
import { homedir } from 'node:os'
import { basename, dirname, extname, join, parse, resolve } from 'node:path'
import { FILE_CHUNK, randomId, type FileEntry, type FileListing } from '@lovye/shared'

const HOME = ''
const COMPUTER = 'computer:'
const FORBIDDEN = /[<>:"/\\|?*\u0000-\u001f]/

function drives(): FileEntry[] {
  if (process.platform !== 'win32') return [{ name: '/', path: '/', dir: true, size: 0, modified: 0 }]
  return [...'ABCDEFGHIJKLMNOPQRSTUVWXYZ']
    .map((letter) => `${letter}:\\`)
    .filter((root) => existsSync(root))
    .map((root) => ({ name: root, path: root, dir: true, size: 0, modified: 0 }))
}

export async function listFiles(path: string): Promise<FileListing> {
  if (path === COMPUTER) return { path, parent: null, entries: drives() }
  const folder = path === HOME ? homedir() : resolve(path)
  const names = await readdir(folder, { withFileTypes: true })
  const visible = names.filter((n) => !n.name.startsWith('.') && !/^(ntuser|desktop\.ini$)/i.test(n.name)).slice(0, 2000)
  const entries = await Promise.all(
    visible.map(async (item): Promise<FileEntry | null> => {
      const full = join(folder, item.name)
      const info = await stat(full).catch(() => null)
      return info && { name: item.name, path: full, dir: info.isDirectory(), size: info.size, modified: info.mtimeMs }
    }),
  )
  const sorted = entries
    .filter((e) => e !== null)
    .sort((a, b) => Number(b.dir) - Number(a.dir) || a.name.localeCompare(b.name, 'tr', { numeric: true }))
  const isRoot = parse(folder).root === folder
  return { path: folder, parent: isRoot ? COMPUTER : dirname(folder), entries: sorted }
}

export function safeName(name: string): string {
  const clean = name.trim().replace(/[. ]+$/, '')
  if (!clean || FORBIDDEN.test(clean)) throw new Error('Bu ad kullanılamıyor.')
  return clean
}

export async function makeFolder(path: string, name: string): Promise<void> {
  await mkdir(join(resolve(path), safeName(name)))
}

function freeName(dir: string, name: string): string {
  const { name: stem, ext } = { name: basename(name, extname(name)), ext: extname(name) }
  let candidate = join(dir, name)
  for (let i = 2; existsSync(candidate); i++) candidate = join(dir, `${stem} (${i})${ext}`)
  return candidate
}

interface Upload {
  handle: FileHandle
  temporary: string
  dir: string
  name: string
}

export class Transfers {
  private reads = new Map<string, FileHandle>()
  private writes = new Map<string, Upload>()

  async openRead(path: string): Promise<{ id: string; size: number; name: string }> {
    const handle = await open(resolve(path), 'r')
    const info = await handle.stat()
    if (!info.isFile()) {
      await handle.close()
      throw new Error('Yalnızca dosyalar indirilebilir.')
    }
    const id = randomId()
    this.reads.set(id, handle)
    return { id, size: info.size, name: basename(path) }
  }

  async read(id: string): Promise<Uint8Array> {
    const handle = this.reads.get(id)
    if (!handle) throw new Error('Aktarım kapandı.')
    const chunk = new Uint8Array(FILE_CHUNK)
    const { bytesRead } = await handle.read(chunk, 0, FILE_CHUNK, null)
    return chunk.slice(0, bytesRead)
  }

  async openWrite(dir: string, name: string): Promise<string> {
    const folder = resolve(dir)
    const clean = safeName(name)
    const id = randomId()
    const temporary = join(folder, `${clean}.${id}.aktariliyor`)
    this.writes.set(id, { handle: await open(temporary, 'wx'), temporary, dir: folder, name: clean })
    return id
  }

  async write(id: string, chunk: Uint8Array): Promise<void> {
    const upload = this.writes.get(id)
    if (!upload) throw new Error('Aktarım kapandı.')
    await upload.handle.writeFile(chunk)
  }

  async finish(id: string, complete: boolean): Promise<string | null> {
    const reader = this.reads.get(id)
    if (reader) {
      this.reads.delete(id)
      await reader.close()
      return null
    }
    const upload = this.writes.get(id)
    if (!upload) return null
    this.writes.delete(id)
    await upload.handle.close()
    if (!complete) {
      await unlink(upload.temporary)
      return null
    }
    const target = freeName(upload.dir, upload.name)
    await rename(upload.temporary, target)
    return target
  }
}
