import assert from 'node:assert/strict'
import test from 'node:test'
import { decodeTicket, encodeTicket, generateKeyPair, inboxTopic, toBase64Url } from '../src/index.ts'

const key = toBase64Url(generateKeyPair().public)

test('a pairing ticket survives the QR round trip', () => {
  const ticket = { key, token: 'abc', name: 'Çalışma PC', hosts: ['192.168.0.20', 'calisma.local'], port: 47800 }
  assert.deepEqual(decodeTicket(encodeTicket(ticket)), ticket)
})

test('foreign or damaged codes are refused', () => {
  assert.equal(decodeTicket('https://example.com'), null)
  assert.equal(decodeTicket('lovye://pair/AAAA'), null)
  assert.equal(decodeTicket(encodeTicket({ key: 'AAAA', token: 'a', name: 'b', hosts: [], port: 1 })), null)
})

test('the inbox topic does not reveal the host key', () => {
  assert.match(inboxTopic(key), /^lovye\/1\/[\w-]{22}$/)
  assert.ok(!inboxTopic(key).includes(key.slice(0, 8)))
})
