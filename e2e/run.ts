import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { homedir, tmpdir } from 'node:os'
import { join } from 'node:path'
import { Aedes } from 'aedes'
import { _electron, chromium, webkit, type ElectronApplication, type Page } from 'playwright'
import { build, preview } from 'vite'
import { WebSocketServer, createWebSocketStream } from 'ws'
import { decodeTicket, encodeTicket } from '../shared/src/index.ts'

const isWindows = process.platform === 'win32'
const isLinux = process.platform === 'linux'
const isWebKit = process.env.E2E_BROWSER === 'webkit'
const root = join(import.meta.dirname, '..')
const shots = join(root, 'e2e', 'shots')
const data = mkdtempSync(join(tmpdir(), 'lovye-e2e-'))
const work = mkdtempSync(join(homedir(), 'lovye-e2e-'))
rmSync(shots, { recursive: true, force: true })
mkdirSync(shots, { recursive: true })

let passed = 0
async function step(name: string, run: () => Promise<void>) {
  const from = performance.now()
  try {
    await run()
  } catch (error) {
    await phone?.screenshot({ path: join(shots, 'failure.png') }).catch(() => undefined)
    console.error(`✗ ${name}`)
    throw error
  }
  passed++
  console.log(`✓ ${name} (${Math.round(performance.now() - from)} ms)`)
}

const league = { phase: 'None', response: 'None', posts: [] as string[] }
const leagueServer = createServer((request, response) => {
  if (request.method === 'POST') {
    league.posts.push(request.url!)
    league.response = 'Accepted'
    return response.writeHead(204).end()
  }
  response.end(JSON.stringify(request.url!.includes('gameflow') ? league.phase : { timer: 1, playerResponse: league.response }))
})
await new Promise<void>((done) => leagueServer.listen(0, '127.0.0.1', done))

const broker = await Aedes.createBroker()
const http = createServer()
new WebSocketServer({ server: http }).on('connection', (socket, request) => broker.handle(createWebSocketStream(socket), request))
await new Promise<void>((done) => http.listen(0, '127.0.0.1', done))
const brokerUrl = `ws://127.0.0.1:${(http.address() as AddressInfo).port}`

process.env.VITE_BROKERS = brokerUrl
await build({ root: join(root, 'mobile'), logLevel: 'error', build: { outDir: join(data, 'web'), emptyOutDir: true } })
const web = await preview({ root: join(root, 'mobile'), logLevel: 'error', build: { outDir: join(data, 'web') }, preview: { port: 0, host: '127.0.0.1' } })
const webUrl = web.resolvedUrls!.local[0]!

const host: ElectronApplication = await _electron.launch({
  executablePath: process.env.LOVYE_APP,
  args: [...(process.env.LOVYE_APP ? [] : [join(root, 'desktop')]), ...(isLinux ? ['--no-sandbox'] : [])],
  env: { LANG: 'C.UTF-8', ...(process.env as Record<string, string>), LOVYE_DATA: join(data, 'profile'), LOVYE_BROKERS: brokerUrl, LOVYE_LEAGUE: `test:1:${(leagueServer.address() as AddressInfo).port}:token:http` },
})
host.process().stderr?.on('data', (chunk) => process.env.VERBOSE && process.stderr.write(chunk))

const findWindow = async (name: string): Promise<Page> => {
  for (let i = 0; i < 100; i++) {
    const found = host.windows().find((w) => w.url().includes(name))
    if (found) return found
    await new Promise((done) => setTimeout(done, 200))
  }
  throw new Error(`${name} did not open`)
}
const panel = await findWindow('panel.html')
const ticket = async (): Promise<string> => {
  await panel.evaluate(() => {
    const w = window as unknown as { panel: { onState(f: (s: unknown) => void): void; ready(): void }; seen: unknown }
    w.panel.onState((s) => (w.seen = s))
    w.panel.ready()
  })
  await panel.waitForFunction(() => (window as unknown as { seen?: unknown }).seen)
  return panel.evaluate(() => (window as unknown as { seen: { link: string } }).seen.link)
}

const browser = isWebKit
  ? await webkit.launch()
  : await chromium.launch({
      channel: process.env.CHROME_PATH ? undefined : 'chrome',
      executablePath: process.env.CHROME_PATH,
      args: ['--disable-features=WebRtcHideLocalIpsWithMdns', ...(isLinux ? ['--no-sandbox'] : [])],
    })
const device = await browser.newContext({ viewport: { width: 852, height: 393 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true, acceptDownloads: true })
await device.addInitScript(() => {
  if ('devicePixelContentBoxSize' in ResizeObserverEntry.prototype) Reflect.deleteProperty(ResizeObserverEntry.prototype, 'devicePixelContentBoxSize')
})
const phone: Page = await device.newPage()
if (!isWebKit) await (await device.newCDPSession(phone)).send('Emulation.setSafeAreaInsetsOverride', { insets: { left: 59, right: 59, bottom: 21 } })
await device.addInitScript(() => document.addEventListener('DOMContentLoaded', () => (document.documentElement.dataset.island = 'left')))
phone.on('pageerror', (error) => console.error('page error:', error.message))
const prompts: string[] = []
phone.on('dialog', (dialog) => (prompts.length ? dialog.accept(prompts.shift()) : dialog.dismiss()))

const shot = (name: string) => phone.screenshot({ path: join(shots, `${name}.png`) })
const online = () => phone.waitForSelector('#app[data-state="online"]', { timeout: 30_000 })
const pairWith = async (link: string) => {
  await phone.waitForFunction(() => window.lovyeOpen)
  await phone.evaluate((code) => window.lovyeOpen!(code), link)
}
const say = (text: string) => phone.waitForSelector(`text=${text}`, { timeout: 15_000 })
const strip = (label: string) => phone.click(`.strip button:text-is("${label}")`)

const goTo = async (name: string) => {
  await phone.click(`.rail button[aria-label="${name}"]`)
  await phone.waitForSelector(`.stage[data-mode="${name}"]`)
  await phone.waitForTimeout(400)
}
const openView = (name: string) => panel.click(`#nav [data-view="${name}"]`)
const turnFlow = async (pixels: number) => {
  const box = (await phone.locator('.tube').boundingBox())!
  const x = box.x + box.width / 2
  const y = box.y + box.height / 2
  await phone.mouse.move(x, y)
  await phone.mouse.down()
  for (let i = 1; i <= 12; i++) await phone.mouse.move(x, y + (pixels * i) / 12)
  await phone.waitForTimeout(90)
  await phone.mouse.up()
}

try {
  await phone.goto(webUrl)
  await step('an unpaired phone asks for a code', async () => {
    await say('Bilgisayarını eşle')
    await shot('01-pair')
  })

  await panel.waitForTimeout(800)
  await panel.screenshot({ path: join(shots, 'panel-new.png') })

  await step('a forged ticket is refused', async () => {
    await pairWith(encodeTicket({ ...decodeTicket(await ticket())!, token: 'wrong' }))
    await say('Eşleme geçersiz')
  })

  const first = await ticket()
  await step('pairing over the local network after a failed first try', async () => {
    await phone.evaluate(() => {
      const real = window.WebSocket
      window.WebSocket = class {
        constructor() {
          throw new Error('offline')
        }
      } as unknown as typeof WebSocket
      setTimeout(() => (window.WebSocket = real), 1200)
    })
    await pairWith(first)
    await say('Bağlantı yok')
    await online()
    await phone.waitForSelector('.widget')
    await phone.waitForTimeout(Number(process.env.E2E_CHARTS ?? 4) * 1000)
    await shot('02-home')
    await phone.evaluate(() => (document.documentElement.dataset.island = 'right'))
    await shot('02-home-flipped')
    await phone.evaluate(() => (document.documentElement.dataset.island = 'left'))
    await phone.click('.dots button:nth-child(2)')
    await phone.waitForTimeout(isWindows ? 3000 : 900)
    await shot('02-home-media')
    await phone.click('.dots button:nth-child(1)')
  })

  await step('a design made on the computer appears on the phone', async () => {
    await openView('design')
    await panel.waitForSelector('.phone .widget')
    await panel.waitForTimeout(isWindows ? 3000 : 1500)
    await panel.evaluate(() => document.fonts.ready)
    await panel.screenshot({ path: join(shots, 'panel-design.png') })
    await panel.click('.pages button:text-is("Yeni sayfa")')
    await panel.click('.gallery button:has-text("Grafik")')
    await panel.click('.gallery button:has-text("Saat")')
    await panel.click('.gallery button:has-text("Pencereler")')
    const box = (await panel.locator('.phone .kind-chart').boundingBox())!
    await panel.mouse.move(box.x + 30, box.y + 30)
    await panel.mouse.down()
    await panel.mouse.move(box.x + 30, box.y + 30 + box.height, { steps: 8 })
    await panel.mouse.up()
    const handle = (await panel.locator('.phone .chosen .handle').boundingBox())!
    await panel.mouse.move(handle.x + 12, handle.y + 12)
    await panel.mouse.down()
    await panel.mouse.move(handle.x + 12 + box.width / 3, handle.y + 12, { steps: 6 })
    await panel.mouse.up()
    await panel.screenshot({ path: join(shots, 'panel-editing.png') })
    await phone.click('.dots button:nth-child(3)')
    await phone.waitForSelector('.kind-chart[data-size="4x2"]')
    await phone.waitForSelector('.kind-windows')
    await phone.waitForTimeout(2500)
    await shot('02-home-custom')
    await panel.click('.back')
    await panel.click('.themes button:text-is("Nane")')
    await phone.waitForFunction(() => document.documentElement.style.getPropertyValue('--line') === '#2b8f77')
    await shot('02-home-theme')
    await panel.click('.themes button:text-is("Sabah")')
    await phone.waitForFunction(() => document.documentElement.style.getPropertyValue('--line') === '#4a78d8')
    await openView('pair')
  })

  await step('keys can be added and removed on the phone', async () => {
    await strip('Düzenle')
    await strip('Tuş ekle')
    prompts.push('ctrl+shift+t', 'Sekmeyi geri aç')
    await strip('Kısayol')
    await phone.waitForSelector('.w-key:has-text("Sekmeyi geri aç")')
    await phone.waitForTimeout(300)
    await shot('02-home-edit')
    await strip('Kaldır')
    await phone.waitForSelector('.w-key:has-text("Sekmeyi geri aç")', { state: 'detached' })
    await strip('Tuş ekle')
    await strip('Uygulama')
    await phone.waitForSelector('.list button', { timeout: 30_000 })
    await phone.click('.list button')
    await phone.waitForSelector('.kind-key')
    await phone.waitForTimeout(isWindows ? 2500 : 300)
    await shot('02-home-app')
    await strip('Bitti')
  })

  await step('a League match can be accepted from the phone', async () => {
    league.phase = 'ReadyCheck'
    await phone.waitForSelector('.league:not([hidden])', { timeout: 10_000 })
    await phone.waitForTimeout(400)
    await shot('02-league')
    await phone.click('.accept')
    await say('Kabul edildi')
    assert.deepEqual(league.posts, ['/lol-matchmaking/v1/ready-check/accept'])
    league.phase = 'ChampSelect'
    await say('Maç başlıyor')
    await phone.waitForSelector('.league', { state: 'hidden' })
    league.phase = 'None'
  })

  await step('a used ticket cannot pair a second phone', async () => {
    const other = await browser.newContext({ viewport: { width: 852, height: 393 } })
    const page = await other.newPage()
    await page.goto(webUrl)
    await page.waitForSelector('text=Bilgisayarını eşle')
    await page.waitForFunction(() => window.lovyeOpen)
    await page.evaluate((code) => window.lovyeOpen!(code), first)
    await page.waitForSelector('text=Eşleme geçersiz')
    await other.close()
  })

  await step('the panel lists the phone as connected', async () => {
    await panel.waitForSelector('li.on')
    await panel.screenshot({ path: join(shots, 'panel-paired.png') })
  })

  await step('the surface moves the real cursor', async () => {
    await goTo('Yüzey')
    const cursor = () => host.evaluate(({ screen }) => screen.getCursorScreenPoint())
    const before = await cursor()
    const box = (await phone.locator('.pad').boundingBox())!
    await phone.mouse.move(box.x + 100, box.y + 100)
    await phone.mouse.down()
    for (let i = 1; i <= 20; i++) await phone.mouse.move(box.x + 100 + i * 6, box.y + 100 + i * 4)
    await shot('03-surface-touch')
    await phone.mouse.up()
    await phone.waitForTimeout(300)
    const after = await cursor()
    if (isWindows) assert.ok(Math.hypot(after.x - before.x, after.y - before.y) > 40, `${JSON.stringify(before)} -> ${JSON.stringify(after)}`)
  })

  await step('the terminal runs a command and shows Turkish text', async () => {
    await goTo('Terminal')
    await phone.waitForTimeout(isWindows ? 6000 : 1000)
    await strip('Yaz')
    await phone.keyboard.type(isWindows ? 'Set-Content $HOME\\lovye-kanit.txt ("şık" + 40 + 2) -Encoding utf8' : 'echo "şık$((40+2))" > ~/lovye-kanit.txt')
    await phone.keyboard.press('Enter')
    await phone.waitForTimeout(1500)
    await phone.keyboard.type(isWindows ? 'Get-Process | Sort-Object CPU -Descending | Select-Object -First 8' : 'ls -la /usr | head -12')
    await phone.keyboard.press('Enter')
    await phone.waitForTimeout(isWindows ? 3000 : 800)
    await shot('04-terminal-typing')
    const proof = readFileSync(join(homedir(), 'lovye-kanit.txt'), 'utf8')
    rmSync(join(homedir(), 'lovye-kanit.txt'))
    assert.equal(proof.replace('\ufeff', '').trim(), isWindows ? 'şık402' : 'şık42')
    await strip('Yaz')
    await phone.waitForTimeout(400)
    await shot('05-terminal')
  })

  await step('the screen arrives as live video', async () => {
    await goTo('Ekran')
    await phone.waitForFunction(() => (document.querySelector('video')?.videoWidth ?? 0) > 0, undefined, { timeout: 20_000 })
    await phone.waitForTimeout(3000)
    const video = await phone.evaluate(() => {
      const v = document.querySelector('video')!
      return { width: v.videoWidth, height: v.videoHeight, frames: v.getVideoPlaybackQuality().totalVideoFrames }
    })
    console.log('  video', JSON.stringify(video))
    assert.ok(video.frames > 0)
    await shot('06-screen')
    await strip('Görüntü al')
    await say('kaydedildi')
    await strip('Tam ekran')
    await phone.waitForTimeout(500)
    await shot('07-screen-wide')
    if (isWindows) {
      const box = (await phone.locator('.mirror').boundingBox())!
      await phone.mouse.click(box.x + box.width / 2, box.y + box.height / 2)
      await phone.waitForTimeout(300)
      const { cursor, size } = await host.evaluate(({ screen }) => ({ cursor: screen.getCursorScreenPoint(), size: screen.getPrimaryDisplay().bounds }))
      assert.ok(Math.abs(cursor.x - size.width / 2) < 6 && Math.abs(cursor.y - size.height / 2) < 6, JSON.stringify({ cursor, size }))
    }
    await strip('Küçült')
    await phone.waitForTimeout(300)
  })

  await step('open windows are listed', async () => {
    if (isWindows) await host.evaluate(({ shell }) => shell.openPath('C:\\Windows\\System32\\notepad.exe'))
    await goTo('Pencere')
    await phone.waitForSelector('.list button', { timeout: 15_000 })
    await phone.waitForTimeout(isWindows ? 4000 : 300)
    if (isWindows) await phone.waitForSelector('.list b:text-matches("notepad|not defteri", "i")')
    await phone.waitForTimeout(2600)
    await shot('08-windows')
  })

  if (isWindows)
    await step('typing on the phone reaches Notepad', async () => {
      await phone.click('.list button:has(b:text-matches("notepad|not defteri", "i"))')
      await phone.locator('.hub').click()
      await phone.waitForTimeout(1500)
      await goTo('Klavye')
      await phone.click('.typed')
      await phone.keyboard.type('Lövye ğüşiöç İI')
      await phone.waitForTimeout(500)
      await strip('Yaz')
      await phone.waitForTimeout(300)
      await phone.click('.cap:text-is("Tümünü seç")')
      await phone.click('.cap:text-is("Kes")')
      await phone.waitForTimeout(700)
      assert.equal(await host.evaluate(({ clipboard }) => clipboard.readText()), 'Lövye ğüşiöç İI')
    })
  await step('clipboard history and signature reach the computer', async () => {
    await host.evaluate(({ clipboard }) => clipboard.writeText('Pano denemesi'))
    await goTo('Klavye')
    await shot('09-keyboard')
    await strip('Pano')
    await phone.waitForSelector('.list button:has-text("Pano denemesi")')
    await strip('Klavyeye dön')
    await strip('İmza at')
    const box = (await phone.locator('.signature').boundingBox())!
    await phone.mouse.move(box.x + 60, box.y + 160)
    await phone.mouse.down()
    for (let i = 0; i < 60; i++) await phone.mouse.move(box.x + 60 + i * 5, box.y + 130 + Math.sin(i / 3) * (50 - i / 2))
    await phone.mouse.up()
    await shot('09-signature')
    await phone.locator('.hub').click()
    await say('İmza yapıştırıldı')
    const types = await host.evaluate(async ({ clipboard }) => (await clipboard.read()).flatMap((item) => [...item.types]))
    assert.ok(types.includes('image/png'), types.join())
  })

  await step('applications are listed', async () => {
    await goTo('Pencere')
    await strip('Uygulama başlat')
    await phone.waitForSelector('.list button', { timeout: 30_000 })
    await shot('10-apps')
  })

  await step('files travel both ways without a changed byte', async () => {
    const original = Buffer.from(Array.from({ length: 3_000_000 }, (_, i) => (i * 31 + (i >> 8)) & 255))
    writeFileSync(join(work, 'örnek dosya.bin'), original)
    await goTo('Dosya')
    await phone.click(`.list button:has-text("${work.split(/[\\/]/).at(-1)}")`)
    await phone.locator('.hub').click()
    await phone.waitForSelector('text=örnek dosya.bin')
    const saving = phone.waitForEvent('download')
    await phone.locator('.hub').click()
    assert.ok(readFileSync((await (await saving).path())!).equals(original))
    const choosing = phone.waitForEvent('filechooser')
    await strip('Telefondan gönder')
    await (await choosing).setFiles({ name: 'telefondan.bin', mimeType: 'application/octet-stream', buffer: original })
    await say('Dosyalar bilgisayara kaydedildi')
    assert.ok(readFileSync(join(work, 'telefondan.bin')).equals(original))
    await phone.waitForTimeout(2800)
    await shot('11-files')
  })

  await step('the slider changes the volume', async () => {
    await goTo('Ses')
    await phone.waitForTimeout(500)
    const read = () => phone.textContent('.sound output')
    const before = await read()
    await turnFlow(-60)
    await phone.waitForTimeout(400)
    await shot('12-sound')
    console.log(`  volume ${before} -> ${await read()}`)
    if (before !== 'Ses') assert.notEqual(await read(), before)
  })

  await step('the mixer and brightness screens open', async () => {
    await strip('Uygulamalar')
    await phone.waitForTimeout(1200)
    await shot('12-mixer')
    await strip('Parlaklık')
    await phone.waitForTimeout(isWindows ? 5000 : 500)
    await shot('12-light')
  })

  await step('load and network traffic are measured', async () => {
    const read = () =>
      panel.evaluate(() => (window as unknown as { panel: { run(op: string): Promise<{ gpu: number | null; memory: number; history: Record<string, number[]> }> } }).panel.run('system.stats'))
    await read()
    await panel.waitForTimeout(4000)
    const { gpu, memory, history } = await read()
    console.log(`  gpu ${gpu}, memory ${memory}, down ${history.down!.slice(-3)}, up ${history.up!.slice(-3)}`)
    assert.ok(memory > 0 && memory < 1 && history.cpu!.length > 2 && history.down!.length > 2)
    assert.ok(history.down!.some((v) => v > 0) || history.up!.some((v) => v > 0))
  })

  await step('gauges and processes update', async () => {
    await goTo('Sistem')
    await phone.waitForSelector('.list button')
    await phone.waitForTimeout(2600)
    await shot('13-system')
    await strip('Güç anahtarları')
    await phone.click('.lid:text-is("Yeniden başlat")')
    await phone.waitForTimeout(400)
    await shot('14-power')
  })

  await step('the theme can be changed', async () => {
    await phone.click('.status')
    await strip('Görünüm')
    await phone.click('.themes button:text-is("Şeftali")')
    await shot('15-appearance')
    await phone.click('.themes button:text-is("Sabah")')
    await goTo('Pano')
  })

  await step('a lost connection returns by itself through the broker', async () => {
    await phone.evaluate(() => {
      const [saved] = JSON.parse(localStorage.getItem('computers')!)
      localStorage.setItem('computers', JSON.stringify([{ ...saved, hosts: ['127.0.0.2'], port: 9 }]))
    })
    await phone.reload()
    await online()
  })

  await step('a removed phone is cut off at once', async () => {
    await openView('pair')
    await panel.click('li button')
    await panel.click('li button')
    await say('Eşleme geçersiz')
  })

  console.log(`\n${passed} steps passed`)
} finally {
  await browser.close()
  await host.evaluate(({ app }) => app.exit(0)).catch(() => undefined)
  await web.close()
  leagueServer.closeAllConnections()
  leagueServer.close()
  http.closeAllConnections()
  http.close()
  broker.close()
  rmSync(work, { recursive: true, force: true })
}
process.exit(0)
