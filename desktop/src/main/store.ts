import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { hostname } from 'node:os'
import { dirname, join } from 'node:path'
import { app, safeStorage } from 'electron'
import { DEFAULT_PORT, fromBase64Url, generateKeyPair, keyPairFrom, toBase64Url, type Design, type IceServer, type KeyPair } from '@lovye/shared'

export interface Device {
  key: string
  name: string
  added: number
  seen: number
}

interface Saved {
  secret: string
  protected: boolean
  name: string
  port: number
  internet: boolean
  turn: IceServer | null
  devices: Device[]
  design?: Design
  telegram?: { token: string; protected: boolean; chat: number | null }
}

export class Store {
  private file = join(app.getPath('userData'), 'lovye.json')
  private data: Saved
  readonly keys: KeyPair

  constructor() {
    this.data = this.read() ?? this.create()
    this.keys = keyPairFrom(this.reveal())
  }

  get name() {
    return this.data.name
  }
  get port() {
    return this.data.port
  }
  get internet() {
    return this.data.internet
  }
  get turn() {
    return this.data.turn
  }
  get devices(): readonly Device[] {
    return this.data.devices
  }
  get design() {
    return this.data.design
  }
  get telegram(): { token: string; chat: number | null } | null {
    const saved = this.data.telegram
    if (!saved) return null
    return { token: saved.protected ? safeStorage.decryptString(Buffer.from(saved.token, 'base64')) : saved.token, chat: saved.chat }
  }
  set telegram(value: { token: string; chat: number | null } | null) {
    if (!value) delete this.data.telegram
    else {
      const canProtect = safeStorage.isEncryptionAvailable()
      const token = canProtect ? safeStorage.encryptString(value.token).toString('base64') : value.token
      this.data.telegram = { token, protected: canProtect, chat: value.chat }
    }
    this.write()
  }
  get publicKey() {
    return toBase64Url(this.keys.public)
  }

  update(change: Partial<Pick<Saved, 'internet' | 'turn' | 'devices' | 'design'>>) {
    Object.assign(this.data, change)
    this.write()
  }

  private read(): Saved | null {
    let raw: string
    try {
      raw = readFileSync(this.file, 'utf8')
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null
      throw error
    }
    return JSON.parse(raw) as Saved
  }

  private create(): Saved {
    const secret = toBase64Url(generateKeyPair().secret)
    const canProtect = safeStorage.isEncryptionAvailable()
    const saved: Saved = {
      secret: canProtect ? safeStorage.encryptString(secret).toString('base64') : secret,
      protected: canProtect,
      name: hostname().replace(/\.local$/i, ''),
      port: DEFAULT_PORT,
      internet: true,
      turn: null,
      devices: [],
    }
    this.data = saved
    this.write()
    return saved
  }

  private reveal(): Uint8Array {
    const { secret, protected: isProtected } = this.data
    return fromBase64Url(isProtected ? safeStorage.decryptString(Buffer.from(secret, 'base64')) : secret)
  }

  private write() {
    mkdirSync(dirname(this.file), { recursive: true })
    const next = `${this.file}.next`
    writeFileSync(next, JSON.stringify(this.data, null, 2), { mode: 0o600 })
    renameSync(next, this.file)
  }
}
