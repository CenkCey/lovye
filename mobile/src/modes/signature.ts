import { h } from '../dom.ts'
import { feel } from '../native.ts'
import type { Context, Key } from './mode.ts'

const WIDTH = 1400
const HEIGHT = 700
const LINE = 7
const INKS = ['#101820', '#1d3fd1']

type Stroke = { ink: string; points: [number, number][] }

export function signature(context: Context): { element: HTMLElement; keys: Key[]; send(paste: boolean): Promise<void> } {
  let strokes: Stroke[] = []
  let ink = 0
  let current: Stroke | null = null
  const canvas = h('canvas', { width: WIDTH, height: HEIGHT })
  const element = h('div', { className: 'signature' }, canvas, h('p', {}, 'Parmağınla imzala'))
  const pen = canvas.getContext('2d')!

  const draw = () => {
    pen.clearRect(0, 0, WIDTH, HEIGHT)
    pen.lineCap = pen.lineJoin = 'round'
    pen.lineWidth = LINE
    for (const { ink: color, points } of strokes) {
      pen.strokeStyle = color
      pen.beginPath()
      pen.moveTo(...points[0]!)
      points.forEach(([x, y], i) => {
        const [nx, ny] = points[i + 1] ?? [x, y]
        pen.quadraticCurveTo(x, y, (x + nx) / 2, (y + ny) / 2)
      })
      pen.stroke()
    }
    element.classList.toggle('signed', strokes.length > 0)
  }
  const at = (event: PointerEvent): [number, number] => {
    const box = canvas.getBoundingClientRect()
    return [((event.clientX - box.left) / box.width) * WIDTH, ((event.clientY - box.top) / box.height) * HEIGHT]
  }
  canvas.onpointerdown = (event) => {
    event.preventDefault()
    canvas.setPointerCapture(event.pointerId)
    current = { ink: INKS[ink]!, points: [at(event)] }
    strokes.push(current)
    draw()
  }
  canvas.onpointermove = (event) => {
    if (!current) return
    for (const step of event.getCoalescedEvents?.() ?? [event]) current.points.push(at(step))
    draw()
  }
  canvas.onpointerup = canvas.onpointercancel = () => (current = null)

  const cropped = (): string => {
    const all = strokes.flatMap((s) => s.points)
    const xs = all.map((p) => p[0])
    const ys = all.map((p) => p[1])
    const left = Math.max(0, Math.min(...xs) - 20)
    const top = Math.max(0, Math.min(...ys) - 20)
    const width = Math.min(WIDTH, Math.max(...xs) + 20) - left
    const height = Math.min(HEIGHT, Math.max(...ys) + 20) - top
    const out = h('canvas', { width, height })
    out.getContext('2d')!.drawImage(canvas, left, top, width, height, 0, 0, width, height)
    return out.toDataURL('image/png').split(',')[1]!
  }
  const send = async (paste: boolean) => {
    if (strokes.length === 0) return context.say('Önce imzanı at')
    try {
      await context.link.call('signature.save', { png: cropped(), paste })
      feel('success')
      context.say(paste ? 'İmza yapıştırıldı' : 'Resimler, Lövye klasörüne kaydedildi')
    } catch (error) {
      context.report(error)
    }
  }
  const clear = () => {
    strokes = []
    draw()
  }

  return {
    element,
    send,
    keys: [
      { label: 'Geri al', press: () => (strokes.pop(), draw()) },
      { label: 'Temizle', press: clear },
      { label: 'Siyah veya mavi', press: () => (ink = 1 - ink) },
      { label: 'Yalnızca kaydet', press: () => void send(false) },
    ],
  }
}
