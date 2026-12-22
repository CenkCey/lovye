import assert from 'node:assert/strict'
import test from 'node:test'
import { INPUT_SIZE, inputPackets, movePacket, placePacket } from '../src/main/input-packet.ts'
import { virtualKey } from '../src/main/keys.ts'

const scan = () => 0
const key = (packet: Buffer) => ({ vk: packet.readUInt16LE(8), up: (packet.readUInt32LE(12) & 2) !== 0 })

test('a shortcut presses modifiers first and releases them last', () => {
  const packets = inputPackets({ t: 'key', k: 'Escape', m: ['ctrl', 'shift'] }, scan)
  assert.deepEqual(packets.map(key), [
    { vk: 0x11, up: false },
    { vk: 0x10, up: false },
    { vk: 0x1b, up: false },
    { vk: 0x1b, up: true },
    { vk: 0x10, up: true },
    { vk: 0x11, up: true },
  ])
  assert.ok(packets.every((p) => p.length === INPUT_SIZE))
})

test('Turkish text and emoji are sent as UTF-16 units', () => {
  const packets = inputPackets({ t: 'text', s: 'ğİ😀' }, scan)
  const units = packets.filter((_, i) => i % 2 === 0).map((p) => p.readUInt16LE(10))
  assert.equal(String.fromCharCode(...units), 'ğİ😀')
})

test('replacing a word sends backspaces before the new text', () => {
  const packets = inputPackets({ t: 'text', s: 'a', back: 2 }, scan)
  assert.deepEqual(packets.map((p) => p.readUInt16LE(8)), [8, 8, 8, 8, 0, 0])
})

test('relative movement keeps its sign', () => {
  const packet = movePacket(-7, 12)
  assert.equal(packet.readInt32LE(8), -7)
  assert.equal(packet.readInt32LE(12), 12)
})

test('absolute placement maps onto a second display left of the primary', () => {
  const desktop = { x: -1920, y: 0, width: 4480, height: 1440 }
  const left = { x: -1920, y: 0, width: 1920, height: 1080 }
  const start = placePacket(0, 0, left, desktop)
  assert.equal(start.readInt32LE(8), 0)
  const end = placePacket(1, 1, left, desktop)
  assert.equal(end.readInt32LE(8), Math.round((1919 * 65535) / 4479))
})

test('unknown keys are ignored', () => {
  assert.equal(virtualKey('Nope'), null)
  assert.equal(virtualKey('F12'), 0x7b)
  assert.deepEqual(inputPackets({ t: 'key', k: 'Nope' }, scan), [])
})
