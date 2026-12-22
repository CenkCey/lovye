import type { Input, NowPlaying, PowerAction, ProcessInfo, Volume } from '@lovye/shared'
import type { Desk, RawWindow, Sound } from './desk.ts'

const WINDOWS: RawWindow[] = [
  { id: '1', title: 'Proje notları', path: '/apps/Not Defteri', active: true, minimized: false },
  { id: '2', title: 'Sunum taslağı', path: '/apps/Sunum', active: false, minimized: false },
  { id: '3', title: 'Haftalık bütçe', path: '/apps/Tablo', active: false, minimized: false },
  { id: '4', title: 'Tatil fotoğrafları', path: '/apps/Fotoğraflar', active: false, minimized: true },
  { id: '5', title: 'Müzik kitaplığı', path: '/apps/Müzik', active: false, minimized: false },
]

const PROCESSES: [string, number, number][] = [
  ['Sunum', 0.12, 612], ['Tablo', 0.06, 388], ['Müzik', 0.03, 240], ['Fotoğraflar', 0.02, 455],
  ['Not Defteri', 0.01, 61], ['Dizin oluşturucu', 0.004, 118], ['Yazıcı hizmeti', 0, 22],
]

export class PreviewDesk implements Desk {
  readonly log: unknown[] = []
  private open = WINDOWS.map((w) => ({ ...w }))
  private light = 0.7
  private moved = { received: 0, sent: 0 }
  private mixer: Sound[] = [
    { pid: 900_002, path: '', name: 'Müzik', level: 0.8, muted: false },
    { pid: 900_000, path: '', name: 'Sunum', level: 0.55, muted: false },
    { pid: 900_003, path: '', name: 'Fotoğraflar', level: 0.3, muted: true },
  ]
  private sound: Volume = { level: 0.42, muted: false, exact: true }

  input(message: Input) {
    this.log.push(message)
  }
  move(dx: number, dy: number) {
    this.log.push({ t: 'move', dx, dy })
  }
  place(x: number, y: number) {
    this.log.push({ t: 'place', x, y })
  }
  release() {
    this.log.push({ t: 'release' })
  }
  windows() {
    return this.open
  }
  act(id: string, action: 'focus' | 'minimize' | 'maximize' | 'close') {
    if (action === 'close') this.open = this.open.filter((w) => w.id !== id)
    for (const w of this.open) {
      if (action === 'minimize' && w.id === id) w.minimized = true
      if (action === 'focus') w.active = w.id === id
      if (action === 'focus' && w.id === id) w.minimized = false
    }
  }
  windowBounds() {
    return { x: 0, y: 0, width: 760, height: 520 }
  }
  async appIcon() {
    return ''
  }
  sounds() {
    return this.mixer
  }
  setSound(pid: number, change: { level?: number; muted?: boolean }) {
    this.mixer = this.mixer.map((s) => (s.pid === pid ? { ...s, ...change } : s))
  }
  async brightness() {
    return this.light
  }
  async setBrightness(level: number) {
    this.light = level
  }
  async nowPlaying(): Promise<NowPlaying> {
    return { playing: true, title: 'Örnek parça', artist: 'Örnek sanatçı', cover: '' }
  }
  async leagueCommand() {
    return null
  }
  isClipboardPrivate() {
    return false
  }
  volume() {
    return this.sound
  }
  setVolume(change: { level?: number; muted?: boolean }) {
    this.sound = { ...this.sound, ...change }
    return this.sound
  }
  processes(): ProcessInfo[] {
    return PROCESSES.map(([name, cpu, mb], i) => ({ pid: 900_000 + i, name, cpu, memory: mb * 1024 * 1024 }))
  }
  power(action: PowerAction) {
    this.log.push({ t: 'power', action })
  }
  graphicsLoad() {
    const t = Date.now() / 1000
    return 0.42 + Math.sin(t / 5) * 0.16 + Math.sin(t * 1.3) * 0.06
  }
  traffic() {
    const t = Date.now() / 1000
    this.moved.received += 1_400_000 + Math.sin(t / 3) * 900_000 + Math.sin(t * 1.7) * 300_000
    this.moved.sent += 260_000 + Math.sin(t / 4) * 160_000
    return { ...this.moved }
  }
  battery() {
    return { level: null, charging: false }
  }
}
