import { join } from 'node:path'
import { BrowserWindow, Menu, Tray, app, dialog, ipcMain, nativeImage, powerMonitor } from 'electron'
import { BROKERS, STUN_SERVERS, encodeTicket, type IceServer, type Input } from '@lovye/shared'
import type { Admission, EngineConfig, EngineStatus, PanelState } from '../types.ts'
import { Clipboard } from './clipboard.ts'
import { Control, captureSource, targetBounds } from './control.ts'
import { DesignStore } from './design.ts'
import type { Desk } from './desk.ts'
import { LeagueWatch } from './league.ts'
import { listen, localHosts } from './network.ts'
import { Pairing } from './pairing.ts'
import { Store } from './store.ts'
import { Telegram } from './telegram.ts'
import { Terminals } from './terminals.ts'

const HIDDEN = '--hidden'
const ANSWER_LIMIT = 9000
const PORT_ATTEMPTS = 10

if (process.env.LOVYE_DATA) app.setPath('userData', process.env.LOVYE_DATA)
app.commandLine.appendSwitch('disable-features', 'WebRtcHideLocalIpsWithMdns')
app.commandLine.appendSwitch('disable-renderer-backgrounding')

async function createDesk(): Promise<Desk> {
  if (process.platform === 'win32') return new (await import('./win32.ts')).WindowsDesk()
  return new (await import('./preview.ts')).PreviewDesk()
}

async function start() {
  const store = new Store()
  const desk = await createDesk()
  const pairing = new Pairing()
  const brokers = process.env.LOVYE_BROKERS?.split(',') ?? BROKERS
  let status: EngineStatus = { online: 0, connected: [], watching: 0 }
  let port = store.port
  let problem: string | null = null
  let ticket = pairing.issue()
  let quitting = false

  const panel = new BrowserWindow({
    width: 1180,
    height: 740,
    minWidth: 1040,
    minHeight: 660,
    show: false,
    fullscreenable: false,
    title: 'Lövye',
    icon: join(__dirname, 'icon.png'),
    backgroundColor: '#edf2fc',
    titleBarStyle: 'hidden',
    titleBarOverlay: { color: '#00000000', symbolColor: '#2b3550', height: 40 },
    webPreferences: { preload: join(__dirname, 'panel-preload.cjs') },
  })

  const engine = new BrowserWindow({
    show: false,
    webPreferences: { preload: join(__dirname, 'engine-preload.cjs'), backgroundThrottling: false },
  })
  const terminals = new Terminals(
    (id, data) => engine.webContents.send('output', id, data),
    (id) => engine.webContents.send('exit', id),
  )
  const league = new LeagueWatch(
    () => desk.leagueCommand(),
    (next, changed) => {
      if (changed) engine.webContents.send('event', { t: 'league', league: next })
      telegram.follow(next, status.watching > 0)
    },
  )
  const telegram = new Telegram(store, league, () => {
    publish()
    watchLeague()
  })
  const watchLeague = () => league.watch(status.watching > 0 || telegram.state === 'paired')
  const clips = new Clipboard(() => desk.isClipboardPrivate())
  const design = new DesignStore(store, (next) => {
    engine.webContents.send('event', { t: 'design', design: next })
    if (!panel.isDestroyed()) panel.webContents.send('design', next)
  })
  const control = new Control(desk, terminals, design, clips, league)

  const showPanel = () => {
    if (panel.isMinimized()) panel.restore()
    panel.show()
    panel.focus()
  }

  const publish = () => {
    if (panel.isDestroyed()) return
    const state: PanelState = {
      name: store.name,
      link: encodeTicket({ key: store.publicKey, token: ticket.token, name: store.name, hosts: localHosts(), port }),
      expires: ticket.expires,
      problem,
      internet: store.internet,
      online: status.online,
      autostart: app.getLoginItemSettings({ args: [HIDDEN] }).openAtLogin,
      turn: store.turn,
      telegram: { state: telegram.state, code: telegram.code },
      devices: store.devices.map((d) => ({ key: d.key, name: d.name, seen: d.seen, connected: status.connected.includes(d.key) })),
    }
    panel.webContents.send('state', state)
  }

  const renew = () => {
    ticket = pairing.issue()
    publish()
  }

  const admit = (key: string, name: string, pair?: string): Admission => {
    const known = store.devices.find((d) => d.key === key)
    if (pair && pairing.redeem(pair)) {
      const others = store.devices.filter((d) => d.key !== key)
      const label = name.trim().slice(0, 40) || 'Telefon'
      store.update({ devices: [...others, { key, name: label, added: Date.now(), seen: Date.now() }] })
      renew()
      return { ok: true }
    }
    if (known) {
      store.update({ devices: store.devices.map((d) => (d.key === key ? { ...d, seen: Date.now() } : d)) })
      return { ok: true }
    }
    return { ok: false, reason: pair ? 'expired' : 'unpaired' }
  }

  const config = (): EngineConfig => ({
    secret: store.keys.secret,
    name: store.name,
    hosts: localHosts(),
    port,
    brokers: store.internet ? brokers : [],
    ice: store.internet ? [...STUN_SERVERS.map((urls) => ({ urls })), ...(store.turn ? [store.turn] : [])] : [],
  })
  const reloadEngine = () => engine.webContents.send('reload')

  const waiting = new Map<number, (reply: Uint8Array | null) => void>()
  let requests = 0
  const answer = (request: Uint8Array) =>
    new Promise<Uint8Array | null>((resolve) => {
      const id = ++requests
      const settle = (reply: Uint8Array | null) => {
        clearTimeout(timer)
        waiting.delete(id)
        resolve(reply)
      }
      const timer = setTimeout(() => settle(null), ANSWER_LIMIT)
      waiting.set(id, settle)
      engine.webContents.send('request', id, request)
    })

  ipcMain.handle('config', config)
  ipcMain.handle('admit', (_e, key: string, name: string, pair?: string) => admit(key, name, pair))
  ipcMain.handle('run', (_e, op: string, args: unknown) => control.run(op, args))
  ipcMain.handle('capture', (_e, display: string) => captureSource(display, desk))
  ipcMain.handle('openRead', (_e, path: string) => control.transfers.openRead(path))
  ipcMain.handle('read', (_e, id: string) => control.transfers.read(id))
  ipcMain.handle('openWrite', (_e, dir: string, name: string) => control.transfers.openWrite(dir, name))
  ipcMain.handle('write', (_e, id: string, chunk: Uint8Array) => control.transfers.write(id, chunk))
  ipcMain.handle('finish', (_e, id: string, complete: boolean) => control.transfers.finish(id, complete))
  ipcMain.on('input', (_e, message: Input) => desk.input(message))
  ipcMain.on('move', (_e, dx: number, dy: number) => desk.move(dx, dy))
  ipcMain.on('place', (_e, x: number, y: number, display: string) => desk.place(x, y, targetBounds(display, desk)))
  ipcMain.on('release', () => desk.release())
  ipcMain.on('answer', (_e, id: number, reply: Uint8Array | null) => waiting.get(id)?.(reply))
  ipcMain.on('status', (_e, next: EngineStatus) => {
    status = next
    clips.watch(next.connected.length > 0)
    watchLeague()
    publish()
  })
  ipcMain.on('ready', publish)
  ipcMain.on('renew', renew)
  ipcMain.on('forget', (_e, key: string) => {
    store.update({ devices: store.devices.filter((d) => d.key !== key) })
    engine.webContents.send('revoke', key)
    publish()
  })
  ipcMain.on('setInternet', (_e, on: boolean) => {
    store.update({ internet: on })
    reloadEngine()
    publish()
  })
  ipcMain.on('setAutostart', (_e, on: boolean) => {
    app.setLoginItemSettings({ openAtLogin: on, args: [HIDDEN] })
    publish()
  })
  ipcMain.on('setTurn', (_e, turn: IceServer | null) => {
    store.update({ turn })
    reloadEngine()
    publish()
  })

  ipcMain.on('tint', (_e, symbolColor: string) => {
    if (process.platform === 'win32' && /^#[\da-f]{6}$/i.test(symbolColor)) panel.setTitleBarOverlay({ color: '#00000000', symbolColor, height: 40 })
  })
  ipcMain.handle('pickFolder', async () => (await dialog.showOpenDialog(panel, { properties: ['openDirectory'] })).filePaths[0] ?? null)
  ipcMain.on('setTelegram', (_e, token: string) => telegram.use(token.trim()))

  for (let attempt = 0; attempt < PORT_ATTEMPTS; attempt++) {
    try {
      await listen(store.port + attempt, answer)
      port = store.port + attempt
      problem = null
      break
    } catch (error) {
      problem = `Yerel bağlantı açılamadı: ${(error as Error).message}`
    }
  }

  const tray = new Tray(nativeImage.createFromPath(join(__dirname, 'tray.png')))
  tray.setToolTip('Lövye')
  tray.setContextMenu(
    Menu.buildFromTemplate([
      { label: 'Paneli aç', click: showPanel },
      { type: 'separator' },
      { label: 'Çıkış', click: () => app.quit() },
    ]),
  )
  tray.on('click', showPanel)

  panel.on('close', (event) => {
    if (quitting) return
    event.preventDefault()
    panel.hide()
  })
  app.on('second-instance', showPanel)
  app.on('before-quit', () => {
    quitting = true
    desk.release()
    terminals.closeAll()
  })
  powerMonitor.on('resume', reloadEngine)
  setInterval(() => {
    if (Date.now() > ticket.expires - 15_000 && panel.isVisible()) renew()
  }, 5000)
  panel.on('show', () => {
    if (Date.now() > ticket.expires - 30_000) renew()
  })

  engine.webContents.on('render-process-gone', () => {
    desk.release()
    engine.reload()
  })
  await engine.loadFile(join(__dirname, 'engine.html'))
  await panel.loadFile(join(__dirname, 'panel.html'))
  if (!process.argv.includes(HIDDEN)) showPanel()
  telegram.start()
}

if (!app.requestSingleInstanceLock()) app.quit()
else {
  Menu.setApplicationMenu(null)
  app.on('window-all-closed', () => undefined)
  app.whenReady().then(start).catch((error) => {
    console.error(error)
    app.exit(1)
  })
}
