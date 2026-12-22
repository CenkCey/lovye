import type { Design, HostEvent, IceServer, Input } from '@lovye/shared'

export interface EngineConfig {
  secret: Uint8Array
  name: string
  hosts: string[]
  port: number
  brokers: string[]
  ice: IceServer[]
}

export type Admission = { ok: true } | { ok: false; reason: 'unpaired' | 'expired' }

export interface EngineStatus {
  online: number
  connected: string[]
  watching: number
}

export interface EngineBridge {
  config(): Promise<EngineConfig>
  admit(key: string, name: string, pair?: string): Promise<Admission>
  run(op: string, args: unknown): Promise<unknown>
  capture(display: string): Promise<{ source: string; width: number; height: number }>
  input(message: Input): void
  move(dx: number, dy: number): void
  place(x: number, y: number, display: string): void
  release(): void
  openRead(path: string): Promise<{ id: string; size: number; name: string }>
  read(id: string): Promise<Uint8Array>
  openWrite(dir: string, name: string): Promise<string>
  write(id: string, chunk: Uint8Array): Promise<void>
  finish(id: string, complete: boolean): Promise<string | null>
  status(status: EngineStatus): void
  answer(id: number, reply: Uint8Array | null): void
  onRequest(handler: (id: number, request: Uint8Array) => void): void
  onOutput(handler: (id: string, data: string) => void): void
  onExit(handler: (id: string) => void): void
  onEvent(handler: (event: HostEvent) => void): void
  onRevoke(handler: (key: string) => void): void
  onReload(handler: () => void): void
}

export interface PanelState {
  name: string
  link: string
  expires: number
  problem: string | null
  internet: boolean
  online: number
  autostart: boolean
  turn: IceServer | null
  telegram: { state: 'off' | 'waiting' | 'paired' | 'invalid'; code: string }
  devices: { key: string; name: string; seen: number; connected: boolean }[]
}

export interface PanelBridge {
  onState(handler: (state: PanelState) => void): void
  onDesign(handler: (design: Design) => void): void
  run(op: string, args: unknown): Promise<unknown>
  input(message: Input): void
  pickFolder(): Promise<string | null>
  tint(symbol: string): void
  ready(): void
  renew(): void
  forget(key: string): void
  setInternet(on: boolean): void
  setAutostart(on: boolean): void
  setTurn(turn: IceServer | null): void
  setTelegram(token: string): void
}
