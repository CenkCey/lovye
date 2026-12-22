import assert from 'node:assert/strict'
import test from 'node:test'
import { DEFAULT_DECK, checkDeck, webAddress } from '../src/main/deck-rules.ts'

test('the default deck is valid', () => {
  assert.deepEqual(checkDeck(DEFAULT_DECK), DEFAULT_DECK)
})

test('only web links can become link keys', () => {
  assert.equal(webAddress('example.com'), 'https://example.com/')
  for (const link of ['file:///C:/Windows', 'javascript:alert(1)', 'ms-settings:', '']) assert.equal(webAddress(link), null, link)
})

test('damaged decks are refused', () => {
  const tile = { id: 'a', kind: 'app', ref: 'x', label: 'X' }
  for (const deck of [null, [], [null], [[{ ...tile, kind: 'other' }]], [[{ ...tile, ref: '' }]], [[{ ...tile, kind: 'url', ref: 'file:///x' }]], Array(13).fill([])]) {
    assert.throws(() => checkDeck(deck))
  }
})
