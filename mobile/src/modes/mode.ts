import type { ModeId } from '@lovye/shared'
import type { Source } from '@lovye/ui'
import type { Link } from '../link.ts'

export interface Key {
  label: string
  press(): void
  pressed?: boolean
}

export interface Context {
  link: Link
  source: Source
  setKeys(keys: Key[]): void
  setHub(label: string): void
  setLevel(level: number | null): void
  setWide(wide: boolean): void
  report(error: unknown): void
  say(message: string): void
  go(mode: ModeId): void
  keyboard: { open(onEdit: (text: string, back: number) => void): void; close(): void; isOpen(): boolean }
}

export interface Mode {
  name: ModeId
  step?: number
  rising?: boolean
  still?: boolean
  open(stage: HTMLElement, context: Context): void
  close?(): void
  turn(steps: number): void
  hub(down: boolean): void
}
