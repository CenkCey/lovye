import { hostname, networkInterfaces } from 'node:os'
import { WebSocketServer } from 'ws'
import { SIGNAL_PATH } from '@lovye/shared'

const VIRTUAL = /vethernet|virtualbox|vmware|hyper-v|wsl|loopback|docker/i
const MAX_REQUEST = 64 * 1024
const PER_MINUTE = 30

export function localHosts(): string[] {
  const real: string[] = []
  const virtual: string[] = []
  for (const [name, addresses] of Object.entries(networkInterfaces())) {
    for (const address of addresses ?? []) {
      if (address.family !== 'IPv4' || address.internal || address.address.startsWith('169.254.')) continue
      if (VIRTUAL.test(name)) virtual.push(address.address)
      else real.push(address.address)
    }
  }
  const name = `${hostname().replace(/\.local$/i, '')}.local`
  return [...real, name, ...virtual].slice(0, 6)
}

export function listen(port: number, answer: (request: Uint8Array) => Promise<Uint8Array | null>): Promise<WebSocketServer> {
  const recent = new Map<string, number>()
  setInterval(() => recent.clear(), 60_000).unref()

  return new Promise((resolve, reject) => {
    const server = new WebSocketServer({ port, path: SIGNAL_PATH, maxPayload: MAX_REQUEST })
    server.once('error', reject)
    server.once('listening', () => resolve(server))
    server.on('connection', (socket, request) => {
      const from = request.socket.remoteAddress ?? ''
      const count = (recent.get(from) ?? 0) + 1
      recent.set(from, count)
      if (count > PER_MINUTE) return socket.close(1013)
      const timer = setTimeout(() => socket.terminate(), 10_000)
      socket.on('error', () => socket.terminate())
      socket.on('close', () => clearTimeout(timer))
      socket.once('message', async (data) => {
        const reply = await answer(new Uint8Array(data as Buffer)).catch(() => null)
        if (reply) socket.send(reply, () => socket.close())
        else socket.close(1008)
      })
    })
  })
}
