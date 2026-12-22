import { x25519 } from '@noble/curves/ed25519.js'
import { chacha20poly1305 } from '@noble/ciphers/chacha.js'
import { hmac } from '@noble/hashes/hmac.js'
import { sha256 } from '@noble/hashes/sha2.js'
import { concat, utf8, type Bytes } from './bytes.ts'

export interface KeyPair {
  secret: Uint8Array
  public: Uint8Array
}

const PROTOCOL = utf8('Noise_IK_25519_ChaChaPoly_SHA256')
const EMPTY = new Uint8Array(0)
const KEY = 32
const TAG = 16

export function generateKeyPair(): KeyPair {
  return keyPairFrom(x25519.utils.randomSecretKey())
}

export function keyPairFrom(secret: Uint8Array): KeyPair {
  return { secret, public: x25519.getPublicKey(secret) }
}

class SymmetricState {
  h: Uint8Array = PROTOCOL
  ck: Uint8Array = PROTOCOL
  key: Uint8Array = EMPTY
  counter = 0

  mixHash(data: Uint8Array) {
    this.h = sha256(concat(this.h, data))
  }

  mixKey(input: Uint8Array) {
    const temp = hmac(sha256, this.ck, input)
    this.ck = hmac(sha256, temp, Uint8Array.of(1))
    this.key = hmac(sha256, temp, concat(this.ck, Uint8Array.of(2)))
    this.counter = 0
  }

  private cipher() {
    const nonce = new Uint8Array(12)
    new DataView(nonce.buffer).setUint32(4, this.counter++, true)
    return chacha20poly1305(this.key, nonce, this.h)
  }

  seal(plain: Uint8Array): Uint8Array {
    const sealed = this.cipher().encrypt(plain)
    this.mixHash(sealed)
    return sealed
  }

  open(sealed: Uint8Array): Uint8Array {
    const plain = this.cipher().decrypt(sealed)
    this.mixHash(sealed)
    return plain
  }
}

function begin(responderPublic: Uint8Array, prologue: Uint8Array) {
  const state = new SymmetricState()
  state.mixHash(prologue)
  state.mixHash(responderPublic)
  return state
}

export interface Request {
  message: Bytes
  finish(reply: Uint8Array): Uint8Array
}

export function sealRequest(
  self: KeyPair,
  hostPublic: Uint8Array,
  payload: Uint8Array,
  prologue: Uint8Array = EMPTY,
  ephemeral = generateKeyPair(),
): Request {
  const state = begin(hostPublic, prologue)
  state.mixHash(ephemeral.public)
  state.mixKey(x25519.getSharedSecret(ephemeral.secret, hostPublic))
  const sealedStatic = state.seal(self.public)
  state.mixKey(x25519.getSharedSecret(self.secret, hostPublic))
  const sealedPayload = state.seal(payload)

  return {
    message: concat(ephemeral.public, sealedStatic, sealedPayload),
    finish(reply) {
      const remote = reply.slice(0, KEY)
      state.mixHash(remote)
      state.mixKey(x25519.getSharedSecret(ephemeral.secret, remote))
      state.mixKey(x25519.getSharedSecret(self.secret, remote))
      return state.open(reply.slice(KEY))
    },
  }
}

export interface OpenedRequest {
  devicePublic: Uint8Array
  payload: Uint8Array
  reply(payload: Uint8Array, ephemeral?: KeyPair): Bytes
}

export function openRequest(
  self: KeyPair,
  message: Uint8Array,
  prologue: Uint8Array = EMPTY,
): OpenedRequest {
  if (message.length < KEY + KEY + TAG + TAG) throw new Error('short handshake message')
  const state = begin(self.public, prologue)
  const remoteEphemeral = message.slice(0, KEY)
  state.mixHash(remoteEphemeral)
  state.mixKey(x25519.getSharedSecret(self.secret, remoteEphemeral))
  const devicePublic = state.open(message.slice(KEY, KEY + KEY + TAG))
  state.mixKey(x25519.getSharedSecret(self.secret, devicePublic))
  const payload = state.open(message.slice(KEY + KEY + TAG))

  return {
    devicePublic,
    payload,
    reply(answer, ephemeral = generateKeyPair()) {
      state.mixHash(ephemeral.public)
      state.mixKey(x25519.getSharedSecret(ephemeral.secret, remoteEphemeral))
      state.mixKey(x25519.getSharedSecret(ephemeral.secret, devicePublic))
      return concat(ephemeral.public, state.seal(answer))
    },
  }
}
