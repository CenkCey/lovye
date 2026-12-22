import { spawn } from 'node:child_process'
import { cpus } from 'node:os'
import { basename } from 'node:path'
import { nativeImage } from 'electron'
import koffi from 'koffi'
import type { Input, NowPlaying, PowerAction, ProcessInfo, Volume } from '@lovye/shared'
import type { Desk, RawWindow, Rect, Sound } from './desk.ts'
import { Helper } from './helper.ts'
import { INPUT_SIZE, inputPackets, movePacket, placePacket } from './input-packet.ts'

const user32 = koffi.load('user32.dll')
const kernel32 = koffi.load('kernel32.dll')
const dwmapi = koffi.load('dwmapi.dll')
const powrprof = koffi.load('powrprof.dll')
const ole32 = koffi.load('ole32.dll')
const shell32 = koffi.load('shell32.dll')
const gdi32 = koffi.load('gdi32.dll')
const dxva2 = koffi.load('dxva2.dll')
const iphlpapi = koffi.load('iphlpapi.dll')
const pdh = koffi.load('pdh.dll')

koffi.proto('bool __stdcall EnumProc(intptr_t hwnd, intptr_t param)')
koffi.proto('bool __stdcall MonitorProc(intptr_t monitor, intptr_t dc, void *rect, intptr_t param)')
koffi.struct('SIZE', { width: 'int32_t', height: 'int32_t' })

const SendInput = user32.func('uint32_t __stdcall SendInput(uint32_t count, void *inputs, int size)')
const MapVirtualKeyW = user32.func('uint32_t __stdcall MapVirtualKeyW(uint32_t code, uint32_t type)')
const GetSystemMetrics = user32.func('int __stdcall GetSystemMetrics(int index)')
const EnumWindows = user32.func('bool __stdcall EnumWindows(EnumProc *callback, intptr_t param)')
const IsWindowVisible = user32.func('bool __stdcall IsWindowVisible(intptr_t hwnd)')
const IsIconic = user32.func('bool __stdcall IsIconic(intptr_t hwnd)')
const IsZoomed = user32.func('bool __stdcall IsZoomed(intptr_t hwnd)')
const GetWindowTextW = user32.func('int __stdcall GetWindowTextW(intptr_t hwnd, void *text, int size)')
const GetWindowLongW = user32.func('int32_t __stdcall GetWindowLongW(intptr_t hwnd, int index)')
const GetWindow = user32.func('intptr_t __stdcall GetWindow(intptr_t hwnd, uint32_t command)')
const GetForegroundWindow = user32.func('intptr_t __stdcall GetForegroundWindow()')
const SetForegroundWindow = user32.func('bool __stdcall SetForegroundWindow(intptr_t hwnd)')
const ShowWindow = user32.func('bool __stdcall ShowWindow(intptr_t hwnd, int command)')
const PostMessageW = user32.func('bool __stdcall PostMessageW(intptr_t hwnd, uint32_t message, uintptr_t w, intptr_t l)')
const GetWindowThreadProcessId = user32.func('uint32_t __stdcall GetWindowThreadProcessId(intptr_t hwnd, void *pid)')
const LockWorkStation = user32.func('bool __stdcall LockWorkStation()')
const DwmGetWindowAttribute = dwmapi.func('int32_t __stdcall DwmGetWindowAttribute(intptr_t hwnd, uint32_t attribute, void *value, uint32_t size)')
const OpenProcess = kernel32.func('intptr_t __stdcall OpenProcess(uint32_t access, bool inherit, uint32_t pid)')
const CloseHandle = kernel32.func('bool __stdcall CloseHandle(intptr_t handle)')
const QueryFullProcessImageNameW = kernel32.func('bool __stdcall QueryFullProcessImageNameW(intptr_t process, uint32_t flags, void *name, void *size)')
const CreateToolhelp32Snapshot = kernel32.func('intptr_t __stdcall CreateToolhelp32Snapshot(uint32_t flags, uint32_t pid)')
const Process32FirstW = kernel32.func('bool __stdcall Process32FirstW(intptr_t snapshot, void *entry)')
const Process32NextW = kernel32.func('bool __stdcall Process32NextW(intptr_t snapshot, void *entry)')
const GetProcessTimes = kernel32.func('bool __stdcall GetProcessTimes(intptr_t process, void *created, void *exited, void *kernel, void *user)')
const K32GetProcessMemoryInfo = kernel32.func('bool __stdcall K32GetProcessMemoryInfo(intptr_t process, void *counters, uint32_t size)')
const CopyMemory = kernel32.func('void __stdcall RtlMoveMemory(void *target, void *source, size_t size)')
const GetSystemPowerStatus = kernel32.func('bool __stdcall GetSystemPowerStatus(void *status)')
const SetSuspendState = powrprof.func('bool __stdcall SetSuspendState(bool hibernate, bool force, bool disableWake)')
const CoCreateInstance = ole32.func('int32_t __stdcall CoCreateInstance(void *clsid, void *outer, uint32_t context, void *iid, _Out_ void **object)')

const EnumDisplayMonitors = user32.func('bool __stdcall EnumDisplayMonitors(intptr_t dc, void *clip, MonitorProc *callback, intptr_t param)')
const GetDC = user32.func('intptr_t __stdcall GetDC(intptr_t hwnd)')
const ReleaseDC = user32.func('int __stdcall ReleaseDC(intptr_t hwnd, intptr_t dc)')
const GetObjectW = gdi32.func('int __stdcall GetObjectW(intptr_t object, int size, void *out)')
const GetDIBits = gdi32.func('int __stdcall GetDIBits(intptr_t dc, intptr_t bitmap, uint32_t start, uint32_t lines, void *bits, void *info, uint32_t usage)')
const DeleteObject = gdi32.func('bool __stdcall DeleteObject(intptr_t object)')
const SHCreateItemFromParsingName = shell32.func('int32_t __stdcall SHCreateItemFromParsingName(str16 path, void *context, void *iid, _Out_ void **item)')
const CountMonitors = dxva2.func('bool __stdcall GetNumberOfPhysicalMonitorsFromHMONITOR(intptr_t monitor, void *count)')
const PhysicalMonitors = dxva2.func('bool __stdcall GetPhysicalMonitorsFromHMONITOR(intptr_t monitor, uint32_t count, void *monitors)')
const GetMonitorBrightness = dxva2.func('bool __stdcall GetMonitorBrightness(intptr_t monitor, void *minimum, void *current, void *maximum)')
const SetMonitorBrightness = dxva2.func('bool __stdcall SetMonitorBrightness(intptr_t monitor, uint32_t level)')
const DestroyPhysicalMonitor = dxva2.func('bool __stdcall DestroyPhysicalMonitor(intptr_t monitor)')

const GetIfTable2 = iphlpapi.func('uint32_t __stdcall GetIfTable2(_Out_ void **table)')
const FreeMibTable = iphlpapi.func('void __stdcall FreeMibTable(void *table)')
const PdhOpenQueryW = pdh.func('uint32_t __stdcall PdhOpenQueryW(void *source, uintptr_t user, _Out_ intptr_t *query)')
const PdhAddEnglishCounterW = pdh.func('uint32_t __stdcall PdhAddEnglishCounterW(intptr_t query, str16 path, uintptr_t user, _Out_ intptr_t *counter)')
const PdhCollectQueryData = pdh.func('uint32_t __stdcall PdhCollectQueryData(intptr_t query)')
const PdhGetFormattedCounterArrayW = pdh.func('uint32_t __stdcall PdhGetFormattedCounterArrayW(intptr_t counter, uint32_t format, void *size, void *count, void *items)')

const INTERFACE = { size: 1352, flags: 1152, status: 1156, received: 1208, sent: 1280, first: 8 }
const PDH_DOUBLE = 0x200
const PDH_ITEM = 24
const GRAPHICS_COUNTER = String.raw`\GPU Engine(*engtype_3D)\Utilization Percentage`
const RegisterClipboardFormatW = user32.func('uint32_t __stdcall RegisterClipboardFormatW(str16 name)')
const IsClipboardFormatAvailable = user32.func('bool __stdcall IsClipboardFormatAvailable(uint32_t format)')

const PRIVATE_FORMATS = ['ExcludeClipboardContentFromMonitorProcessing', 'Clipboard Viewer Ignore'].map((name): number => RegisterClipboardFormatW(name))
const PHYSICAL_MONITOR_SIZE = 264
const ICON_SIZE = 96
const QUERY_LIMITED = 0x1000
const PROCESS_ENTRY_SIZE = 568
const MEMORY_COUNTERS_SIZE = 72

const wide = (buffer: Buffer, length: number) => buffer.toString('utf16le', 0, length * 2)
const scan = (key: number): number => MapVirtualKeyW(key, 0)

function send(packets: Buffer[]) {
  if (packets.length) SendInput(packets.length, Buffer.concat(packets), INPUT_SIZE)
}

function guid(value: string): Buffer {
  const hex = value.replaceAll('-', '')
  const raw = Buffer.from(hex, 'hex')
  raw.subarray(0, 4).reverse()
  raw.subarray(4, 6).reverse()
  raw.subarray(6, 8).reverse()
  return raw
}

function entryName(entry: Buffer): string {
  const raw = entry.toString('utf16le', 44, 564)
  return raw.slice(0, raw.indexOf('\0')).replace(/\.exe$/i, '')
}

function processPath(pid: number): string {
  const handle = OpenProcess(QUERY_LIMITED, false, pid)
  if (!handle) return ''
  const name = Buffer.alloc(2048)
  const size = Buffer.alloc(4)
  size.writeUInt32LE(1024)
  const ok = QueryFullProcessImageNameW(handle, 0, name, size)
  CloseHandle(handle)
  return ok ? wide(name, size.readUInt32LE()) : ''
}

const Release = koffi.proto('uint32_t __stdcall Release(void *self)')
const GetDefaultAudioEndpoint = koffi.proto('int32_t __stdcall GetDefaultAudioEndpoint(void *self, int flow, int role, _Out_ void **device)')
const Activate = koffi.proto('int32_t __stdcall Activate(void *self, void *iid, uint32_t context, void *params, _Out_ void **object)')
const SetLevel = koffi.proto('int32_t __stdcall SetLevel(void *self, float level, void *context)')
const GetLevel = koffi.proto('int32_t __stdcall GetLevel(void *self, _Out_ float *level)')
const SetMute = koffi.proto('int32_t __stdcall SetMute(void *self, int32_t muted, void *context)')
const GetMute = koffi.proto('int32_t __stdcall GetMute(void *self, _Out_ int32_t *muted)')

const ENUMERATOR_CLASS = guid('BCDE0395-E52F-467C-8E3D-C4579291692E')
const ENUMERATOR = guid('A95664D2-9614-4F35-A746-DE8DB63617E6')
const ENDPOINT_VOLUME = guid('5CDF2C82-841E-4546-9722-0CF74078229A')

function method(object: unknown, index: number): unknown {
  const table = koffi.decode(object, 'void *')
  return koffi.decode(table, index * 8, 'void *')
}

const GetInteger = koffi.proto('int32_t __stdcall GetInteger(void *self, _Out_ int32_t *value)')
const GetObjectOf = koffi.proto('int32_t __stdcall GetObjectOf(void *self, _Out_ void **object)')
const GetSession = koffi.proto('int32_t __stdcall GetSession(void *self, int32_t index, _Out_ void **session)')
const QueryInterface = koffi.proto('int32_t __stdcall QueryInterface(void *self, void *iid, _Out_ void **object)')
const GetImage = koffi.proto('int32_t __stdcall GetImage(void *self, SIZE size, int32_t flags, _Out_ intptr_t *bitmap)')

const SESSION_MANAGER = guid('77AA99A0-1BD6-484F-8BC7-2C654C9A9B6F')
const SESSION_CONTROL = guid('BFB7FF88-7239-4FC9-8FA2-07C950BE9C6D')
const SIMPLE_VOLUME = guid('87CE5498-68D6-44E5-9215-6DA47EF883D8')
const IMAGE_FACTORY = guid('BCC18B79-BA16-442F-80C4-8A59C30C463B')

type Own = (status: number, out: unknown[]) => unknown

function withObjects<T>(use: (own: Own) => T): T | null {
  const owned: unknown[] = []
  try {
    return use((status, out) => {
      if (status < 0 || !out[0]) throw new Error('COM call failed')
      owned.push(out[0])
      return out[0]
    })
  } catch {
    return null
  } finally {
    for (const object of owned.reverse()) koffi.call(method(object, 2), Release, object)
  }
}

function speakerInterface(own: Own, iid: Buffer): unknown {
  const a: unknown[] = [null]
  const enumerator = own(CoCreateInstance(ENUMERATOR_CLASS, null, 23, ENUMERATOR, a), a)
  const b: unknown[] = [null]
  const device = own(koffi.call(method(enumerator, 4), GetDefaultAudioEndpoint, enumerator, 0, 1, b), b)
  const c: unknown[] = [null]
  return own(koffi.call(method(device, 3), Activate, device, iid, 23, null, c), c)
}

const withSpeaker = <T>(use: (speaker: unknown) => T): T | null => withObjects((own) => use(speakerInterface(own, ENDPOINT_VOLUME)))

function eachSession(use: (pid: number, volume: unknown) => void) {
  withObjects((own) => {
    const manager = speakerInterface(own, SESSION_MANAGER)
    const a: unknown[] = [null]
    const list = own(koffi.call(method(manager, 5), GetObjectOf, manager, a), a)
    const count = [0]
    koffi.call(method(list, 3), GetInteger, list, count)
    for (let i = 0; i < count[0]!; i++) {
      withObjects((take) => {
        const b: unknown[] = [null]
        const session = take(koffi.call(method(list, 4), GetSession, list, i, b), b)
        const c: unknown[] = [null]
        const control = take(koffi.call(method(session, 0), QueryInterface, session, SESSION_CONTROL, c), c)
        const pid = [0]
        const state = [0]
        koffi.call(method(control, 14), GetInteger, control, pid)
        koffi.call(method(control, 3), GetInteger, control, state)
        if (!pid[0] || state[0] === 2) return
        const d: unknown[] = [null]
        use(pid[0], take(koffi.call(method(session, 0), QueryInterface, session, SIMPLE_VOLUME, d), d))
      })
    }
  })
}

function bitmapToDataUrl(bitmap: number): string {
  const description = Buffer.alloc(32)
  GetObjectW(bitmap, 32, description)
  const width = description.readInt32LE(4)
  const height = Math.abs(description.readInt32LE(8))
  const header = Buffer.alloc(44)
  header.writeUInt32LE(40, 0)
  header.writeInt32LE(width, 4)
  header.writeInt32LE(-height, 8)
  header.writeUInt16LE(1, 12)
  header.writeUInt16LE(32, 14)
  const bits = Buffer.alloc(width * height * 4)
  const dc = GetDC(0)
  const lines = GetDIBits(dc, bitmap, 0, height, bits, header, 0)
  ReleaseDC(0, dc)
  if (!lines) return ''
  const image = nativeImage.createFromBitmap(bits, { width, height })
  const visible = visibleArea(bits, width, height)
  return (visible ? image.crop(visible) : image).toDataURL()
}

function visibleArea(bits: Buffer, width: number, height: number): Rect | null {
  let [left, top, right, bottom] = [width, height, -1, -1]
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (bits[(y * width + x) * 4 + 3] === 0) continue
      left = Math.min(left, x)
      right = Math.max(right, x)
      top = Math.min(top, y)
      bottom = Math.max(bottom, y)
    }
  }
  return right < 0 ? null : { x: left, y: top, width: right - left + 1, height: bottom - top + 1 }
}

function eachMonitor(use: (handle: bigint, minimum: number, current: number, maximum: number) => void) {
  const monitors: number[] = []
  EnumDisplayMonitors(0, null, (monitor: number) => (monitors.push(monitor), true), 0)
  const count = Buffer.alloc(4)
  const levels = [0, 1, 2].map(() => Buffer.alloc(4))
  for (const monitor of monitors) {
    if (!CountMonitors(monitor, count)) continue
    const total = count.readUInt32LE()
    const list = Buffer.alloc(PHYSICAL_MONITOR_SIZE * total)
    if (!PhysicalMonitors(monitor, total, list)) continue
    for (let i = 0; i < total; i++) {
      const handle = list.readBigInt64LE(i * PHYSICAL_MONITOR_SIZE)
      if (GetMonitorBrightness(handle, ...levels)) use(handle, levels[0]!.readUInt32LE(), levels[1]!.readUInt32LE(), levels[2]!.readUInt32LE())
      DestroyPhysicalMonitor(handle)
    }
  }
}

export class WindowsDesk implements Desk {
  private heldKeys = new Set<string>()
  private heldButtons = new Set<0 | 1 | 2>()
  private lastTimes = new Map<number, number>()
  private lastSample = 0
  private helper = new Helper()
  private graphics?: { query: number; counter: number } | null

  input(message: Input) {
    if (message.t === 'hold') {
      if (message.down) this.heldKeys.add(message.k)
      else this.heldKeys.delete(message.k)
    }
    if (message.t === 'button') {
      if (message.down) this.heldButtons.add(message.b)
      else this.heldButtons.delete(message.b)
    }
    send(inputPackets(message, scan))
  }

  move(dx: number, dy: number) {
    send([movePacket(dx, dy)])
  }

  place(x: number, y: number, display: Rect) {
    const desktop = { x: GetSystemMetrics(76), y: GetSystemMetrics(77), width: GetSystemMetrics(78), height: GetSystemMetrics(79) }
    send([placePacket(x, y, display, desktop)])
  }

  release() {
    for (const b of [...this.heldButtons]) this.input({ t: 'button', b, down: false })
    for (const k of [...this.heldKeys]) this.input({ t: 'hold', k, down: false })
  }

  windows(): RawWindow[] {
    const found: RawWindow[] = []
    const active = String(GetForegroundWindow())
    const title = Buffer.alloc(1024)
    const word = Buffer.alloc(4)
    EnumWindows((hwnd: number) => {
      if (!IsWindowVisible(hwnd)) return true
      const style = GetWindowLongW(hwnd, -20)
      const isTool = (style & 0x80) !== 0
      const isApp = (style & 0x40000) !== 0
      if (isTool || (!isApp && Number(GetWindow(hwnd, 4)) !== 0)) return true
      word.writeUInt32LE(0)
      DwmGetWindowAttribute(hwnd, 14, word, 4)
      if (word.readUInt32LE() !== 0) return true
      const length = GetWindowTextW(hwnd, title, 512)
      if (length === 0) return true
      GetWindowThreadProcessId(hwnd, word)
      const pid = word.readUInt32LE()
      if (pid === process.pid) return true
      const id = String(hwnd)
      found.push({ id, title: wide(title, length), path: processPath(pid), active: id === active, minimized: IsIconic(hwnd) })
      return true
    }, 0)
    return found
  }

  act(id: string, action: 'focus' | 'minimize' | 'maximize' | 'close') {
    const hwnd = BigInt(id)
    if (action === 'close') PostMessageW(hwnd, 0x0010, 0, 0)
    else if (action === 'minimize') ShowWindow(hwnd, 6)
    else if (action === 'maximize') ShowWindow(hwnd, IsZoomed(hwnd) ? 9 : 3)
    if (action === 'focus' || action === 'maximize') {
      if (IsIconic(hwnd)) ShowWindow(hwnd, 9)
      send([Buffer.alloc(INPUT_SIZE)])
      SetForegroundWindow(hwnd)
    }
  }

  windowBounds(id: string): Rect | null {
    const rect = Buffer.alloc(16)
    if (DwmGetWindowAttribute(BigInt(id), 9, rect, 16) < 0) return null
    const [x, y, right, bottom] = [0, 4, 8, 12].map((at) => rect.readInt32LE(at)) as [number, number, number, number]
    return right > x && bottom > y ? { x, y, width: right - x, height: bottom - y } : null
  }

  async appIcon(id: string): Promise<string> {
    const path = id.startsWith('lnk:') ? id.slice(4) : `shell:AppsFolder\\${id.slice(4)}`
    const icon = withObjects((own) => {
      const a: unknown[] = [null]
      const factory = own(SHCreateItemFromParsingName(path, null, IMAGE_FACTORY, a), a)
      const bitmap = [0]
      if (koffi.call(method(factory, 3), GetImage, factory, { width: ICON_SIZE, height: ICON_SIZE }, 4, bitmap) < 0 || !bitmap[0]) return ''
      const url = bitmapToDataUrl(bitmap[0])
      DeleteObject(bitmap[0])
      return url
    })
    return icon ?? ''
  }

  sounds(): Sound[] {
    const found = new Map<number, Sound>()
    eachSession((pid, volume) => {
      const level = [0]
      const muted = [0]
      koffi.call(method(volume, 4), GetLevel, volume, level)
      koffi.call(method(volume, 6), GetMute, volume, muted)
      const path = processPath(pid)
      found.set(pid, { pid, path, name: basename(path).replace(/\.exe$/i, '') || String(pid), level: level[0]!, muted: muted[0] !== 0 })
    })
    return [...found.values()].sort((a, b) => a.name.localeCompare(b.name, 'tr') || a.pid - b.pid)
  }

  setSound(target: number, change: { level?: number; muted?: boolean }) {
    eachSession((pid, volume) => {
      if (pid !== target) return
      if (change.level !== undefined) koffi.call(method(volume, 3), SetLevel, volume, Math.min(1, Math.max(0, change.level)), null)
      if (change.muted !== undefined) koffi.call(method(volume, 5), SetMute, volume, change.muted ? 1 : 0, null)
    })
  }

  async brightness(): Promise<number | null> {
    const levels: number[] = []
    eachMonitor((_handle, minimum, current, maximum) => levels.push((current - minimum) / Math.max(1, maximum - minimum)))
    if (levels.length) return levels[0]!
    const panel = await this.helper.ask<number | null>('brightness')
    return panel === null ? null : panel / 100
  }

  async setBrightness(level: number): Promise<void> {
    const wanted = Math.min(1, Math.max(0, level))
    let changed = 0
    eachMonitor((handle, minimum, _current, maximum) => {
      if (SetMonitorBrightness(handle, Math.round(minimum + wanted * (maximum - minimum)))) changed++
    })
    if (changed === 0) await this.helper.ask(`brightness ${Math.round(wanted * 100)}`)
  }

  async nowPlaying(): Promise<NowPlaying | null> {
    const media = await this.helper.ask<NowPlaying | null>('media')
    if (!media?.cover || media.cover.startsWith('data:')) return media
    const image = nativeImage.createFromBuffer(Buffer.from(media.cover, 'base64'))
    return { ...media, cover: image.isEmpty() ? '' : image.resize({ width: 200 }).toDataURL() }
  }

  async leagueCommand(): Promise<string | null> {
    const names = this.processNames()
    return names.has('leagueclientux') ? this.helper.ask<string>('league') : null
  }

  isClipboardPrivate(): boolean {
    return PRIVATE_FORMATS.some((format) => IsClipboardFormatAvailable(format))
  }

  volume(): Volume {
    const read = withSpeaker((speaker) => {
      const level = [0]
      const muted = [0]
      koffi.call(method(speaker, 9), GetLevel, speaker, level)
      koffi.call(method(speaker, 15), GetMute, speaker, muted)
      return { level: level[0]!, muted: muted[0] !== 0, exact: true }
    })
    return read ?? { level: 0, muted: false, exact: false }
  }

  setVolume(change: { level?: number; muted?: boolean }): Volume {
    withSpeaker((speaker) => {
      if (change.level !== undefined) {
        const level = Math.min(1, Math.max(0, change.level))
        koffi.call(method(speaker, 7), SetLevel, speaker, level, null)
      }
      if (change.muted !== undefined) koffi.call(method(speaker, 14), SetMute, speaker, change.muted ? 1 : 0, null)
    })
    return this.volume()
  }

  private processNames(): Set<string> {
    const names = new Set<string>()
    const snapshot = CreateToolhelp32Snapshot(2, 0)
    const entry = Buffer.alloc(PROCESS_ENTRY_SIZE)
    entry.writeUInt32LE(PROCESS_ENTRY_SIZE)
    for (let more = Process32FirstW(snapshot, entry); more; more = Process32NextW(snapshot, entry)) names.add(entryName(entry).toLowerCase())
    CloseHandle(snapshot)
    return names
  }

  processes(): ProcessInfo[] {
    const list: ProcessInfo[] = []
    const times = new Map<number, number>()
    const now = performance.now()
    const elapsed = (now - this.lastSample) * cpus().length
    const snapshot = CreateToolhelp32Snapshot(2, 0)
    const entry = Buffer.alloc(PROCESS_ENTRY_SIZE)
    entry.writeUInt32LE(PROCESS_ENTRY_SIZE)
    const stamps = [0, 1, 2, 3].map(() => Buffer.alloc(8))
    const counters = Buffer.alloc(MEMORY_COUNTERS_SIZE)
    for (let more = Process32FirstW(snapshot, entry); more; more = Process32NextW(snapshot, entry)) {
      const pid = entry.readUInt32LE(8)
      const name = entryName(entry)
      const handle = pid > 4 ? OpenProcess(QUERY_LIMITED, false, pid) : 0
      if (!handle) continue
      let cpu = 0
      if (GetProcessTimes(handle, ...stamps)) {
        const busy = Number(stamps[2]!.readBigUInt64LE() + stamps[3]!.readBigUInt64LE()) / 10000
        times.set(pid, busy)
        const before = this.lastTimes.get(pid)
        if (before !== undefined && elapsed > 0) cpu = Math.min(1, Math.max(0, (busy - before) / elapsed))
      }
      const hasMemory = K32GetProcessMemoryInfo(handle, counters, MEMORY_COUNTERS_SIZE)
      CloseHandle(handle)
      list.push({ pid, name, cpu, memory: hasMemory ? Number(counters.readBigUInt64LE(16)) : 0 })
    }
    CloseHandle(snapshot)
    this.lastTimes = times
    this.lastSample = now
    return list.sort((a, b) => b.cpu - a.cpu || b.memory - a.memory).slice(0, 60)
  }

  power(action: PowerAction) {
    const shutdown = (...args: string[]) => spawn('shutdown.exe', args, { windowsHide: true, detached: true })
    if (action === 'lock') LockWorkStation()
    else if (action === 'display') PostMessageW(0xffff, 0x0112, 0xf170, 2)
    else if (action === 'sleep') setTimeout(() => SetSuspendState(false, false, false), 400)
    else if (action === 'signout') shutdown('/l')
    else if (action === 'restart') shutdown('/r', '/t', '2')
    else if (action === 'shutdown') shutdown('/s', '/t', '2')
  }

  graphicsLoad(): number | null {
    if (this.graphics === undefined) this.graphics = this.openGraphicsCounter()
    if (!this.graphics || PdhCollectQueryData(this.graphics.query) !== 0) return null
    const bytes = Buffer.alloc(4)
    const count = Buffer.alloc(4)
    PdhGetFormattedCounterArrayW(this.graphics.counter, PDH_DOUBLE, bytes, count, null)
    if (bytes.readUInt32LE() === 0) return null
    const items = Buffer.alloc(bytes.readUInt32LE())
    if (PdhGetFormattedCounterArrayW(this.graphics.counter, PDH_DOUBLE, bytes, count, items) !== 0) return null
    let total = 0
    for (let i = 0; i < count.readUInt32LE(); i++) total += items.readDoubleLE(i * PDH_ITEM + 16)
    return Math.min(1, Math.max(0, total / 100))
  }

  private openGraphicsCounter(): { query: number; counter: number } | null {
    const query = [0]
    const counter = [0]
    if (PdhOpenQueryW(null, 0, query) !== 0) return null
    if (PdhAddEnglishCounterW(query[0]!, GRAPHICS_COUNTER, 0, counter) !== 0) return null
    PdhCollectQueryData(query[0]!)
    return { query: query[0]!, counter: counter[0]! }
  }

  traffic(): { received: number; sent: number } {
    const total = { received: 0, sent: 0 }
    const out: unknown[] = [null]
    if (GetIfTable2(out) !== 0) return total
    const table = out[0]
    const head = Buffer.alloc(4)
    CopyMemory(head, table, 4)
    const count = head.readUInt32LE()
    const rows = Buffer.alloc(INTERFACE.first + count * INTERFACE.size)
    CopyMemory(rows, table, rows.length)
    for (let i = 0; i < count; i++) {
      const at = INTERFACE.first + i * INTERFACE.size
      const isHardware = (rows[at + INTERFACE.flags]! & 1) !== 0
      if (!isHardware || rows.readUInt32LE(at + INTERFACE.status) !== 1) continue
      total.received += Number(rows.readBigUInt64LE(at + INTERFACE.received))
      total.sent += Number(rows.readBigUInt64LE(at + INTERFACE.sent))
    }
    FreeMibTable(table)
    return total
  }

  battery() {
    const status = Buffer.alloc(12)
    if (!GetSystemPowerStatus(status)) return { level: null, charging: false }
    const percent = status[2]!
    const absent = percent === 255 || (status[1]! & 128) !== 0
    return { level: absent ? null : percent / 100, charging: status[0] === 1 }
  }
}
