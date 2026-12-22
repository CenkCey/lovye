import http from 'node:http'
import https from 'node:https'
import { readFile } from 'node:fs/promises'
import type { League, ReadyResponse } from '@lovye/shared'

const PHASE = '/lol-gameflow/v1/gameflow-phase'
const READY = '/lol-matchmaking/v1/ready-check'
const READY_SECONDS = 12
const LOCKFILE = 'C:\\Riot Games\\League of Legends\\lockfile'
const RESPONSES: ReadyResponse[] = ['None', 'Accepted', 'Declined']

interface Client {
  secure: boolean
  port: number
  token: string
}

export function clientFromCommand(command: string): Client | null {
  const port = /--app-port=["]?(\d+)/.exec(command)?.[1]
  const token = /--remoting-auth-token=["]?([\w-]+)/.exec(command)?.[1]
  return port && token ? { secure: true, port: Number(port), token } : null
}

export function clientFromLockfile(content: string): Client | null {
  const [, , port, token, protocol] = content.trim().split(':')
  return port && /^\d+$/.test(port) && token ? { secure: protocol !== 'http', port: Number(port), token } : null
}

const agent = new https.Agent({ rejectUnauthorized: false, keepAlive: true })

function request(client: Client, method: string, path: string): Promise<{ status: number; body: unknown }> {
  const options = { host: '127.0.0.1', port: client.port, path, method, auth: `riot:${client.token}`, timeout: 3000, headers: { Accept: 'application/json' } }
  return new Promise((resolve, reject) => {
    const handle = (response: http.IncomingMessage) => {
      const chunks: Buffer[] = []
      response.on('data', (chunk: Buffer) => chunks.push(chunk))
      response.on('end', () => {
        const raw = Buffer.concat(chunks).toString()
        try {
          resolve({ status: response.statusCode ?? 0, body: raw ? JSON.parse(raw) : null })
        } catch (error) {
          reject(error)
        }
      })
    }
    const call = client.secure ? https.request({ ...options, agent }, handle) : http.request(options, handle)
    call.on('timeout', () => call.destroy(new Error('timeout')))
    call.on('error', reject)
    call.end()
  })
}

const signature = (league: League | null) => (league ? `${league.phase}|${league.check?.id ?? ''}|${league.check?.response ?? ''}` : '')

export class LeagueWatch {
  current: League | null = null
  private client: Client | null = null
  private check: { id: string; elapsed: number } | null = null
  private timer?: ReturnType<typeof setTimeout>
  private watching = false
  private command: () => Promise<string | null>
  private onTick: (league: League | null, changed: boolean) => void

  constructor(command: () => Promise<string | null>, onTick: (league: League | null, changed: boolean) => void) {
    this.command = command
    this.onTick = onTick
  }

  watch(on: boolean) {
    if (on === this.watching) return
    this.watching = on
    if (on) void this.loop()
    else clearTimeout(this.timer)
  }

  async answer(id: string, accept: boolean): Promise<void> {
    await this.tick()
    if (!this.client || this.check?.id !== id) throw new Error('Bu maç artık geçerli değil.')
    const { status } = await request(this.client, 'POST', `${READY}/${accept ? 'accept' : 'decline'}`)
    await this.tick()
    if (status >= 400) throw new Error('League yanıtı kabul etmedi.')
  }

  async tick(): Promise<void> {
    const before = signature(this.current)
    try {
      this.current = await this.read()
    } catch {
      this.client = null
      this.check = null
      this.current = null
    }
    this.onTick(this.current, signature(this.current) !== before)
  }

  private async loop() {
    await this.tick()
    if (!this.watching) return
    const wait = !this.client ? 5000 : this.current?.check ? 1000 : 2000
    this.timer = setTimeout(() => void this.loop(), wait)
  }

  private async find(): Promise<Client | null> {
    if (process.env.LOVYE_LEAGUE) return clientFromLockfile(process.env.LOVYE_LEAGUE)
    const command = await this.command()
    if (command === null) return null
    return clientFromCommand(command) ?? clientFromLockfile(await readFile(LOCKFILE, 'utf8').catch(() => ''))
  }

  private async read(): Promise<League | null> {
    this.client ??= await this.find()
    if (!this.client) return null
    const flow = await request(this.client, 'GET', PHASE)
    const phase = flow.status === 200 && typeof flow.body === 'string' ? flow.body : 'None'
    if (phase !== 'ReadyCheck') {
      this.check = null
      return { phase, check: null }
    }
    const { status, body } = await request(this.client, 'GET', READY)
    const ready = body as { timer?: number; playerResponse?: ReadyResponse } | null
    if (status !== 200 || typeof ready?.timer !== 'number') return { phase, check: null }
    if (!this.check || ready.timer < this.check.elapsed) this.check = { id: `mac-${Date.now()}`, elapsed: ready.timer }
    else this.check.elapsed = ready.timer
    const response = RESPONSES.find((r) => r === ready.playerResponse) ?? 'None'
    return { phase, check: { id: this.check.id, secondsLeft: Math.max(0, Math.round(READY_SECONDS - ready.timer)), response } }
  }
}
