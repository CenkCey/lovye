import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { PROLOGUE, generateKeyPair, keyPairFrom, openRequest, sealRequest, text, utf8 } from '../src/index.ts'

const vector = JSON.parse(readFileSync(new URL('./noise-vector.json', import.meta.url), 'utf8'))
const bytes = (hex: string) => Uint8Array.from(Buffer.from(hex, 'hex'))
const hex = (value: Uint8Array) => Buffer.from(value).toString('hex')

test('matches an independent Noise IK implementation byte for byte', () => {
  const device = keyPairFrom(bytes(vector.device))
  const host = keyPairFrom(bytes(vector.host))
  const request = sealRequest(device, host.public, utf8('offer'), PROLOGUE, keyPairFrom(bytes(vector.deviceEphemeral)))
  assert.equal(hex(request.message), vector.request)

  const opened = openRequest(host, request.message, PROLOGUE)
  assert.equal(text(opened.payload), 'offer')
  assert.equal(hex(opened.devicePublic), hex(device.public))

  const reply = opened.reply(utf8('answer'), keyPairFrom(bytes(vector.hostEphemeral)))
  assert.equal(hex(reply), vector.reply)
  assert.equal(text(request.finish(reply)), 'answer')
})

test('rejects a request meant for another host', () => {
  const request = sealRequest(generateKeyPair(), generateKeyPair().public, utf8('offer'))
  assert.throws(() => openRequest(generateKeyPair(), request.message))
})

test('rejects every single-byte change', () => {
  const host = generateKeyPair()
  const request = sealRequest(generateKeyPair(), host.public, utf8('offer'))
  for (let i = 0; i < request.message.length; i++) {
    const changed = request.message.slice()
    changed[i]! ^= 1
    assert.throws(() => openRequest(host, changed), `byte ${i}`)
  }
})

test('rejects a reply from an impostor', () => {
  const host = generateKeyPair()
  const device = generateKeyPair()
  const request = sealRequest(device, host.public, utf8('offer'))
  const other = sealRequest(device, host.public, utf8('offer'))
  const reply = openRequest(host, other.message).reply(utf8('answer'))
  assert.throws(() => request.finish(reply))
})
