import type { Input, NowPlaying, PowerAction, ProcessInfo, Volume } from '@lovye/shared'

export interface Rect {
  x: number
  y: number
  width: number
  height: number
}

export interface RawWindow {
  id: string
  title: string
  path: string
  active: boolean
  minimized: boolean
}

export interface Sound {
  pid: number
  path: string
  name: string
  level: number
  muted: boolean
}

export interface Desk {
  input(message: Input): void
  move(dx: number, dy: number): void
  place(x: number, y: number, display: Rect): void
  release(): void
  windows(): RawWindow[]
  act(id: string, action: 'focus' | 'minimize' | 'maximize' | 'close'): void
  windowBounds(id: string): Rect | null
  appIcon(id: string): Promise<string>
  sounds(): Sound[]
  setSound(pid: number, change: { level?: number; muted?: boolean }): void
  brightness(): Promise<number | null>
  setBrightness(level: number): Promise<void>
  nowPlaying(): Promise<NowPlaying | null>
  leagueCommand(): Promise<string | null>
  isClipboardPrivate(): boolean
  volume(): Volume
  setVolume(change: { level?: number; muted?: boolean }): Volume
  processes(): ProcessInfo[]
  power(action: PowerAction): void
  graphicsLoad(): number | null
  traffic(): { received: number; sent: number }
  battery(): { level: number | null; charging: boolean }
}
