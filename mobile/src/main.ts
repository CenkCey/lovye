import '@fontsource-variable/figtree/wght.css'
import '@fontsource-variable/overpass-mono/wght.css'
import '@lovye/ui/ui.css'
import './style.css'
import { decodeTicket, type ModeId } from '@lovye/shared'
import { appearance } from './appearance.ts'
import { applyLook, h, type Source } from '@lovye/ui'
import { Flow } from './flow.ts'
import { leagueCard } from './league-card.ts'
import { Link } from './link.ts'
import { feel, isAndroid, isNative, loadComputers, loadIdentity, loadLock, reportProblems, saveLock, scanCode, unlock, waitingLink } from './native.ts'
import { Rail } from './rail.ts'
import { Typing } from './typing.ts'
import type { Context, Key, Mode } from './modes/mode.ts'
import { files } from './modes/files.ts'
import { home } from './modes/home.ts'
import { keyboard } from './modes/keyboard.ts'
import { screen, takeShot } from './modes/screen.ts'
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

reportProblems()

const modes: Mode[] = [home(), surface(), keyboard(), terminal(), screen(), windows(), files(), sound(), system()]

const app = document.querySelector<HTMLElement>('#app')!
const place = h('b', {})
const signal = h('span', {})
const status = h('button', { type: 'button', className: 'status glass' }, h('i', {}), place, signal)
const stage = h('section', { className: 'stage' })
const keys = h('nav', { className: 'strip', aria: { label: 'Mod tuşları' } })
const toast = h('p', { className: 'toast', role: 'status' })
const typing = new Typing((open) => app.classList.toggle('typing-open', open))

await Promise.all([document.fonts.load("13px 'Overpass Mono Variable'", 'Wğ'), document.fonts.load("16px 'Figtree Variable'", 'Wğ')])
const link = new Link(await loadIdentity())
await link.restoreDesign()
applyLook(link.design.look, document.documentElement)
let active: Mode | null = null
let current: ModeId = link.design.look.modes[0]!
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

const report = (error: unknown) => {
  if (link.state !== 'online') return
  feel('warning')
  say(error instanceof Error ? error.message : String(error))
}

const source: Source = {
  call: ((op, ...rest) => link.call(op, ...rest)) as Source['call'],
  input: (message) => link.input(message),
  say,
  report,
  shot: async () => {
    const displays = await link.call('screen.list')
    await takeShot(context, (displays.find((d) => d.primary) ?? displays[0])!.id)
  },
}

const context: Context = {
  link,
  source,
  say,
  setHub: (label) => flow.setHub(label),
  setLevel: (level) => flow.setLevel(level),
  setKeys,
  go: (mode) => {
    current = mode
    rail.select(link.design.look.modes, mode)
    show()
  },
  setWide: (wide) => app.classList.toggle('full', wide),
  report,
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
  app.classList.toggle('busy', list.length > 1)
}

const rail = new Rail((mode) => {
  isMenu = false
  context.go(mode)
})
const foot = h('footer', { className: 'foot' }, keys, status)
const flow = new Flow({
  onTurn: (steps) => active?.turn(active.rising ? -steps : steps),
  onHub: (down) => active?.hub(down),
})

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
  const mode = modes.find((m) => m.name === current)!
  stage.dataset.mode = mode.name
  app.dataset.view = mode.still ? 'still' : 'mode'
  flow.setStep(mode.step ?? 16)
  flow.setLevel(null)
  active = mode
  mode.open(stage, context)
}

function notice(heading: string, detail: string, action: string, run: () => void, extra: Key[] = []) {
  leave()
  stage.dataset.mode = 'notice'
  app.dataset.view = 'notice'
  stage.append(h('div', { className: 'notice glass' }, h('h1', {}, heading), h('p', {}, detail), action ? h('button', { type: 'button', className: 'primary', onclick: () => (feel('press'), run()) }, action) : null))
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
  } else if (state === 'searching') notice('Bağlanıyor', `${computer?.name ?? 'Bilgisayar'} aranıyor.`, '', () => undefined, [forgetKey])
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
        stage.replaceChildren(appearance(link))
      } },
      { label: 'Bilgisayar değiştir', press: () => void switchComputer() },
      ...(isNative ? [{ label: isAndroid ? 'Ekran kilidi' : 'Face ID kilidi', pressed: hasLock, press: async () => {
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
link.on('design', ({ look }) => {
  applyLook(look, document.documentElement)
  if (!look.modes.includes(current)) {
    current = look.modes[0]!
    if (active) show()
  }
  rail.show(look.modes, current)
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

document.addEventListener('contextmenu', (event) => event.preventDefault())
app.append(stage, foot, flow.element, rail.element, typing.element, toast, leagueCard(link), h('p', { className: 'turn' }, 'Telefonu yan çevir'))
rail.show(link.design.look.modes, current)
link.use((await loadComputers())[0] ?? null)
window.lovyeOpen = (code) => void pairWith(code)
void waitingLink().then(pairWith)
if (isLocked) void tryUnlock()
