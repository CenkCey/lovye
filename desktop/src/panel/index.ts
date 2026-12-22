import QRCode from 'qrcode'
import type { PanelBridge, PanelState } from '../types.ts'

declare global {
  interface Window {
    panel: PanelBridge
  }
}

const TICKS = 90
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

const ring = at<SVGSVGElement>('#ring')
ring.innerHTML =
  '<circle cx="160" cy="160" r="138" />' +
  Array.from({ length: TICKS }, (_, i) => `<line x1="160" y1="${i % 15 === 0 ? 4 : 8}" x2="160" y2="16" transform="rotate(${(i * 360) / TICKS} 160 160)" />`).join('')
const ticks = [...ring.querySelectorAll('line')]

function drawTime() {
  if (!state) return
  const left = Math.max(0, state.expires - Date.now()) / LIFETIME
  ticks.forEach((tick, i) => {
    tick.classList.toggle('left', i / TICKS < left)
    tick.classList.toggle('low', left < 0.17)
  })
}

async function drawCode(link: string) {
  if (link === drawn) return
  drawn = link
  code.innerHTML = await QRCode.toString(link, {
    type: 'svg',
    margin: 0,
    errorCorrectionLevel: 'L',
    color: { dark: '#0c2426', light: '#f3f1e3' },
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
  status.textContent = next.problem ?? next.name
  status.classList.toggle('problem', next.problem !== null)
  at<HTMLElement>('#guide').hidden = next.devices.length > 0
  at<HTMLElement>('#paired').hidden = next.devices.length === 0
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

panel.onState(render)
panel.ready()
setInterval(drawTime, 1000)
