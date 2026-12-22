import { concat, randomId, text, utf8, type Bytes } from './bytes.ts'

const KEEPALIVE_SECONDS = 50

function field(value: string): Bytes {
  const raw = utf8(value)
  return concat(Uint8Array.of(raw.length >> 8, raw.length & 255), raw)
}

function packet(header: number, body: Uint8Array): Bytes {
  const size: number[] = []
  let left = body.length
  do {
    const digit = left % 128
    left = Math.floor(left / 128)
    size.push(left > 0 ? digit | 128 : digit)
  } while (left > 0)
  return concat(Uint8Array.of(header, ...size), body)
}

export interface MqttHandlers {
  onReady?(): void
  onMessage(topic: string, payload: Bytes): void
  onClose?(): void
}

export class MqttLink {
  private socket: WebSocket
  private buffer: Bytes = new Uint8Array(0)
  private ping?: ReturnType<typeof setInterval>
  private closed = false
  private handlers: MqttHandlers
  ready = false

  constructor(url: string, topic: string, handlers: MqttHandlers) {
    this.handlers = handlers
    this.socket = new WebSocket(url, 'mqtt')
    this.socket.binaryType = 'arraybuffer'
    this.socket.onopen = () => {
      const clientId = `lv${randomId(12)}`
      const flags = Uint8Array.of(4, 2, 0, KEEPALIVE_SECONDS)
      this.socket.send(packet(0x10, concat(field('MQTT'), flags, field(clientId))))
    }
    this.socket.onmessage = (event) => {
      this.buffer = concat(this.buffer, new Uint8Array(event.data as ArrayBuffer))
      this.drain(topic)
    }
    this.socket.onclose = () => this.finish()
    this.socket.onerror = () => this.finish()
  }

  publish(topic: string, payload: Uint8Array) {
    if (this.ready) this.socket.send(packet(0x30, concat(field(topic), payload)))
  }

  close() {
    this.handlers = { onMessage() {} }
    this.finish()
  }

  private finish() {
    if (this.closed) return
    this.closed = true
    this.ready = false
    clearInterval(this.ping)
    this.socket.close()
    this.handlers.onClose?.()
  }

  private drain(topic: string) {
    for (;;) {
      let size = 0
      let at = 1
      let scale = 1
      for (;;) {
        if (at >= this.buffer.length) return
        const digit = this.buffer[at++]!
        size += (digit & 127) * scale
        scale *= 128
        if (digit < 128) break
        if (at > 4) return this.finish()
      }
      if (this.buffer.length < at + size) return
      const kind = this.buffer[0]! >> 4
      const body = this.buffer.slice(at, at + size)
      this.buffer = this.buffer.slice(at + size)
      this.handle(kind, body, topic)
    }
  }

  private handle(kind: number, body: Bytes, topic: string) {
    if (kind === 2) {
      if (body[1] !== 0) return this.finish()
      this.socket.send(packet(0x82, concat(Uint8Array.of(0, 1), field(topic), Uint8Array.of(0))))
      this.ping = setInterval(() => this.socket.send(packet(0xc0, new Uint8Array(0))), KEEPALIVE_SECONDS * 700)
    } else if (kind === 9) {
      if (body[2] === 0x80) return this.finish()
      this.ready = true
      this.handlers.onReady?.()
    } else if (kind === 3) {
      const length = (body[0]! << 8) | body[1]!
      this.handlers.onMessage(text(body.slice(2, 2 + length)), body.slice(2 + length))
    }
  }
}
