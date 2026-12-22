import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import test from 'node:test'
import { LeagueWatch, clientFromCommand, clientFromLockfile } from '../src/main/league.ts'

test('the client address is read from the command line or the lockfile', () => {
  assert.deepEqual(clientFromCommand('LeagueClientUx.exe "--app-port=5123" "--remoting-auth-token=ab-C_1"'), { secure: true, port: 5123, token: 'ab-C_1' })
  assert.equal(clientFromCommand('LeagueClientUx.exe'), null)
  assert.deepEqual(clientFromLockfile('LeagueClient:12:5123:tok:https'), { secure: true, port: 5123, token: 'tok' })
  assert.equal(clientFromLockfile(''), null)
})

test('a match can be accepted once and an old one is refused', async () => {
  let phase = 'ReadyCheck'
  let playerResponse = 'None'
  const posts: string[] = []
  const server = createServer((request, response) => {
    assert.equal(request.headers.authorization, `Basic ${Buffer.from('riot:tok').toString('base64')}`)
    if (request.method === 'POST') {
      posts.push(request.url!)
      playerResponse = 'Accepted'
      return response.writeHead(204).end()
    }
    response.end(JSON.stringify(request.url!.includes('gameflow') ? phase : { timer: 2, playerResponse }))
  })
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done))
  process.env.LOVYE_LEAGUE = `c:1:${(server.address() as AddressInfo).port}:tok:http`
  const watch = new LeagueWatch(async () => null, () => undefined)
  await watch.tick()
  const { id, secondsLeft } = watch.current!.check!
  assert.equal(secondsLeft, 10)
  await watch.answer(id, true)
  assert.deepEqual(posts, ['/lol-matchmaking/v1/ready-check/accept'])
  assert.equal(watch.current!.check!.response, 'Accepted')
  phase = 'ChampSelect'
  await assert.rejects(watch.answer(id, true))
  delete process.env.LOVYE_LEAGUE
  server.closeAllConnections()
  server.close()
})
