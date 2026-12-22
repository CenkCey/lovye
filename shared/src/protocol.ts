import { sha256 } from '@noble/hashes/sha2.js'
import type { Design } from './design.ts'
import { fromBase64Url, text, toBase64Url, utf8 } from './bytes.ts'

export const DEFAULT_PORT = 47800
export const SIGNAL_PATH = '/signal'
export const PROLOGUE = utf8('lovye/1')
export const REPLY_ID_BYTES = 16

export const BROKERS = [
  'wss://broker.emqx.io:8084/mqtt',
  'wss://broker.hivemq.com:8884/mqtt',
  'wss://test.mosquitto.org:8081/mqtt',
]

export const STUN_SERVERS = ['stun:stun.cloudflare.com:3478', 'stun:stun.l.google.com:19302']

export interface IceServer {
  urls: string
  username?: string
  credential?: string
}

export interface PairTicket {
  key: string
  token: string
  name: string
  hosts: string[]
  port: number
}

export interface Offer {
  sid: string
  sdp: string
  device: string
  pair?: string
}

export type Answer =
  | { ok: true; sdp: string; name: string; hosts: string[]; port: number; ice: IceServer[] }
  | { ok: false; reason: 'unpaired' | 'expired' | 'busy' | 'offline' }

export const inboxTopic = (hostKey: string) => `lovye/1/${toBase64Url(sha256(fromBase64Url(hostKey)).slice(0, 16))}`
export const replyTopic = (id: string) => `lovye/1/r/${id}`

export function encodeTicket(ticket: PairTicket): string {
  const compact = [ticket.key, ticket.token, ticket.name, ticket.hosts, ticket.port]
  return `lovye://pair/${toBase64Url(utf8(JSON.stringify(compact)))}`
}

export function decodeTicket(link: string): PairTicket | null {
  const match = /^lovye:\/\/pair\/([\w-]+)$/.exec(link.trim())
  if (!match) return null
  try {
    const [key, token, name, hosts, port] = JSON.parse(text(fromBase64Url(match[1]!)))
    const valid =
      typeof key === 'string' &&
      fromBase64Url(key).length === 32 &&
      typeof token === 'string' &&
      typeof name === 'string' &&
      Array.isArray(hosts) &&
      hosts.every((h) => typeof h === 'string') &&
      Number.isInteger(port)
    return valid ? { key, token, name, hosts, port } : null
  } catch {
    return null
  }
}

export type Modifier = 'ctrl' | 'alt' | 'shift' | 'win'

export type Input =
  | { t: 'button'; b: 0 | 1 | 2; down: boolean }
  | { t: 'wheel'; x: number; y: number }
  | { t: 'key'; k: string; m?: Modifier[] }
  | { t: 'hold'; k: string; down: boolean }
  | { t: 'text'; s: string; back?: number }

export const POINTER_MOVE = 0
export const POINTER_PLACE = 1

export interface WindowInfo {
  id: string
  title: string
  app: string
  icon: string
  active: boolean
  minimized: boolean
}

export interface AppInfo {
  id: string
  name: string
}

export interface FileEntry {
  name: string
  path: string
  dir: boolean
  size: number
  modified: number
}

export interface FileListing {
  path: string
  parent: string | null
  entries: FileEntry[]
}

export interface Volume {
  level: number
  muted: boolean
  exact: boolean
}

export const METRICS = ['cpu', 'gpu', 'memory', 'down', 'up'] as const
export type Metric = (typeof METRICS)[number]
export const HISTORY_LENGTH = 60

export interface SystemStats {
  cpu: number
  memory: number
  memoryUsed: number
  memoryTotal: number
  disk: number
  diskFree: number
  battery: number | null
  charging: boolean
  uptime: number
  gpu: number | null
  down: number
  up: number
  history: Record<Metric, number[]>
}

export interface ProcessInfo {
  pid: number
  name: string
  cpu: number
  memory: number
}

export interface TerminalInfo {
  id: string
  title: string
}

export interface DisplayInfo {
  id: string
  name: string
  width: number
  height: number
  primary: boolean
}

export type PowerAction = 'lock' | 'display' | 'sleep' | 'signout' | 'restart' | 'shutdown'

export interface MixerEntry {
  pid: number
  name: string
  icon: string
  level: number
  muted: boolean
}

export interface NowPlaying {
  playing: boolean
  title: string
  artist: string
  cover: string
}

export interface Clip {
  id: string
  text: string
}

export type ReadyResponse = 'None' | 'Accepted' | 'Declined'

export interface League {
  phase: string
  check: { id: string; secondsLeft: number; response: ReadyResponse } | null
}

export interface Operations {
  'windows.list': [void, WindowInfo[]]
  'windows.act': [{ id: string; action: 'focus' | 'minimize' | 'maximize' | 'close' }, void]
  'apps.list': [void, AppInfo[]]
  'apps.launch': [{ id: string }, void]
  'apps.icon': [{ id: string }, string]
  'design.get': [void, Design]
  'design.set': [{ design: Design }, void]
  'key.open': [{ kind: 'folder' | 'url' | 'command'; ref: string }, void]
  'league.get': [void, League | null]
  'league.answer': [{ id: string; accept: boolean }, void]
  'files.list': [{ path: string }, FileListing]
  'files.open': [{ path: string }, void]
  'files.trash': [{ path: string }, void]
  'files.folder': [{ path: string; name: string }, void]
  'volume.get': [void, Volume]
  'volume.set': [{ level?: number; muted?: boolean }, Volume]
  'mixer.list': [void, MixerEntry[]]
  'mixer.set': [{ pid: number; level?: number; muted?: boolean }, void]
  'media.get': [void, NowPlaying | null]
  'brightness.get': [void, number | null]
  'brightness.set': [{ level: number }, void]
  'system.stats': [void, SystemStats]
  'system.processes': [void, ProcessInfo[]]
  'system.kill': [{ pid: number }, void]
  'system.power': [{ action: PowerAction }, void]
  'clipboard.read': [void, string]
  'clipboard.write': [{ text: string }, void]
  'clipboard.history': [void, Clip[]]
  'clipboard.paste': [{ text: string }, void]
  'signature.save': [{ png: string; paste: boolean }, string]
  'terminal.shells': [void, TerminalInfo[]]
  'terminal.list': [void, TerminalInfo[]]
  'terminal.open': [{ shell: string; cols: number; rows: number }, TerminalInfo]
  'terminal.attach': [{ id: string; cols: number; rows: number }, string]
  'terminal.write': [{ id: string; data: string }, void]
  'terminal.resize': [{ id: string; cols: number; rows: number }, void]
  'terminal.close': [{ id: string }, void]
  'screen.list': [void, DisplayInfo[]]
  'screen.start': [{ id: string; sharp: boolean }, void]
  'screen.stop': [void, void]
  'screen.shot': [{ id: string }, string]
}

export type Operation = keyof Operations
export type Args<K extends Operation> = Operations[K][0]
export type Result<K extends Operation> = Operations[K][1]

export type ToHost = Input | { t: 'call'; id: number; op: Operation; a?: unknown } | { t: 'ping'; at: number } | { t: 'visible'; on: boolean }

export type ToDevice =
  | { t: 'done'; id: number; r?: unknown }
  | { t: 'fail'; id: number; e: string }
  | { t: 'pong'; at: number }
  | { t: 'output'; id: string; data: string }
  | { t: 'exit'; id: string }
  | HostEvent

export type HostEvent = { t: 'league'; league: League | null } | { t: 'design'; design: Design }

export type FileLabel = { op: 'get'; path: string } | { op: 'put'; dir: string; name: string; size: number }
export type FileNote = { size: number; name: string } | { done: true } | { error: string }

export const FILE_CHUNK = 64 * 1024
