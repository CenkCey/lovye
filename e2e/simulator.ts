import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { _electron } from 'playwright'

const BUNDLE = 'dev.cenkcey.lovye'
const root = join(import.meta.dirname, '..')
const shots = join(root, 'e2e', 'shots')
const app = process.argv[2]
if (!app) throw new Error('Usage: node e2e/simulator.ts <path to Lovye.app>')
mkdirSync(shots, { recursive: true })

const simctl = (...args: string[]) => execFileSync('xcrun', ['simctl', ...args], { encoding: 'utf8' })
const pause = (ms: number) => new Promise((done) => setTimeout(done, ms))
const shot = (name: string) => simctl('io', 'booted', 'screenshot', join(shots, `${name}.png`))

simctl('install', 'booted', app)
simctl('launch', 'booted', BUNDLE)
await pause(8000)
shot('ios-unpaired')
simctl('terminate', 'booted', BUNDLE)

const host = await _electron.launch({
  args: [join(root, 'desktop')],
  env: { ...(process.env as Record<string, string>), LOVYE_DATA: mkdtempSync(join(tmpdir(), 'lovye-')), LOVYE_BROKERS: 'ws://127.0.0.1:9' },
})
let panel = host.windows().find((w) => w.url().includes('panel.html'))
while (!panel) {
  await pause(200)
  panel = host.windows().find((w) => w.url().includes('panel.html'))
}
type Seen = { link: string; devices: { name: string; connected: boolean }[] }
const read = () => panel.evaluate(() => (window as unknown as { seen?: Seen }).seen)
await panel.evaluate(() => {
  const w = window as unknown as { panel: { onState(f: (s: Seen) => void): void; ready(): void }; seen: Seen }
  w.panel.onState((s) => (w.seen = s))
  w.panel.ready()
})
while (!(await read())) await pause(100)

simctl('launch', 'booted', BUNDLE, '-pairLink', (await read())!.link)
let connected = false
for (let i = 0; i < 240 && !connected; i++) {
  await pause(500)
  connected = (await read())!.devices.some((d) => d.connected)
}
await pause(2500)
shot('ios-paired')
if (!connected) {
  console.log(simctl('spawn', 'booted', 'log', 'show', '--last', '4m', '--style', 'compact', '--predicate', 'subsystem == "dev.cenkcey.lovye" OR (process == "Lovye" AND messageType >= error)').slice(-9000))
  throw new Error('the iOS app did not connect')
}
console.log(`✓ the iOS app paired and connected as ${(await read())!.devices[0]!.name}`)

simctl('terminate', 'booted', BUNDLE)
for (let i = 0; i < 60 && connected; i++) {
  await pause(500)
  connected = (await read())!.devices.some((d) => d.connected)
}
simctl('launch', 'booted', BUNDLE)
for (let i = 0; i < 240 && !connected; i++) {
  await pause(500)
  connected = (await read())!.devices.some((d) => d.connected)
}
if (!connected) throw new Error('the iOS app did not reconnect from its keychain')
console.log('✓ the iOS app reconnected after a restart without pairing again')
await host.evaluate(({ app: electron }) => electron.exit(0)).catch(() => undefined)
process.exit(0)
