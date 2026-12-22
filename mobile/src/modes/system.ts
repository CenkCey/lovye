import type { PowerAction, ProcessInfo, SystemStats } from '@lovye/shared'
import { h, percent, size } from '@lovye/ui'
import { feel } from '../native.ts'
import { Picker } from './list.ts'
import type { Context, Mode } from './mode.ts'

const POWER: [PowerAction, string][] = [
  ['display', 'Ekranı kapat'], ['sleep', 'Uyut'], ['signout', 'Oturumu kapat'],
  ['lock', 'Kilitle'], ['restart', 'Yeniden başlat'], ['shutdown', 'Bilgisayarı kapat'],
]

function tube(label: string) {
  const value = h('b', {})
  const fill = h('i', {})
  const element = h('figure', {}, h('div', { className: 'vial' }, fill), h('figcaption', {}, label, value))
  return {
    element,
    set(ratio: number, text: string) {
      fill.style.height = `${Math.round(Math.min(1, Math.max(0, ratio)) * 100)}%`
      value.textContent = text
    },
  }
}

export function system(): Mode {
  let context: Context
  let body: HTMLElement
  let timer: ReturnType<typeof setInterval> | undefined
  let isPower = false

  const processor = tube('İşlemci')
  const graphics = tube('Ekran kartı')
  const memory = tube('Bellek')
  const disk = tube('Disk')
  const summary = h('p', { className: 'path' })
  const picker = new Picker<ProcessInfo>(
    (p) => [h('span', {}, h('b', {}, p.name)), h('small', {}, `${percent(p.cpu)}, ${size(p.memory)}`)],
    () => undefined,
  )

  const describe = (stats: SystemStats) => {
    const hours = Math.floor(stats.uptime / 3600)
    const battery = stats.battery === null ? '' : `, pil ${percent(stats.battery)}${stats.charging ? ' şarjda' : ''}`
    return `${size(stats.diskFree)} boş alan, ${hours > 0 ? `${hours} saattir` : `${Math.floor(stats.uptime / 60)} dakikadır`} açık${battery}`
  }
  const refresh = async () => {
    if (isPower || context.link.state !== 'online') return
    const [stats, processes] = await Promise.all([context.link.call('system.stats'), context.link.call('system.processes')])
    processor.set(stats.cpu, percent(stats.cpu))
    memory.set(stats.memory, size(stats.memoryUsed))
    graphics.element.hidden = stats.gpu === null
    graphics.set(stats.gpu ?? 0, percent(stats.gpu ?? 0))
    disk.set(stats.disk, percent(stats.disk))
    summary.textContent = describe(stats)
    const pid = picker.chosen?.pid
    const top = picker.element.scrollTop
    picker.fill(processes, 'Süreç yok', processes.findIndex((p) => p.pid === pid))
    picker.element.scrollTop = top
  }
  const guarded = (label: string, action: () => Promise<unknown>) => {
    let shut: ReturnType<typeof setTimeout>
    const button = h('button', { type: 'button', className: 'trigger', tabIndex: -1, onclick: () => (feel('success'), cover.classList.remove('open'), void action().catch(context.report)) }, label)
    const lid = h('button', {
      type: 'button',
      className: 'lid',
      aria: { label: `${label}, koruma kapağını aç` },
      onclick: () => {
        feel('warning')
        cover.classList.add('open')
        button.tabIndex = 0
        clearTimeout(shut)
        shut = setTimeout(() => {
          cover.classList.remove('open')
          button.tabIndex = -1
        }, 3500)
      },
    }, label)
    const cover: HTMLElement = h('div', { className: 'guard' }, button, lid)
    return cover
  }
  const draw = () => {
    if (isPower) body.replaceChildren(h('div', { className: 'power' }, ...POWER.map(([action, label]) => guarded(label, () => context.link.call('system.power', { action })))))
    else {
      body.replaceChildren(h('div', { className: 'vials glass' }, processor.element, graphics.element, memory.element, disk.element), h('div', { className: 'column glass' }, summary, picker.element))
      refresh().catch(context.report)
    }
    context.setKeys([
      { label: isPower ? 'Göstergeler' : 'Güç anahtarları', press: () => ((isPower = !isPower), draw()) },
      ...(isPower ? [] : [{ label: 'Görev Yöneticisi', press: () => context.link.input({ t: 'key', k: 'Escape', m: ['ctrl', 'shift'] }) }]),
    ])
    context.setHub(isPower ? 'Kilitle' : 'Sonlandır')
  }
  let armed = 0
  const kill = async () => {
    const target = picker.chosen
    if (!target) return
    if (armed !== target.pid) {
      armed = target.pid
      context.setHub('Emin misin?')
      setTimeout(() => {
        armed = 0
        if (body.isConnected && !isPower) context.setHub('Sonlandır')
      }, 3000)
      return
    }
    armed = 0
    await context.link.call('system.kill', { pid: target.pid })
    context.say(`${target.name} sonlandırıldı`)
    await refresh()
  }

  return {
    name: 'Sistem',
    step: 26,
    open(stage, ctx) {
      context = ctx
      isPower = false
      body = h('div', { className: 'system' })
      stage.append(body)
      draw()
      timer = setInterval(() => refresh().catch(() => undefined), 2000)
    },
    close: () => clearInterval(timer),
    turn: (steps) => {
      if (!isPower) picker.move(steps)
    },
    hub: (down) => {
      if (!down) return
      ;(isPower ? context.link.call('system.power', { action: 'lock' }) : kill()).catch(context.report)
    },
  }
}
