import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { _electron } from 'playwright'

const BUNDLE = 'dev.cenkcey.lovye'
const root = join(import.meta.dirname, '..')
const shots = join(root, 'e2e', 'shots')
const app = process.argv[2]
if (!app) throw new Error('Usage: node e2e/android.ts <path to the APK>')
mkdirSync(shots, { recursive: true })

const adb = (...args: string[]) => execFileSync('adb', args, { encoding: 'utf8', maxBuffer: 1e8 })
const pause = (ms: number) => new Promise((done) => setTimeout(done, ms))
const shot = (name: string) => writeFileSync(join(shots, `${name}.png`), execFileSync('adb', ['exec-out', 'screencap', '-p'], { maxBuffer: 1e8 }))
const launch = () => adb('shell', 'monkey', '-p', BUNDLE, '-c', 'android.intent.category.LAUNCHER', '1')

adb('shell', 'settings', 'put', 'global', 'hide_error_dialogs', '1')
adb('shell', 'settings', 'put', 'secure', 'immersive_mode_confirmations', 'confirmed')
adb('shell', 'wm', 'size', '540x1200')
adb('shell', 'wm', 'density', '210')
adb('install', '-r', app)
adb('shell', 'cmd', 'overlay', 'enable', 'com.android.internal.display.cutout.emulation.tall')
launch()
await pause(12_000)
shot('android-unpaired')

const host = await _electron.launch({
  args: [join(root, 'desktop'), ...(process.platform === 'linux' ? ['--no-sandbox'] : [])],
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

const waitFor = async (wanted: boolean, tries: number) => {
  for (let i = 0; i < tries; i++) {
    if ((await read())!.devices.some((d) => d.connected) === wanted) return true
    await pause(500)
  }
  return false
}
const checkFront = () => {
  if (!adb('shell', 'dumpsys', 'activity', 'activities').match(new RegExp(`topResumedActivity=.*${BUNDLE}`))) fail('the Android app is no longer in front')
}
const fail = (message: string): never => {
  shot('android-failed')
  writeFileSync(join(shots, 'android-log.txt'), adb('logcat', '-d', '-b', 'all').slice(-4_000_000))
  console.log(adb('logcat', '-d', '-s', 'Lovye:*', 'chromium:*', 'AndroidRuntime:*', 'DEBUG:*').slice(-9000))
  throw new Error(message)
}

adb('shell', `am start -a android.intent.action.VIEW -d '${(await read())!.link}' ${BUNDLE}`)
if (!(await waitFor(true, 240))) fail('the Android app did not connect')
await pause(5000)
shot('android-paired')
console.log(`✓ the Android app paired and connected as ${(await read())!.devices[0]!.name}`)

adb('shell', 'am', 'force-stop', BUNDLE)
if (!(await waitFor(false, 120))) fail('the PC did not notice that the app closed')
launch()
if (!(await waitFor(true, 240))) fail('the Android app did not reconnect from its key store')
await pause(12_000)
shot('android-returned')
checkFront()
console.log('✓ the Android app reconnected after a restart without pairing again')

const [width, height] = adb('shell', 'wm', 'size').match(/(\d+)x(\d+)\s*$/)!.slice(1).map(Number).sort((a, b) => b - a) as [number, number]
const steps = 9
const density = Number(adb('shell', 'wm', 'density').match(/(\d+)\s*$/)![1]) / 160
const top = 28 * density
const cell = (height - 56 * density) / steps
const pick = async (index: number, name: string) => {
  adb('shell', 'input', 'tap', String(Math.round(width - 31 * density)), String(Math.round(top + cell * (index + 0.5))))
  await pause(8000)
  shot(name)
  checkFront()
}
await pick(1, 'android-surface')
await pick(3, 'android-terminal')
const tap = (x: number, y: number) => adb('shell', 'input', 'tap', String(Math.round(x * density)), String(Math.round(y * density)))
tap(95, height / density - 27)
await pause(4000)
if (!adb('shell', 'dumpsys', 'input_method').includes('mInputShown=true')) fail('the Android keyboard did not open')
adb('shell', 'input', 'text', 'ls')
await pause(6000)
shot('android-typing')
checkFront()
adb('shell', 'input', 'keyevent', '4')
await pause(2500)
await pick(4, 'android-screen')
writeFileSync(join(shots, 'android-log.txt'), adb('logcat', '-d').slice(-2_000_000))
console.log('✓ the surface, terminal, keyboard and live screen open on Android')
await host.evaluate(({ app: electron }) => electron.exit(0)).catch(() => undefined)
process.exit(0)
