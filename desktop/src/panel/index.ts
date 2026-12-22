import QRCode from 'qrcode'
import type { Design } from '@lovye/shared'
import { applyLook } from '@lovye/ui'
import type { PanelBridge, PanelState } from '../types.ts'
import { Designer } from './designer.ts'

declare global {
  interface Window {
    panel: PanelBridge
  }
}

const LIFETIME = 180_000
const { panel } = window
const at = <T extends Element>(selector: string): T => document.querySelector<T>(selector)!

const code = at<HTMLElement>('#code')
const status = at<HTMLElement>('#status')
const internet = at<HTMLInputElement>('#internet')
const autostart = at<HTMLInputElement>('#autostart')
const turn = at<HTMLFormElement>('#turn')

const telegram = at<HTMLFormElement>('#telegram')

let state: PanelState | undefined
let drawn = ''

const views = [...document.querySelectorAll<HTMLElement>('.view')]
const buttons = [...document.querySelectorAll<HTMLButtonElement>('#nav button')]
const designer = new Designer(at('#design'), panel)
let design: Design | undefined
let opened = ''

function open(name: string) {
  opened = name
  for (const view of views) view.hidden = view.id !== name
  for (const button of buttons) button.setAttribute('aria-current', String(button.dataset.view === name))
  if (name === 'design' && design) designer.show(design)
  else designer.stop()
}

function drawTime() {
  if (!state) return
  const left = Math.max(0, state.expires - Date.now()) / LIFETIME
  at<HTMLElement>('#time').style.width = `${left * 100}%`
}

async function drawCode(link: string) {
  if (link === drawn) return
  drawn = link
  code.innerHTML = await QRCode.toString(link, {
    type: 'svg',
    margin: 0,
    errorCorrectionLevel: 'L',
    color: { dark: '#1d2438', light: '#ffffff' },
  })
}

function when(time: number): string {
  const minutes = Math.round((Date.now() - time) / 60_000)
  const words = new Intl.RelativeTimeFormat('tr', { numeric: 'auto' })
  if (minutes < 60) return words.format(-minutes, 'minute')
  if (minutes < 1440) return words.format(-Math.round(minutes / 60), 'hour')
  return words.format(-Math.round(minutes / 1440), 'day')
}

function deviceRow(device: PanelState['devices'][number]): HTMLLIElement {
  const row = document.createElement('li')
  row.classList.toggle('on', device.connected)
  const name = document.createElement('span')
  const title = document.createElement('b')
  title.textContent = device.name
  const seen = document.createElement('small')
  seen.textContent = device.connected ? 'Bağlı' : `Son bağlantı ${when(device.seen)}`
  name.append(title, seen)
  const forget = document.createElement('button')
  forget.type = 'button'
  forget.textContent = 'Kaldır'
  forget.onclick = () => {
    if (forget.classList.contains('sure')) return panel.forget(device.key)
    forget.classList.add('sure')
    forget.textContent = 'Kaldırmayı onayla'
    setTimeout(() => {
      forget.classList.remove('sure')
      forget.textContent = 'Kaldır'
    }, 4000)
  }
  row.append(document.createElement('i'), name, forget)
  return row
}

function render(next: PanelState) {
  state = next
  void drawCode(next.link)
  drawTime()
  const online = next.devices.filter((d) => d.connected)
  status.textContent = next.problem ?? (online.length ? `${online.map((d) => d.name).join(', ')} bağlı` : next.name)
  if (!opened) open(next.devices.length ? 'design' : 'pair')
  status.classList.toggle('problem', next.problem !== null)
  at('#devices').replaceChildren(...next.devices.map(deviceRow))
  internet.checked = next.internet
  autostart.checked = next.autostart
  at('#internet-note').textContent = !next.internet
    ? 'Kapalı, yalnızca aynı ağdan bağlanılır'
    : next.online > 0
      ? 'Hazır, her yerden bağlanabilirsin'
      : 'Buluşma sunucularına bağlanılıyor'
  at('#telegram-note').textContent = {
    off: 'Telefonda Lövye kapalıyken maç bulunursa Telegram’dan haber verir.',
    waiting: `Botuna Telegram’dan şunu yaz: /start ${next.telegram.code}`,
    paired: 'Bağlı. Kapatmak için alanı boş bırakıp kaydet.',
    invalid: 'Telegram bu anahtarı tanımadı. Yeniden kopyalayıp kaydet.',
  }[next.telegram.state]
  if (!turn.contains(document.activeElement)) {
    for (const name of ['urls', 'username', 'credential'] as const) {
      const input = turn.elements.namedItem(name) as HTMLInputElement
      input.value = next.turn?.[name] ?? ''
    }
  }
}

internet.onchange = () => panel.setInternet(internet.checked)
autostart.onchange = () => panel.setAutostart(autostart.checked)
at<HTMLButtonElement>('#renew').onclick = () => panel.renew()
turn.onsubmit = (event) => {
  event.preventDefault()
  const data = new FormData(turn)
  const urls = String(data.get('urls')).trim()
  panel.setTurn(urls ? { urls, username: String(data.get('username')), credential: String(data.get('credential')) } : null)
  ;(document.activeElement as HTMLElement | null)?.blur()
}

telegram.onsubmit = (event) => {
  event.preventDefault()
  panel.setTelegram(String(new FormData(telegram).get('token')))
  telegram.reset()
}

for (const button of buttons) button.onclick = () => open(button.dataset.view!)

panel.onDesign((next) => {
  design = next
  if (opened === 'design') designer.receive(next)
  else applyLook(next.look, document.documentElement)
})
panel.onState(render)
panel.run('design.get', undefined).then((first) => {
  design = first as Design
  applyLook(design.look, document.documentElement)
  panel.ready()
})
setInterval(drawTime, 1000)
