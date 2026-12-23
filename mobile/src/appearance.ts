import { GLASS_IDS, type Look } from '@lovye/shared'
import { GLASSES, THEMES, h, wallpaper } from '@lovye/ui'
import type { Link } from './link.ts'
import { feel } from './native.ts'

export function appearance(link: Link): HTMLElement {
  const element = h('div', { className: 'appearance' })
  const change = (next: Partial<Look>) => {
    feel('detent')
    const design = { ...link.design, look: { ...link.design.look, ...next } }
    link.receiveDesign(design)
    void link.call('design.set', { design })
    draw()
  }
  const draw = () => {
    const { look } = link.design
    const names = [['labels', 'Tuş adları'], ['immersive', 'Bilgisayar adını gizle'], ['performance', 'Sade ve hızlı']] as const
    element.replaceChildren(
      h('div', { className: 'themes', role: 'radiogroup', aria: { label: 'Tema' } },
        ...THEMES.map((t) => h('button', { type: 'button', role: 'radio', aria: { checked: String(t.id === look.theme) }, style: `background: ${wallpaper(t)}; color: ${t.ink}`, onclick: () => change({ theme: t.id }) }, t.name))),
      h('div', { className: 'choices', role: 'radiogroup', aria: { label: 'Cam' } }, h('p', {}, 'Cam'),
        ...GLASS_IDS.map((id) => h('button', { type: 'button', role: 'radio', aria: { checked: String(id === look.glass) }, onclick: () => change({ glass: id }) }, GLASSES.find((g) => g.id === id)!.name))),
      h('div', { className: 'choices' }, h('p', {}, 'Seçenekler'),
        ...names.map(([name, label]) => h('button', { type: 'button', role: 'switch', aria: { checked: String(look[name]) }, onclick: () => change({ [name]: !look[name] }) }, label))),
    )
  }
  draw()
  return element
}
