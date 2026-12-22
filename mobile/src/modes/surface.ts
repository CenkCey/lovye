import type { Modifier } from '@lovye/shared'
import { h } from '../dom.ts'
import { watchGestures } from '../gestures.ts'
import { feel } from '../native.ts'
import type { Context, Mode } from './mode.ts'

const SCROLL = 5
const WHEEL_STEP = 40
const PINCH_STEP = 0.09

const SWIPES = {
  up: { k: 'Tab', m: ['win'] },
  down: { k: 'd', m: ['win'] },
  left: { k: 'Right', m: ['ctrl', 'win'] },
  right: { k: 'Left', m: ['ctrl', 'win'] },
} satisfies Record<string, { k: string; m: Modifier[] }>

const gain = (speed: number) => 1.1 + Math.min(2.6, speed * 1.5)

export function surface(): Mode {
  let context: Context
  let stop: () => void
  let dragging = false
  let pinch = 0

  const click = (b: 0 | 1 | 2) => {
    feel('press')
    context.link.input({ t: 'button', b, down: true })
    context.link.input({ t: 'button', b, down: false })
  }
  const key = (k: string, m?: Modifier[]) => () => context.link.input({ t: 'key', k, m })

  return {
    name: 'Yüzey',
    detent: 5,
    open(stage, ctx) {
      context = ctx
      const mark = h('i', { className: 'mark' })
      const pad = h('div', { className: 'pad', aria: { label: 'Dokunmatik yüzey' } }, mark, h('p', {}, 'Dokun, tıkla. İki parmakla kaydır.'))
      stage.append(pad)
      const show = (x: number, y: number) => {
        mark.style.transform = `translate(${x}px, ${y}px)`
        pad.classList.add('touched')
      }
      stop = watchGestures(pad, {
        tap: (fingers) => click(fingers === 2 ? 1 : fingers >= 3 ? 2 : 0),
        dragStart: () => {
          dragging = true
          feel('press')
          ctx.link.input({ t: 'button', b: 0, down: true })
        },
        move: (dx, dy, at, elapsed) => {
          const factor = gain(Math.hypot(dx, dy) / elapsed)
          ctx.link.move(dx * factor, dy * factor)
          show(at.x, at.y)
        },
        dragEnd: () => {
          if (dragging) ctx.link.input({ t: 'button', b: 0, down: false })
          dragging = false
          pad.classList.remove('touched')
        },
        pan: (dx, dy, spread, center) => {
          pinch += Math.log(spread)
          if (Math.abs(pinch) > PINCH_STEP) {
            ctx.link.input({ t: 'key', k: pinch > 0 ? '+' : '-', m: ['ctrl'] })
            pinch = 0
            feel('tick')
          }
          ctx.link.input({ t: 'wheel', x: -dx * SCROLL, y: dy * SCROLL })
          show(center.x, center.y)
        },
        swipe: (direction) => {
          feel('press')
          ctx.link.input({ t: 'key', ...SWIPES[direction] })
        },
      })
      ctx.setHub('Tıkla')
      ctx.setKeys([
        { label: 'Sağ tık', press: () => click(1) },
        { label: 'Orta tık', press: () => click(2) },
        { label: 'Geri', press: key('BrowserBack') },
        { label: 'İleri', press: key('BrowserForward') },
        { label: 'Görevler', press: key('Tab', ['win']) },
        { label: 'Masaüstü', press: key('d', ['win']) },
        { label: 'Yakınlaş', press: key('+', ['ctrl']) },
        { label: 'Uzaklaş', press: key('-', ['ctrl']) },
      ])
    },
    close: () => stop(),
    turn: (steps) => context.link.input({ t: 'wheel', x: 0, y: -steps * WHEEL_STEP }),
    hub: (down) => context.link.input({ t: 'button', b: 0, down }),
  }
}
