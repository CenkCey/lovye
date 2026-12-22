import assert from 'node:assert/strict'
import test from 'node:test'
import { Pairing, TICKET_LIFETIME } from '../src/main/pairing.ts'

test('a ticket works exactly once', () => {
  const pairing = new Pairing()
  const { token } = pairing.issue()
  assert.equal(pairing.redeem(token), true)
  assert.equal(pairing.redeem(token), false)
})

test('an expired ticket is refused', () => {
  let now = 0
  const pairing = new Pairing(() => now)
  const { token } = pairing.issue()
  now = TICKET_LIFETIME + 1
  assert.equal(pairing.redeem(token), false)
})

test('repeated wrong guesses cancel the ticket', () => {
  const pairing = new Pairing()
  const { token } = pairing.issue()
  for (let i = 0; i < 5; i++) assert.equal(pairing.redeem(`${token.slice(1)}x`), false)
  assert.equal(pairing.redeem(token), false)
})

test('a new ticket replaces the previous one', () => {
  const pairing = new Pairing()
  const first = pairing.issue().token
  const second = pairing.issue().token
  assert.equal(pairing.redeem(first), false)
  assert.equal(pairing.redeem(second), true)
})
