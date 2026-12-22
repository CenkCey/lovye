import { spawn } from 'node:child_process'
import { stat } from 'node:fs/promises'
import { homedir } from 'node:os'
import { shell } from 'electron'
import { DEFAULT_DESIGN, checkDesign, webAddress, type Design } from '@lovye/shared'
import type { Store } from './store.ts'

export class DesignStore {
  private store: Store
  private onChange: (design: Design) => void

  constructor(store: Store, onChange: (design: Design) => void) {
    this.store = store
    this.onChange = onChange
  }

  get(): Design {
    return this.store.design ?? DEFAULT_DESIGN
  }

  set(value: unknown) {
    const design = checkDesign(value)
    this.store.update({ design })
    this.onChange(design)
  }
}

export async function openTile(kind: 'folder' | 'url' | 'command', ref: string): Promise<void> {
  if (kind === 'url') {
    const address = webAddress(ref)
    if (!address) throw new Error('Bu bağlantı açılamıyor.')
    return shell.openExternal(address)
  }
  if (kind === 'folder') {
    if (!(await stat(ref).catch(() => null))) throw new Error('Bu konum artık yok.')
    const problem = await shell.openPath(ref)
    if (problem) throw new Error(problem)
    return
  }
  const child = spawn(ref, { shell: true, windowsHide: true, detached: true, stdio: 'ignore', cwd: homedir() })
  child.on('error', () => undefined)
  child.unref()
}
