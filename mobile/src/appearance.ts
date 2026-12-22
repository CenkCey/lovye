import { h } from './dom.ts'
import { feel } from './native.ts'
import { DENSITIES, FINISHES, GLASSES, changeSettings, settings, type Settings } from './settings.ts'

export function appearance(): HTMLElement {
  const element = h('div', { className: 'appearance' })
  const change = (next: Partial<Settings>) => {
    feel('detent')
    changeSettings(next)
    draw()
  }
  const group = (name: string, options: { label: string; on: boolean; pick(): void }[]) =>
    h('div', { className: 'choices', role: 'radiogroup', aria: { label: name } }, h('p', {}, name),
      ...options.map((o) => h('button', { type: 'button', role: 'radio', aria: { checked: String(o.on) }, onclick: o.pick }, o.label)))
  const draw = () => {
    element.replaceChildren(
      h('div', { className: 'finishes', role: 'radiogroup', aria: { label: 'Kaplama' } },
        ...FINISHES.map((f) =>
          h('button', { type: 'button', role: 'radio', aria: { checked: String(f.id === settings.finish) }, style: `background: ${f.enamel}`, onclick: () => change({ finish: f.id }) }, f.name))),
      group('Ekran', GLASSES.map((g) => ({ label: g.name, on: g.id === settings.glass, pick: () => change({ glass: g.id }) }))),
      group('Sayfadaki tuş', DENSITIES.map((d) => ({ label: String(d), on: d === settings.density, pick: () => change({ density: d }) }))),
      h('div', { className: 'choices' }, h('p', {}, 'Seçenekler'),
        ...([['labels', 'Tuş adları'], ['immersive', 'Üst satırı gizle'], ['performance', 'Sade ve hızlı']] as const).map(([name, label]) =>
          h('button', { type: 'button', role: 'switch', aria: { checked: String(settings[name]) }, onclick: () => change({ [name]: !settings[name] }) }, label))),
    )
  }
  draw()
  return element
}
