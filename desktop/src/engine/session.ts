import {
  POINTER_MOVE,
  drained,
  gathered,
  withStartBitrate,
  type FileLabel,
  type FileNote,
  type IceServer,
  type ToDevice,
  type ToHost,
} from '@lovye/shared'
import type { EngineBridge } from '../types.ts'

const CONNECT_LIMIT = 30_000
const LOST_LIMIT = 12_000
const START_KILOBITS = 5000

interface DesktopConstraints {
  audio: false | { mandatory: { chromeMediaSource: 'desktop' } }
  video: { mandatory: Record<string, string | number> }
}

const messageOf = (error: unknown): string =>
  (error instanceof Error ? error.message : String(error)).replace(/^Error invoking remote method '[^']+': (Error: )?/, '')

export class Session {
  readonly key: string
  connected = false
  visible = true
  private pc: RTCPeerConnection
  private control?: RTCDataChannel
  private stream?: MediaStream
  private display = ''
  private terminals = new Set<string>()
  private timer: ReturnType<typeof setTimeout>
  private bridge: EngineBridge
  private onChange: () => void
  private closed = false

  constructor(key: string, ice: IceServer[], bridge: EngineBridge, onChange: () => void) {
    this.key = key
    this.bridge = bridge
    this.onChange = onChange
    this.pc = new RTCPeerConnection({ iceServers: ice, bundlePolicy: 'max-bundle' })
    this.timer = setTimeout(() => this.close(), CONNECT_LIMIT)
    this.pc.ondatachannel = ({ channel }) => this.adopt(channel)
    this.pc.onconnectionstatechange = () => this.track()
  }

  get isClosed() {
    return this.closed
  }

  async accept(sdp: string): Promise<string> {
    await this.pc.setRemoteDescription({ type: 'offer', sdp: withStartBitrate(sdp, START_KILOBITS) })
    for (const transceiver of this.pc.getTransceivers()) transceiver.direction = 'sendonly'
    await this.pc.setLocalDescription(await this.pc.createAnswer())
    return gathered(this.pc)
  }

  output(id: string, data: string) {
    if (this.terminals.has(id)) this.send({ t: 'output', id, data })
  }

  exit(id: string) {
    if (this.terminals.delete(id)) this.send({ t: 'exit', id })
  }

  close() {
    if (this.closed) return
    this.closed = true
    this.connected = false
    clearTimeout(this.timer)
    this.stopScreen()
    this.pc.close()
    this.bridge.release()
    this.onChange()
  }

  private track() {
    const state = this.pc.connectionState
    if (state === 'connected') {
      clearTimeout(this.timer)
      this.connected = true
      this.onChange()
    } else if (state === 'disconnected') {
      this.bridge.release()
      clearTimeout(this.timer)
      this.timer = setTimeout(() => this.close(), LOST_LIMIT)
    } else if (state === 'failed' || state === 'closed') {
      this.close()
    }
  }

  private adopt(channel: RTCDataChannel) {
    channel.binaryType = 'arraybuffer'
    if (channel.label === 'control') {
      this.control = channel
      channel.onmessage = ({ data }) => this.receive(JSON.parse(data as string) as ToHost)
      channel.onclose = () => this.close()
    } else if (channel.label === 'pointer') {
      channel.onmessage = ({ data }) => this.point(data as ArrayBuffer)
    } else {
      this.transfer(channel, JSON.parse(channel.label) as FileLabel)
    }
  }

  send(message: ToDevice) {
    if (this.control?.readyState === 'open') this.control.send(JSON.stringify(message))
  }

  private point(data: ArrayBuffer) {
    const view = new DataView(data)
    if (view.byteLength !== 5) return
    if (view.getUint8(0) === POINTER_MOVE) this.bridge.move(view.getInt16(1), view.getInt16(3))
    else this.bridge.place(view.getUint16(1) / 65535, view.getUint16(3) / 65535, this.display)
  }

  private async receive(message: ToHost) {
    if (message.t === 'ping') return this.send({ t: 'pong', at: message.at })
    if (message.t === 'visible') {
      this.visible = message.on
      return this.onChange()
    }
    if (message.t !== 'call') return this.bridge.input(message)
    try {
      this.send({ t: 'done', id: message.id, r: await this.run(message.op, message.a) })
    } catch (error) {
      this.send({ t: 'fail', id: message.id, e: messageOf(error) })
    }
  }

  private async run(op: string, args: unknown): Promise<unknown> {
    if (op === 'screen.start') return this.startScreen(args as { id: string; sharp: boolean })
    if (op === 'screen.stop') return this.stopScreen()
    if (op === 'terminal.attach') this.terminals.add((args as { id: string }).id)
    return this.bridge.run(op, args)
  }

  private async startScreen({ id, sharp }: { id: string; sharp: boolean }) {
    this.stopScreen()
    this.display = id
    const { source, width, height } = await this.bridge.capture(id)
    const scale = sharp ? 1 : Math.min(1, 1920 / width)
    const constraints: DesktopConstraints = {
      audio: navigator.userAgent.includes('Windows') ? { mandatory: { chromeMediaSource: 'desktop' } } : false,
      video: {
        mandatory: {
          chromeMediaSource: 'desktop',
          chromeMediaSourceId: source,
          maxWidth: Math.round(width * scale),
          maxHeight: Math.round(height * scale),
          maxFrameRate: sharp ? 30 : 60,
        },
      },
    }
    const open = (value: DesktopConstraints) => navigator.mediaDevices.getUserMedia(value as unknown as MediaStreamConstraints)
    const stream = await open(constraints).catch(() => open({ ...constraints, audio: false }))
    if (this.closed) return stream.getTracks().forEach((t) => t.stop())
    this.stream = stream
    for (const transceiver of this.pc.getTransceivers()) {
      const kind = transceiver.receiver.track.kind
      const track = stream.getTracks().find((t) => t.kind === kind) ?? null
      if (track?.kind === 'video') track.contentHint = sharp ? 'detail' : 'motion'
      await transceiver.sender.replaceTrack(track)
      if (!track || kind !== 'video') continue
      const parameters = transceiver.sender.getParameters()
      parameters.degradationPreference = sharp ? 'maintain-resolution' : 'balanced'
      for (const encoding of parameters.encodings) {
        encoding.maxBitrate = sharp ? 16_000_000 : 12_000_000
        encoding.maxFramerate = sharp ? 30 : 60
        encoding.networkPriority = 'medium'
      }
      await transceiver.sender.setParameters(parameters)
    }
  }

  private stopScreen() {
    if (!this.stream) return
    for (const track of this.stream.getTracks()) track.stop()
    this.stream = undefined
    if (this.closed) return
    for (const transceiver of this.pc.getTransceivers()) void transceiver.sender.replaceTrack(null)
  }

  private transfer(channel: RTCDataChannel, label: FileLabel) {
    const job = label.op === 'get' ? this.sendFile(channel, label.path) : this.receiveFile(channel, label)
    job.catch((error) => {
      if (channel.readyState === 'open') channel.send(JSON.stringify({ error: messageOf(error) } satisfies FileNote))
    })
  }

  private async sendFile(channel: RTCDataChannel, path: string) {
    const { id, size, name } = await this.bridge.openRead(path)
    try {
      channel.send(JSON.stringify({ size, name } satisfies FileNote))
      for (;;) {
        const chunk = await this.bridge.read(id)
        if (chunk.length === 0) break
        await drained(channel)
        channel.send(chunk as Uint8Array<ArrayBuffer>)
      }
      channel.send(JSON.stringify({ done: true } satisfies FileNote))
    } finally {
      await this.bridge.finish(id, false)
    }
  }

  private async receiveFile(channel: RTCDataChannel, { dir, name, size }: Extract<FileLabel, { op: 'put' }>) {
    const queued: MessageEvent[] = []
    channel.onmessage = (event) => queued.push(event)
    const id = await this.bridge.openWrite(dir, name)
    let received = 0
    let complete = false
    try {
      await new Promise<void>((resolve, reject) => {
        let chain = Promise.resolve()
        const take = ({ data }: MessageEvent) => {
          chain = chain.then(async () => {
            if (typeof data === 'string') return resolve()
            received += (data as ArrayBuffer).byteLength
            if (received > size) throw new Error('Dosya beklenenden büyük geldi.')
            await this.bridge.write(id, new Uint8Array(data as ArrayBuffer))
          })
          chain.catch(reject)
        }
        channel.onclose = () => reject(new Error('Aktarım yarıda kesildi.'))
        channel.onmessage = take
        queued.forEach(take)
        if (channel.readyState !== 'open') reject(new Error('Aktarım yarıda kesildi.'))
      })
      complete = received === size
    } finally {
      await this.bridge.finish(id, complete)
    }
    if (!complete) throw new Error('Dosya eksik geldi.')
    channel.send(JSON.stringify({ done: true } satisfies FileNote))
  }
}
