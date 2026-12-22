import {
  MqttLink,
  PROLOGUE,
  REPLY_ID_BYTES,
  inboxTopic,
  keyPairFrom,
  openRequest,
  replyTopic,
  text,
  toBase64Url,
  utf8,
  type Answer,
  type KeyPair,
  type Offer,
} from '@lovye/shared'
import type { EngineBridge, EngineConfig } from '../types.ts'
import { Session } from './session.ts'

declare global {
  interface Window {
    bridge: EngineBridge
  }
}

const MAX_WAITING = 8
const ANSWER_MEMORY = 60_000
const RETRY_MIN = 2000
const RETRY_MAX = 60_000

const { bridge } = window
const sessions = new Set<Session>()
const answers = new Map<string, Promise<Answer>>()
let config: EngineConfig
let keys: KeyPair
let links: { close(): void }[] = []
let online = 0

function report() {
  for (const session of sessions) if (session.isClosed) sessions.delete(session)
  const connected = [...sessions].filter((s) => s.connected).map((s) => s.key)
  const watching = [...sessions].filter((s) => s.connected && s.visible).length
  bridge.status({ online, connected, watching })
}

async function decide(offer: Offer, key: string): Promise<Answer> {
  const waiting = [...sessions].filter((s) => !s.connected).length
  if (waiting >= MAX_WAITING) return { ok: false, reason: 'busy' }
  const admission = await bridge.admit(key, offer.device, offer.pair)
  if (!admission.ok) return admission
  const session = new Session(key, config.ice, bridge, report)
  sessions.add(session)
  const sdp = await session.accept(offer.sdp)
  return { ok: true, sdp, name: config.name, hosts: config.hosts, port: config.port, ice: config.ice }
}

async function answer(message: Uint8Array): Promise<Uint8Array | null> {
  try {
    const request = openRequest(keys, message, PROLOGUE)
    const offer = JSON.parse(text(request.payload)) as Offer
    const key = toBase64Url(request.devicePublic)
    const id = `${key}/${offer.sid}`
    let decision = answers.get(id)
    if (!decision) {
      decision = decide(offer, key)
      answers.set(id, decision)
      setTimeout(() => answers.delete(id), ANSWER_MEMORY)
    }
    return request.reply(utf8(JSON.stringify(await decision)))
  } catch {
    return null
  }
}

function stayOnline(url: string) {
  let link: MqttLink | undefined
  let timer: ReturnType<typeof setTimeout>
  let retry = RETRY_MIN
  let isUp = false
  let stopped = false

  const setUp = (up: boolean) => {
    if (up === isUp) return
    isUp = up
    online += up ? 1 : -1
    report()
  }
  const connect = () => {
    link = new MqttLink(url, inboxTopic(toBase64Url(keys.public)), {
      onReady: () => {
        retry = RETRY_MIN
        setUp(true)
      },
      onMessage: async (_topic, payload) => {
        const reply = await answer(payload.slice(REPLY_ID_BYTES))
        if (reply) link?.publish(replyTopic(toBase64Url(payload.slice(0, REPLY_ID_BYTES))), reply)
      },
      onClose: () => {
        setUp(false)
        if (stopped) return
        timer = setTimeout(connect, retry)
        retry = Math.min(RETRY_MAX, retry * 2)
      },
    })
  }
  connect()

  return {
    close() {
      stopped = true
      clearTimeout(timer)
      link?.close()
      setUp(false)
    },
  }
}

async function load() {
  for (const link of links) link.close()
  config = await bridge.config()
  keys = keyPairFrom(config.secret)
  links = config.brokers.map(stayOnline)
  report()
}

bridge.onRequest(async (id, request) => bridge.answer(id, await answer(request)))
bridge.onOutput((id, data) => sessions.forEach((s) => s.output(id, data)))
bridge.onExit((id) => sessions.forEach((s) => s.exit(id)))
bridge.onEvent((event) => sessions.forEach((s) => s.send(event)))
bridge.onRevoke((key) => [...sessions].filter((s) => s.key === key).forEach((s) => s.close()))
bridge.onReload(load)
void load()
