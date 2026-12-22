import '@fontsource-variable/overpass/wght.css'
import '@fontsource-variable/overpass-mono/wght.css'
import './style.css'
import { decodeTicket } from '@lovye/shared'
import { appearance } from './appearance.ts'
import { Dial } from './dial.ts'
import { h } from './dom.ts'
import { leagueCard } from './league-card.ts'
import { Link } from './link.ts'
import { feel, isNative, loadComputers, loadIdentity, loadLock, saveLock, scanCode, unlock } from './native.ts'
import { restoreSettings } from './settings.ts'
import { Typing } from './typing.ts'
import type { Context, Key, Mode } from './modes/mode.ts'
import { deck } from './modes/deck.ts'
import { files } from './modes/files.ts'
import { keyboard } from './modes/keyboard.ts'
import { screen } from './modes/screen.ts'
import { sound } from './modes/sound.ts'
import { surface } from './modes/surface.ts'
import { system } from './modes/system.ts'
import { terminal } from './modes/terminal.ts'
import { windows } from './modes/windows.ts'

declare global {
  interface Window {
    lovyeOpen?(link: string): void
  }
}

const modes: Mode[] = [deck(), surface(), keyboard(), terminal(), screen(), windows(), files(), sound(), system()]

const app = document.querySelector<HTMLElement>('#app')!
const place = h('b', {})
const signal = h('span', {})
const status = h('button', { type: 'button', className: 'status' }, place, signal)
const stage = h('section', { className: 'stage' })
const keys = h('nav', { className: 'strip', aria: { label: 'Mod tuşları' } })
const toast = h('p', { className: 'toast', role: 'status' })
const typing = new Typing((open) => app.classList.toggle('typing-open', open))

await Promise.all([document.fonts.load("13px 'Overpass Mono Variable'", 'Wğ'), document.fonts.load("16px 'Overpass Variable'", 'Wğ')])
await restoreSettings()
const link = new Link(await loadIdentity())
let active: Mode | null = null
let index = 0
let hasLock = await loadLock()
let isLocked = hasLock
let isMenu = false
let toastTimer: ReturnType<typeof setTimeout>

const say = (message: string) => {
  toast.textContent = message
  toast.classList.add('shown')
  clearTimeout(toastTimer)
  toastTimer = setTimeout(() => toast.classList.remove('shown'), 2600)
}

const context: Context = {
  link,
  say,
  setHub: (label) => dial.setHub(label),
  setKeys,
  go: (name) => {
    index = modes.findIndex((m) => m.name === name)
    dial.select(index)
    show()
  },
  setWide: (wide) => app.classList.toggle('full', wide),
  report: (error) => {
    if (link.state !== 'online') return
    feel('warning')
    say(error instanceof Error ? error.message : String(error))
  },
  keyboard: { open: (onEdit) => typing.open(onEdit), close: () => typing.close(), isOpen: () => typing.isOpen },
}

function setKeys(list: Key[]) {
  const { scrollLeft } = keys
  keys.replaceChildren(
    ...list.map((key) => {
      const button = h('button', { type: 'button', onclick: () => (feel('press'), key.press()) }, key.label)
      button.addEventListener('pointerdown', (event) => typing.isOpen && event.preventDefault())
      if (key.pressed !== undefined) button.setAttribute('aria-pressed', String(key.pressed))
      return button
    }),
  )
  keys.scrollLeft = scrollLeft
}

const dial = new Dial(modes.map((m) => m.name), {
  onMode: (next) => {
    index = next
    show()
  },
  onTurn: (steps) => active?.turn(active.rising ? steps : -steps),
  onHub: (down) => {
    if (active) return active.hub(down)
    if (down) idleAction()
  },
})

let idleAction: () => void = () => undefined

function leave() {
  active?.close?.()
  active = null
  app.classList.remove('full')
  stage.replaceChildren()
  setKeys([])
}

function show() {
  leave()
  keys.scrollLeft = 0
  const mode = modes[index]!
  stage.dataset.mode = mode.name
  dial.setIdle(false)
  dial.setDetent(mode.detent ?? 12)
  active = mode
  mode.open(stage, context)
}

function notice(title: string, detail: string, action: string, run: () => void, extra: Key[] = []) {
  leave()
  stage.dataset.mode = 'notice'
  stage.append(h('div', { className: 'notice' }, h('h1', {}, title), h('p', {}, detail)))
  dial.setIdle(true)
  dial.setHub(action)
  idleAction = run
  setKeys(extra)
}

async function pairWith(code: string | null) {
  if (!code) return
  const ticket = decodeTicket(code)
  if (!ticket) return notice('Bu kod Lövye’ye ait değil', 'Bilgisayardaki Lövye penceresinde görünen kodu tara.', 'Kodu tara', scan)
  await link.pair(ticket)
}

const scan = () => void scanCode().then(pairWith)

function render() {
  const { state, computer, problem } = link
  place.textContent = computer?.name ?? 'Lövye'
  signal.textContent = state === 'online' ? `${link.route === 'local' ? 'Yerel ağ' : 'İnternet'}${link.latency ? `, ${link.latency} ms` : ''}` : state === 'searching' ? 'Aranıyor' : state === 'offline' ? 'Bağlı değil' : ''
  app.dataset.state = state
  status.disabled = state === 'empty'
  if (isLocked) return notice('Kilitli', 'Devam etmek için kimliğini doğrula.', 'Kilidi aç', () => void tryUnlock())
  if (isMenu) return
  if (state === 'online') {
    if (!active) {
      feel('success')
      show()
    }
  } else if (state === 'searching') notice('Bağlanıyor', `${computer?.name ?? 'Bilgisayar'} aranıyor.`, 'Bekle', () => undefined, [forgetKey])
  else if (state === 'offline') notice('Bağlantı yok', problem, 'Yeniden dene', () => link.retry(), [forgetKey])
  else if (state === 'rejected') notice('Eşleme geçersiz', problem, 'Kodu tara', scan)
  else notice('Bilgisayarını eşle', 'Bilgisayarda Lövye’yi aç ve penceredeki kodu tara.', 'Kodu tara', scan)
}

const forgetKey: Key = { label: 'Başka bilgisayar', press: () => void switchComputer() }

function menu() {
  if (link.state !== 'online' || isLocked) return
  isMenu = !isMenu
  if (!isMenu) return show()
  const { computer, route, latency } = link
  const say = `${route === 'local' ? 'Aynı ağ üzerinden' : 'İnternet üzerinden'} bağlı, gecikme ${latency} ms. Bağlantı uçtan uca şifreli.`
  notice(computer!.name, say, 'Geri dön', menu)
  let sure = false
  const draw = () => {
    setKeys([
      { label: 'Görünüm', press: () => {
        stage.dataset.mode = 'appearance'
        stage.replaceChildren(appearance())
      } },
      { label: 'Bilgisayar değiştir', press: () => void switchComputer() },
      ...(isNative ? [{ label: 'Face ID kilidi', pressed: hasLock, press: async () => {
        if (!(await unlock())) return
        hasLock = !hasLock
        await saveLock(hasLock)
        draw()
      } }] : []),
      { label: sure ? 'Unutmayı onayla' : 'Bu bilgisayarı unut', pressed: sure, press: () => {
        if (!sure) return void ((sure = true), draw())
        isMenu = false
        void link.forget()
      } },
    ])
  }
  draw()
}

async function switchComputer() {
  const others = (await loadComputers()).filter((c) => c.key !== link.computer?.key)
  setKeys([
    ...others.map((c) => ({ label: c.name, press: () => {
      isMenu = false
      link.use(c)
    } })),
    { label: 'Yeni bilgisayar eşle', press: () => {
      isMenu = false
      scan()
    } },
  ])
}

async function tryUnlock() {
  if (!(await unlock())) return
  isLocked = false
  render()
  link.wake()
}

status.onclick = menu
link.on('state', () => {
  if (link.state !== 'online') isMenu = false
  render()
})
link.on('latency', () => {
  signal.textContent = `${link.route === 'local' ? 'Yerel ağ' : 'İnternet'}, ${link.latency} ms`
})

let hiddenAt = 0
document.addEventListener('visibilitychange', () => {
  link.tellVisible(document.visibilityState === 'visible')
  if (document.visibilityState === 'hidden') {
    hiddenAt = Date.now()
    return
  }
  if (hasLock && Date.now() - hiddenAt > 60_000) {
    isLocked = true
    render()
    void tryUnlock()
  } else link.wake()
})
window.addEventListener('online', () => link.wake())

const viewport = window.visualViewport
const fit = () => {
  app.style.height = `${viewport?.height ?? window.innerHeight}px`
  window.scrollTo(0, 0)
}
viewport?.addEventListener('resize', fit)
viewport?.addEventListener('scroll', fit)
fit()

window.lovyeOpen = (code) => void pairWith(code)
document.addEventListener('contextmenu', (event) => event.preventDefault())
app.append(status, stage, keys, dial.element, typing.element, toast, leagueCard(link), h('p', { className: 'turn' }, 'Telefonu yan çevir'))
dial.select(0)
link.use((await loadComputers())[0] ?? null)
if (isLocked) void tryUnlock()
