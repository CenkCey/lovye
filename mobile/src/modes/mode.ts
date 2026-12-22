import type { Link } from '../link.ts'

export interface Key {
  label: string
  press(): void
  pressed?: boolean
}

export interface Context {
  link: Link
  setKeys(keys: Key[]): void
  setHub(label: string): void
  setWide(wide: boolean): void
  report(error: unknown): void
  say(message: string): void
  go(mode: string): void
  keyboard: { open(onEdit: (text: string, back: number) => void): void; close(): void; isOpen(): boolean }
}

export interface Mode {
  name: string
  detent?: number
  rising?: boolean
  open(stage: HTMLElement, context: Context): void
  close?(): void
  turn(steps: number): void
  hub(down: boolean): void
}
