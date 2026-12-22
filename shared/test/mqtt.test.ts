import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import test from 'node:test'
import { Aedes } from 'aedes'
import { WebSocketServer, createWebSocketStream } from 'ws'
import { MqttLink, randomBytes } from '../src/index.ts'

test('two links exchange a large message through a real broker', async () => {
  const broker = await Aedes.createBroker()
  const http = createServer()
  const sockets = new WebSocketServer({ server: http })
  sockets.on('connection', (socket, request) => broker.handle(createWebSocketStream(socket), request))
  await new Promise<void>((done) => http.listen(0, '127.0.0.1', done))
  const url = `ws://127.0.0.1:${(http.address() as AddressInfo).port}`

  const sent = randomBytes(9000)
  const links: MqttLink[] = []
  const received = await new Promise<Uint8Array>((resolve) => {
    links.push(
      new MqttLink(url, 'lovye/a', {
        onMessage: (_topic, payload) => resolve(payload),
        onReady: () => {
          const sender = new MqttLink(url, 'lovye/b', { onMessage() {}, onReady: () => sender.publish('lovye/a', sent) })
          links.push(sender)
        },
      }),
    )
  })
  assert.deepEqual(received, sent)
  for (const link of links) link.close()
  for (const client of sockets.clients) client.terminate()
  http.close()
  broker.close()
})
