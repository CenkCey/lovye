import type { Clip, Modifier } from '@lovye/shared'
import { h } from '@lovye/ui'
import { feel, readClipboard, writeClipboard } from '../native.ts'
import { Picker } from './list.ts'
import type { Context, Mode } from './mode.ts'
import { signature } from './signature.ts'

const MODIFIERS: [Modifier, string][] = [['ctrl', 'Ctrl'], ['alt', 'Alt'], ['shift', 'Shift'], ['win', 'Win']]
const KEYS: [string, string][] = [
  ['Esc', 'Escape'], ['Tab', 'Tab'], ['Sil', 'Backspace'], ['Del', 'Delete'],
  ['Home', 'Home'], ['↑', 'Up'], ['End', 'End'], ['PgUp', 'PageUp'],
  ['←', 'Left'], ['↓', 'Down'], ['→', 'Right'], ['PgDn', 'PageDown'],
]
const SHORTCUTS: [string, string, Modifier[]][] = [
  ['Kopyala', 'c', ['ctrl']], ['Yapıştır', 'v', ['ctrl']], ['Kes', 'x', ['ctrl']], ['Geri al', 'z', ['ctrl']],
  ['Yinele', 'y', ['ctrl']], ['Tümünü seç', 'a', ['ctrl']], ['Kaydet', 's', ['ctrl']], ['Bul', 'f', ['ctrl']],
  ['Pencere değiştir', 'Tab', ['alt']], ['Pencereyi kapat', 'F4', ['alt']], ['Çalıştır', 'r', ['win']], ['Ekran görüntüsü', 's', ['win', 'shift']],
]

export function keyboard(): Mode {
  let context: Context
  let held = new Set<Modifier>()
  let typed: HTMLElement
  let shown = ''
  let buttons: HTMLButtonElement[] = []
  let body: HTMLElement
  let view: 'keys' | 'clips' | 'sign' = 'keys'
  let pad: ReturnType<typeof signature>

  const drawHeld = () => buttons.forEach((b, i) => b.setAttribute('aria-pressed', String(held.has(MODIFIERS[i]![0]))))
  const press = (k: string, extra: Modifier[] = []) => {
    context.link.input({ t: 'key', k, m: [...new Set([...held, ...extra])] })
    if (k !== 'Left' && k !== 'Right') held.clear()
    drawHeld()
  }
  const edit = (text: string, back: number) => {
    const single = text.toLowerCase()
    if (held.size > 0 && back === 0 && /^[a-z0-9]$/.test(single)) return press(single)
    context.link.input({ t: 'text', s: text, back })
    shown = (shown.slice(0, Math.max(0, shown.length - back)) + text).slice(-160)
    typed.textContent = shown
    typed.classList.toggle('empty', shown === '')
  }
  const cap = (label: string, onPress: () => void) =>
    h('button', { type: 'button', className: 'cap', onclick: () => (feel('press'), onPress()) }, label)

  const fetchClipboard = async () => {
    const text = await context.link.call('clipboard.read')
    if (!text) return context.say('Bilgisayarın panosu boş')
    await writeClipboard(text)
    context.say('Bilgisayarın panosu telefona kopyalandı')
  }
  const sendClipboard = async () => {
    const text = await readClipboard()
    if (!text) return context.say('Telefonun panosu boş')
    await context.link.call('clipboard.write', { text })
    context.say('Telefonun panosu bilgisayara kopyalandı')
  }

  const clips = new Picker<Clip>((c) => [h('span', {}, h('b', {}, c.text.trim()))], () => void paste())
  const paste = async () => {
    if (!clips.chosen) return
    await context.link.call('clipboard.paste', { text: clips.chosen.text })
    context.say('Yapıştırıldı')
  }
  const drawKeys = () => {
    typed = h('span', { className: 'empty', data: { hint: 'Yazmak için dokun' } })
    const line = h('button', { type: 'button', className: 'typed', onclick: () => context.keyboard.open(edit) }, typed)
    buttons = MODIFIERS.map(([name, label]) =>
      cap(label, () => {
        if (!held.delete(name)) held.add(name)
        drawHeld()
      }),
    )
    drawHeld()
    body.replaceChildren(
      h('div', { className: 'keys glass' }, line,
        h('div', { className: 'caps' }, ...buttons, ...KEYS.map(([label, k]) => cap(label, () => press(k)))),
        h('div', { className: 'caps wide' }, ...SHORTCUTS.map(([label, k, m]) => cap(label, () => press(k, m)))),
        h('div', { className: 'caps small' }, ...Array.from({ length: 12 }, (_, i) => cap(`F${i + 1}`, () => press(`F${i + 1}`))))),
    )
  }
  const draw = () => {
    const back = { label: 'Klavyeye dön', press: () => ((view = 'keys'), draw()) }
    if (view === 'clips') {
      body.replaceChildren(h('div', { className: 'column glass' }, clips.element))
      clips.fill([], 'Pano getiriliyor')
      context.link.call('clipboard.history').then((list) => clips.fill(list, 'Pano boş'), context.report)
      context.setHub('Yapıştır')
      context.setKeys([
        back,
        { label: 'PC’den telefona al', press: () => fetchClipboard().catch(context.report) },
        { label: 'Telefondan PC’ye gönder', press: () => sendClipboard().then(draw).catch(context.report) },
      ])
    } else if (view === 'sign') {
      pad = signature(context)
      body.replaceChildren(pad.element)
      context.setHub('İmzayı yapıştır')
      context.setKeys([back, ...pad.keys])
    } else {
      drawKeys()
      context.setHub('Enter')
      context.setKeys([
        { label: 'Yaz', press: () => context.keyboard.open(edit) },
        { label: 'Pano', press: () => ((view = 'clips'), draw()) },
        { label: 'İmza at', press: () => ((view = 'sign'), draw()) },
      ])
    }
  }

  return {
    name: 'Klavye',
    rising: true,
    open(stage, ctx) {
      context = ctx
      held = new Set()
      shown = ''
      view = 'keys'
      body = h('div', { className: 'fill' })
      stage.append(body)
      draw()
    },
    close: () => context.keyboard.close(),
    turn: (steps) => {
      if (view === 'clips') return clips.move(-steps)
      if (view === 'sign') return
      for (let i = 0; i < Math.abs(steps); i++) press(steps > 0 ? 'Right' : 'Left')
    },
    hub: (down) => {
      if (!down) return
      if (view === 'clips') void paste().catch(context.report)
      else if (view === 'sign') void pad.send(true)
      else press('Enter')
    },
  }
}
