import { type Input } from '@lovye/shared'
import { MODIFIER_KEYS, isExtended, virtualKey } from './keys.ts'
import type { Rect } from './desk.ts'

export const INPUT_SIZE = 40

const MOUSE = 0
const KEYBOARD = 1

const MOVE = 0x0001
const WHEEL = 0x0800
const HWHEEL = 0x1000
const VIRTUAL_DESK = 0x4000
const ABSOLUTE = 0x8000
const BUTTONS = [
  { down: 0x0002, up: 0x0004 },
  { down: 0x0008, up: 0x0010 },
  { down: 0x0020, up: 0x0040 },
] as const

const KEY_EXTENDED = 0x0001
const KEY_UP = 0x0002
const KEY_UNICODE = 0x0004

function mouse(flags: number, dx = 0, dy = 0, data = 0): Buffer {
  const packet = Buffer.alloc(INPUT_SIZE)
  packet.writeUInt32LE(MOUSE, 0)
  packet.writeInt32LE(dx, 8)
  packet.writeInt32LE(dy, 12)
  packet.writeInt32LE(data, 16)
  packet.writeUInt32LE(flags, 20)
  return packet
}

function keyboard(key: number, scan: number, flags: number): Buffer {
  const packet = Buffer.alloc(INPUT_SIZE)
  packet.writeUInt32LE(KEYBOARD, 0)
  packet.writeUInt16LE(key, 8)
  packet.writeUInt16LE(scan, 10)
  packet.writeUInt32LE(flags, 12)
  return packet
}

export type ScanCode = (key: number) => number

export function keyPacket(key: number, down: boolean, scan: ScanCode): Buffer {
  return keyboard(key, scan(key), (isExtended(key) ? KEY_EXTENDED : 0) | (down ? 0 : KEY_UP))
}

export const movePacket = (dx: number, dy: number): Buffer => mouse(MOVE, dx, dy)

export function placePacket(x: number, y: number, display: Rect, desktop: Rect): Buffer {
  const px = display.x + x * (display.width - 1) - desktop.x
  const py = display.y + y * (display.height - 1) - desktop.y
  const dx = Math.round((px * 65535) / Math.max(1, desktop.width - 1))
  const dy = Math.round((py * 65535) / Math.max(1, desktop.height - 1))
  return mouse(MOVE | ABSOLUTE | VIRTUAL_DESK, dx, dy)
}

export function inputPackets(message: Input, scan: ScanCode): Buffer[] {
  switch (message.t) {
    case 'button': {
      const button = BUTTONS[message.b]
      return button ? [mouse(message.down ? button.down : button.up)] : []
    }
    case 'wheel': {
      const out: Buffer[] = []
      if (message.y) out.push(mouse(WHEEL, 0, 0, Math.round(message.y)))
      if (message.x) out.push(mouse(HWHEEL, 0, 0, Math.round(message.x)))
      return out
    }
    case 'hold': {
      const key = virtualKey(message.k)
      return key === null ? [] : [keyPacket(key, message.down, scan)]
    }
    case 'key': {
      const key = virtualKey(message.k)
      if (key === null) return []
      const held = (message.m ?? []).map((name) => MODIFIER_KEYS[name]).filter(Boolean)
      return [
        ...held.map((k) => keyPacket(k, true, scan)),
        keyPacket(key, true, scan),
        keyPacket(key, false, scan),
        ...held.reverse().map((k) => keyPacket(k, false, scan)),
      ]
    }
    case 'text': {
      const out: Buffer[] = []
      const tap = (key: number) => out.push(keyPacket(key, true, scan), keyPacket(key, false, scan))
      for (let i = 0; i < Math.min(message.back ?? 0, 2000); i++) tap(0x08)
      for (let i = 0; i < message.s.length; i++) {
        const unit = message.s.charCodeAt(i)
        if (unit === 10) tap(0x0d)
        else if (unit !== 13) out.push(keyboard(0, unit, KEY_UNICODE), keyboard(0, unit, KEY_UNICODE | KEY_UP))
      }
      return out
    }
  }
}
