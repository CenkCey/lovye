import { fromBase64Url, generateKeyPair, keyPairFrom, toBase64Url, type IceServer, type KeyPair } from '@lovye/shared'

interface Shell {
  postMessage(message: unknown): Promise<unknown>
}

declare global {
  interface Window {
    lovyeAndroid?: { post(id: number, message: string): void }
    lovyeReply?(id: number, value: unknown, problem: string | null): void
    webkit?: { messageHandlers?: { lovye?: Shell } }
  }
}

export type Feel = 'tick' | 'press' | 'detent' | 'success' | 'warning'

export interface Computer {
  key: string
  name: string
  hosts: string[]
  port: number
  ice: IceServer[]
}

function androidShell(bridge: NonNullable<Window['lovyeAndroid']>): Shell {
  const waiting = new Map<number, { resolve(value: unknown): void; reject(problem: Error): void }>()
  let last = 0
  window.lovyeReply = (id, value, problem) => {
    const call = waiting.get(id)
    waiting.delete(id)
    if (problem === null) call?.resolve(value)
    else call?.reject(new Error(problem))
  }
  return {
    postMessage: (message) =>
      new Promise((resolve, reject) => {
        waiting.set(++last, { resolve, reject })
        bridge.post(last, JSON.stringify(message))
      }),
  }
}

export const isAndroid = window.lovyeAndroid !== undefined
const shell = window.lovyeAndroid ? androidShell(window.lovyeAndroid) : window.webkit?.messageHandlers?.lovye
export const isNative = shell !== undefined

const ask = <T>(name: string, data: Record<string, unknown> = {}): Promise<T> => shell!.postMessage({ name, ...data }) as Promise<T>

export function reportProblems() {
  if (!shell) return
  window.addEventListener('error', (event) => void ask('log', { text: `${event.message} ${event.filename}:${event.lineno}` }))
  window.addEventListener('unhandledrejection', (event) => void ask('log', { text: String(event.reason) }))
}

export const waitingLink = (): Promise<string | null> => (shell ? ask<string | null>('link') : Promise.resolve(null))

export function feel(kind: Feel) {
  if (shell) void ask('feel', { kind })
  else if (kind !== 'tick') navigator.vibrate?.(8)
}

const read = async (key: string): Promise<string | null> => (shell ? ask<string | null>('read', { key }) : localStorage.getItem(key))

async function write(key: string, value: string | null): Promise<void> {
  if (shell) await ask('write', { key, value })
  else if (value === null) localStorage.removeItem(key)
  else localStorage.setItem(key, value)
}

export async function loadIdentity(): Promise<KeyPair> {
  const saved = await read('identity')
  if (saved) return keyPairFrom(fromBase64Url(saved))
  const fresh = generateKeyPair()
  await write('identity', toBase64Url(fresh.secret))
  return fresh
}

export async function loadComputers(): Promise<Computer[]> {
  const saved = await read('computers')
  return saved ? (JSON.parse(saved) as Computer[]) : []
}

export async function saveComputer(computer: Computer): Promise<void> {
  const others = (await loadComputers()).filter((c) => c.key !== computer.key)
  await write('computers', JSON.stringify([computer, ...others]))
}

export async function forgetComputer(key: string): Promise<Computer[]> {
  const rest = (await loadComputers()).filter((c) => c.key !== key)
  await write('computers', rest.length ? JSON.stringify(rest) : null)
  return rest
}

export const loadDesign = () => read('design')
export const saveDesign = (value: string) => write('design', value)
export const loadLock = async () => (await read('lock')) === 'on'
export const saveLock = (on: boolean) => write('lock', on ? 'on' : null)
export const unlock = (): Promise<boolean> => (shell ? ask<boolean>('unlock') : Promise.resolve(true))
export const deviceName = (): Promise<string> => (shell ? ask<string>('device') : Promise.resolve('Tarayıcı'))
export const scanCode = (): Promise<string | null> => (shell ? ask<string | null>('scan') : Promise.resolve(window.prompt('Eşleme bağlantısını yapıştır')))

export async function readClipboard(): Promise<string> {
  return shell ? ask<string>('clipboard.read') : navigator.clipboard.readText()
}

export async function writeClipboard(text: string): Promise<void> {
  if (shell) await ask('clipboard.write', { text })
  else await navigator.clipboard.writeText(text)
}

export interface Saver {
  add(chunk: ArrayBuffer): Promise<void>
  done(): Promise<void>
  cancel(): Promise<void>
}

function base64(chunk: ArrayBuffer): string {
  const bytes = new Uint8Array(chunk)
  let raw = ''
  for (let i = 0; i < bytes.length; i += 8192) raw += String.fromCharCode(...bytes.subarray(i, i + 8192))
  return btoa(raw)
}

export async function saveFile(name: string): Promise<Saver> {
  if (shell) {
    const id = await ask<string>('file.begin', { file: name })
    return {
      add: async (chunk) => void (await ask('file.add', { id, data: base64(chunk) })),
      done: async () => void (await ask('file.share', { id })),
      cancel: async () => void (await ask('file.cancel', { id })),
    }
  }
  const parts: ArrayBuffer[] = []
  return {
    add: async (chunk) => void parts.push(chunk),
    done: async () => {
      const link = document.createElement('a')
      link.href = URL.createObjectURL(new Blob(parts))
      link.download = name
      link.click()
      setTimeout(() => URL.revokeObjectURL(link.href), 10_000)
    },
    cancel: async () => void (parts.length = 0),
  }
}
