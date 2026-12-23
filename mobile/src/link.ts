import {
  BROKERS,
  DEFAULT_DESIGN,
  checkDesign,
  FILE_CHUNK,
  MqttLink,
  POINTER_MOVE,
  POINTER_PLACE,
  PROLOGUE,
  SIGNAL_PATH,
  STUN_SERVERS,
  concat,
  drained,
  fromBase64Url,
  gathered,
  inboxTopic,
  randomBytes,
  randomId,
  replyTopic,
  sealRequest,
  text,
  toBase64Url,
  utf8,
  type Answer,
  type Args,
  type FileLabel,
  type Design,
  type FileNote,
  type League,
  type Input,
  type KeyPair,
  type Offer,
  type Operation,
  type PairTicket,
  type Result,
  type ToDevice,
  type ToHost,
} from '@lovye/shared'
import { deviceName, forgetComputer, loadDesign, saveComputer, saveDesign, saveFile, type Computer } from './native.ts'

const LAN_GATHER = 120
const SIGNAL_LIMIT = 9000
const OPEN_LIMIT = 12_000
const CALL_LIMIT = 25_000
const PING_EVERY = 2000
const PING_LOST = 9000
const RETRY = [500, 1500, 3000, 5000, 10_000]

const brokers = import.meta.env.VITE_BROKERS ? String(import.meta.env.VITE_BROKERS).split(',') : BROKERS

export type LinkState = 'empty' | 'searching' | 'online' | 'offline' | 'rejected'
export type Route = 'local' | 'internet'

interface Pending {
  resolve(value: unknown): void
  reject(error: Error): void
  timer: ReturnType<typeof setTimeout>
}

interface LinkEvents {
  state: void
  latency: number
  output: { id: string; data: string }
  exit: { id: string }
  video: MediaStream
  league: League | null
  design: Design
}

type Listener<T> = (value: T) => void

function isLocalAddress(address: string): boolean {
  return /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|169\.254\.|127\.|100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.|f[cd]|fe80|::1)/i.test(address)
}

export class Link {
  state: LinkState = 'empty'
  problem = ''
  route: Route = 'local'
  latency = 0
  computer: Computer | null = null
  design: Design = DEFAULT_DESIGN

  private identity: KeyPair
  private pc?: RTCPeerConnection
  private control?: RTCDataChannel
  private pointer?: RTCDataChannel
  private ticket?: string
  private attempt = 0
  private tries = 0
  private retryTimer?: ReturnType<typeof setTimeout>
  private pingTimer?: ReturnType<typeof setInterval>
  private lastPong = 0
  private calls = new Map<number, Pending>()
  private nextCall = 1
  private listeners: { [K in keyof LinkEvents]?: Set<Listener<LinkEvents[K]>> } = {}
  private movement = { x: 0, y: 0, queued: false }

  constructor(identity: KeyPair) {
    this.identity = identity
  }

  on<K extends keyof LinkEvents>(name: K, listener: Listener<LinkEvents[K]>): () => void {
    const set = ((this.listeners[name] as Set<Listener<LinkEvents[K]>> | undefined) ??= new Set() as never) as Set<Listener<LinkEvents[K]>>
    set.add(listener)
    return () => set.delete(listener)
  }

  private emit<K extends keyof LinkEvents>(name: K, value: LinkEvents[K]) {
    const set = this.listeners[name] as Set<Listener<LinkEvents[K]>> | undefined
    set?.forEach((listener) => listener(value))
  }

  private become(state: LinkState, problem = '') {
    this.state = state
    this.problem = problem
    this.emit('state', undefined)
  }

  async restoreDesign() {
    const saved = await loadDesign()
    if (!saved) return
    try {
      this.design = checkDesign(JSON.parse(saved))
    } catch {
      this.design = DEFAULT_DESIGN
    }
  }

  receiveDesign(design: Design) {
    this.design = design
    void saveDesign(JSON.stringify(design))
    this.emit('design', design)
  }

  use(computer: Computer | null) {
    this.ticket = undefined
    this.computer = computer
    if (computer) void this.connect()
    else {
      this.drop()
      this.become('empty')
    }
  }

  async pair(ticket: PairTicket) {
    this.computer = { key: ticket.key, name: ticket.name, hosts: ticket.hosts, port: ticket.port, ice: [] }
    this.ticket = ticket.token
    await this.connect()
  }

  async forget() {
    const rest = this.computer ? await forgetComputer(this.computer.key) : []
    this.use(rest[0] ?? null)
  }

  tellVisible(on: boolean) {
    this.send({ t: 'visible', on })
  }

  retry() {
    this.tries = 0
    if (this.computer && this.state !== 'searching') void this.connect()
  }

  wake() {
    if (!this.computer || this.state === 'searching') return
    if (this.state !== 'online' || this.control?.readyState !== 'open') return this.retry()
    const before = this.lastPong
    this.ping()
    setTimeout(() => {
      if (this.state === 'online' && this.lastPong === before) this.retry()
    }, 1500)
  }

  async connect() {
    this.drop()
    const attempt = ++this.attempt
    const computer = this.computer!
    this.become('searching')

    const ice = computer.ice.length > 0 ? computer.ice : STUN_SERVERS.map((urls) => ({ urls }))
    const pc = new RTCPeerConnection({ iceServers: ice, bundlePolicy: 'max-bundle' })
    this.pc = pc
    const control = pc.createDataChannel('control')
    const pointer = pc.createDataChannel('pointer', { ordered: false, maxRetransmits: 0 })
    const video = pc.addTransceiver('video', { direction: 'recvonly' })
    pc.addTransceiver('audio', { direction: 'recvonly' })
    this.preferHardwareVideo(video)
    const tracks = new MediaStream()
    pc.ontrack = ({ track, receiver }) => {
      if ('jitterBufferTarget' in receiver) receiver.jitterBufferTarget = 0
      tracks.addTrack(track)
      this.emit('video', tracks)
    }
    this.stream = tracks

    try {
      await pc.setLocalDescription(await pc.createOffer())
      const offer = { sid: randomId(), device: await deviceName(), pair: this.ticket }
      const answer = await this.signal(pc, computer, offer)
      if (attempt !== this.attempt) return
      if (!answer.ok) return this.refused(answer.reason)
      await pc.setRemoteDescription({ type: 'answer', sdp: answer.sdp })
      await this.opened(control)
      if (attempt !== this.attempt) return
      this.ticket = undefined
      this.computer = { key: computer.key, name: answer.name, hosts: answer.hosts, port: answer.port, ice: answer.ice }
      await saveComputer(this.computer)
      await this.begin(pc, control, pointer)
    } catch (error) {
      if (attempt !== this.attempt) return
      this.lost(error instanceof Error ? error.message : String(error))
    }
  }

  stream = new MediaStream()

  private preferHardwareVideo(transceiver: RTCRtpTransceiver) {
    const codecs = RTCRtpReceiver.getCapabilities?.('video')?.codecs ?? []
    const isH264 = (c: { mimeType: string }) => c.mimeType.toLowerCase() === 'video/h264'
    const ordered = [...codecs.filter(isH264), ...codecs.filter((c) => !isH264(c))]
    if (ordered.length) transceiver.setCodecPreferences?.(ordered)
  }

  private refused(reason: Extract<Answer, { ok: false }>['reason']) {
    this.drop()
    if (reason === 'busy') return this.lost('Bilgisayar meşgul, yeniden deneniyor.')
    this.ticket = undefined
    this.become('rejected', reason === 'expired' ? 'Kodun süresi dolmuş. Bilgisayardaki yeni kodu tara.' : 'Bu telefon bilgisayardan kaldırılmış. Yeniden eşle.')
  }

  private lost(problem: string) {
    this.drop()
    this.become('offline', problem)
    const delay = RETRY[Math.min(this.tries++, RETRY.length - 1)]!
    this.retryTimer = setTimeout(() => {
      if (document.visibilityState === 'visible') void this.connect()
    }, delay)
  }

  private drop() {
    this.attempt++
    clearTimeout(this.retryTimer)
    clearInterval(this.pingTimer)
    if (this.pc) {
      this.pc.onconnectionstatechange = null
      this.pc.close()
    }
    this.pc = this.control = this.pointer = undefined
    for (const pending of this.calls.values()) {
      clearTimeout(pending.timer)
      pending.reject(new Error('Bağlantı koptu.'))
    }
    this.calls.clear()
  }

  private async signal(pc: RTCPeerConnection, computer: Computer, base: Omit<Offer, 'sdp'>): Promise<Answer> {
    const hostKey = fromBase64Url(computer.key)
    const closers: (() => void)[] = []
    const seal = (sdp: string) => sealRequest(this.identity, hostKey, utf8(JSON.stringify({ ...base, sdp })), PROLOGUE)
    const open = (request: ReturnType<typeof seal>, reply: Uint8Array) => JSON.parse(text(request.finish(reply))) as Answer

    const viaLan = async (host: string): Promise<Answer> => {
      const request = seal(await gathered(pc, LAN_GATHER))
      return new Promise((resolve, reject) => {
        const socket = new WebSocket(`ws://${host}:${computer.port}${SIGNAL_PATH}`)
        socket.binaryType = 'arraybuffer'
        closers.push(() => socket.close())
        socket.onopen = () => socket.send(request.message)
        socket.onerror = socket.onclose = () => reject(new Error('lan'))
        socket.onmessage = ({ data }) => {
          try {
            resolve(open(request, new Uint8Array(data as ArrayBuffer)))
          } catch (error) {
            reject(error)
          }
        }
      })
    }

    const viaBroker = async (url: string): Promise<Answer> => {
      const request = seal(await gathered(pc))
      const replyId = randomBytes(16)
      return new Promise((resolve, reject) => {
        const link = new MqttLink(url, replyTopic(toBase64Url(replyId)), {
          onReady: () => link.publish(inboxTopic(computer.key), concat(replyId, request.message)),
          onClose: () => reject(new Error('broker')),
          onMessage: (_topic, payload) => {
            try {
              resolve(open(request, payload))
            } catch {
              return
            }
          },
        })
        closers.push(() => link.close())
      })
    }

    const expired = new Promise<never>((_, reject) => {
      const timer = setTimeout(() => reject(new Error('Bilgisayara ulaşılamıyor. Açık ve internete bağlı olduğundan emin ol.')), SIGNAL_LIMIT)
      closers.push(() => clearTimeout(timer))
    })
    const paths = [...computer.hosts.map(viaLan), ...brokers.map(viaBroker)]
    const first = Promise.any(paths).catch(() => {
      throw new Error('Bilgisayara ulaşılamıyor. Lövye’nin bilgisayarda açık olduğundan emin ol.')
    })
    try {
      return await Promise.race([first, expired])
    } finally {
      closers.forEach((close) => close())
    }
  }

  private opened(channel: RTCDataChannel): Promise<void> {
    if (channel.readyState === 'open') return Promise.resolve()
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('İki ağ arasında doğrudan yol açılamadı. Kılavuzdaki “Zor ağlar” bölümüne bak.')), OPEN_LIMIT)
      channel.onopen = () => {
        clearTimeout(timer)
        resolve()
      }
    })
  }

  private async begin(pc: RTCPeerConnection, control: RTCDataChannel, pointer: RTCDataChannel) {
    this.control = control
    this.pointer = pointer
    this.tries = 0
    control.onmessage = ({ data }) => this.receive(JSON.parse(data as string) as ToDevice)
    control.onclose = () => this.pc === pc && this.lost('Bağlantı koptu, yeniden bağlanılıyor.')
    pc.onconnectionstatechange = () => {
      if (pc.connectionState === 'failed') this.lost('Bağlantı koptu, yeniden bağlanılıyor.')
    }
    this.route = await this.findRoute(pc)
    this.lastPong = performance.now()
    this.ping()
    this.pingTimer = setInterval(() => {
      if (performance.now() - this.lastPong > PING_LOST) this.lost('Bilgisayar yanıt vermiyor.')
      else this.ping()
    }, PING_EVERY)
    this.call('design.get').then((design) => this.receiveDesign(design), () => undefined)
    this.become('online')
  }

  private async findRoute(pc: RTCPeerConnection): Promise<Route> {
    const stats = await pc.getStats()
    for (const report of stats.values()) {
      if (report.type !== 'candidate-pair' || !report.nominated || report.state !== 'succeeded') continue
      const remote = stats.get(report.remoteCandidateId)
      const address: string = remote?.address ?? remote?.ip ?? ''
      if (remote?.candidateType === 'relay') return 'internet'
      return remote?.candidateType === 'host' || isLocalAddress(address) ? 'local' : 'internet'
    }
    return 'local'
  }

  private send(message: ToHost) {
    if (this.control?.readyState === 'open') this.control.send(JSON.stringify(message))
  }

  private ping() {
    this.send({ t: 'ping', at: performance.now() })
  }

  private receive(message: ToDevice) {
    if (message.t === 'pong') {
      this.lastPong = performance.now()
      this.latency = Math.round(this.lastPong - message.at)
      this.emit('latency', this.latency)
    } else if (message.t === 'output') this.emit('output', message)
    else if (message.t === 'exit') this.emit('exit', message)
    else if (message.t === 'league') this.emit('league', message.league)
    else if (message.t === 'design') this.receiveDesign(message.design)
    else {
      const pending = this.calls.get(message.id)
      if (!pending) return
      this.calls.delete(message.id)
      clearTimeout(pending.timer)
      if (message.t === 'done') pending.resolve(message.r)
      else pending.reject(new Error(message.e))
    }
  }

  call<K extends Operation>(op: K, ...rest: Args<K> extends void ? [] : [Args<K>]): Promise<Result<K>> {
    if (this.control?.readyState !== 'open') return Promise.reject(new Error('Bilgisayara bağlı değil.'))
    const id = this.nextCall++
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.calls.delete(id)
        reject(new Error('Bilgisayar zamanında yanıt vermedi.'))
      }, CALL_LIMIT)
      this.calls.set(id, { resolve: resolve as (value: unknown) => void, reject, timer })
      this.send({ t: 'call', id, op, a: rest[0] })
    })
  }

  input(message: Input) {
    this.flushMovement()
    this.send(message)
  }

  move(dx: number, dy: number) {
    this.movement.x += dx
    this.movement.y += dy
    if (this.movement.queued) return
    this.movement.queued = true
    requestAnimationFrame(() => {
      this.movement.queued = false
      this.flushMovement()
    })
  }

  private flushMovement() {
    const x = Math.trunc(this.movement.x)
    const y = Math.trunc(this.movement.y)
    if (x === 0 && y === 0) return
    this.movement.x -= x
    this.movement.y -= y
    this.sendPointer(POINTER_MOVE, x, y)
  }

  place(x: number, y: number) {
    const clamp = (v: number) => Math.round(Math.min(1, Math.max(0, v)) * 65535)
    this.sendPointer(POINTER_PLACE, clamp(x), clamp(y))
  }

  private sendPointer(kind: number, x: number, y: number) {
    if (this.pointer?.readyState !== 'open') return
    const view = new DataView(new ArrayBuffer(5))
    view.setUint8(0, kind)
    if (kind === POINTER_MOVE) {
      view.setInt16(1, Math.max(-32768, Math.min(32767, x)))
      view.setInt16(3, Math.max(-32768, Math.min(32767, y)))
    } else {
      view.setUint16(1, x)
      view.setUint16(3, y)
    }
    this.pointer.send(view.buffer)
  }

  async download(path: string, onProgress: (ratio: number) => void): Promise<void> {
    const channel = this.fileChannel({ op: 'get', path })
    let saver: Awaited<ReturnType<typeof saveFile>> | undefined
    let total = 0
    let received = 0
    let chain = Promise.resolve()
    try {
      await new Promise<void>((resolve, reject) => {
        channel.onclose = () => reject(new Error('Aktarım yarıda kesildi.'))
        channel.onmessage = ({ data }) => {
          chain = chain.then(async () => {
            if (typeof data !== 'string') {
              await saver!.add(data as ArrayBuffer)
              received += (data as ArrayBuffer).byteLength
              onProgress(total ? received / total : 1)
              return
            }
            const note = JSON.parse(data) as FileNote
            if ('error' in note) throw new Error(note.error)
            if ('size' in note) {
              total = note.size
              saver = await saveFile(note.name)
            } else if (received === total) resolve()
            else throw new Error('Dosya eksik geldi.')
          })
          chain.catch(reject)
        }
      })
    } catch (error) {
      await saver?.cancel()
      throw error
    } finally {
      channel.onclose = null
      channel.close()
    }
    await saver?.done()
  }

  async upload(dir: string, file: File, onProgress: (ratio: number) => void): Promise<void> {
    const channel = this.fileChannel({ op: 'put', dir, name: file.name, size: file.size })
    let fail: (error: Error) => void = () => undefined
    const stored = new Promise<void>((resolve, reject) => {
      fail = reject
      channel.onclose = () => reject(new Error('Aktarım yarıda kesildi.'))
      channel.onmessage = ({ data }) => {
        const note = JSON.parse(data as string) as FileNote
        if ('error' in note) reject(new Error(note.error))
        else resolve()
      }
    })
    const sending = async () => {
      await this.opened(channel)
      for (let at = 0; at < file.size; at += FILE_CHUNK) {
        await drained(channel)
        channel.send(await file.slice(at, at + FILE_CHUNK).arrayBuffer())
        onProgress((at + FILE_CHUNK) / file.size)
      }
      channel.send(JSON.stringify({ done: true } satisfies FileNote))
    }
    sending().catch(fail)
    try {
      await stored
    } finally {
      channel.onclose = null
      channel.close()
    }
  }

  private fileChannel(label: FileLabel): RTCDataChannel {
    if (!this.pc || this.state !== 'online') throw new Error('Bilgisayara bağlı değil.')
    const channel = this.pc.createDataChannel(JSON.stringify(label))
    channel.binaryType = 'arraybuffer'
    return channel
  }
}
