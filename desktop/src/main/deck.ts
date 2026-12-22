import { spawn } from 'node:child_process'
import { stat } from 'node:fs/promises'
import { homedir } from 'node:os'
import { shell } from 'electron'
import type { Deck } from '@lovye/shared'
import { DEFAULT_DECK, checkDeck, webAddress } from './deck-rules.ts'
import type { Store } from './store.ts'

export class DeckStore {
  private store: Store
  private onChange: (deck: Deck) => void

  constructor(store: Store, onChange: (deck: Deck) => void) {
    this.store = store
    this.onChange = onChange
  }

  get(): Deck {
    return this.store.deck ?? DEFAULT_DECK
  }

  set(value: unknown) {
    const deck = checkDeck(value)
    this.store.update({ deck })
    this.onChange(deck)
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
