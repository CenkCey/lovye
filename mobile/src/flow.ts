import { h } from '@lovye/ui'
import { feel } from './native.ts'

const FRICTION = 0.94
const FLICK = 0.12
const RIDGE = 14

export interface FlowHandlers {
  onTurn(steps: number): void
  onHub(down: boolean): void
}

export class Flow {
  readonly element: HTMLElement
  private tube = h('div', { className: 'tube', aria: { label: 'Kaydırma çubuğu' } }, h('i', { className: 'liquid' }), h('i', { className: 'ridges' }))
  private hub: HTMLButtonElement
  private label = h('span')
  private handlers: FlowHandlers
  private step = 16
  private carry = 0
  private travel = 0
  private speed = 0
  private frame = 0

  constructor(handlers: FlowHandlers) {
    this.handlers = handlers
    this.hub = h('button', { type: 'button', className: 'hub' }, this.label)
    this.element = h('div', { className: 'flow' }, this.tube, this.hub)
    this.tube.addEventListener('pointerdown', (event) => this.drag(event))
    this.hub.addEventListener('pointerdown', (event) => {
      event.preventDefault()
      this.hub.setPointerCapture(event.pointerId)
      this.hub.classList.add('down')
      feel('press')
      handlers.onHub(true)
    })
    const lift = () => {
      if (!this.hub.classList.contains('down')) return
      this.hub.classList.remove('down')
      handlers.onHub(false)
    }
    this.hub.addEventListener('pointerup', lift)
    this.hub.addEventListener('pointercancel', lift)
    this.hub.addEventListener('keydown', (event) => {
      if (event.key !== 'Enter' && event.key !== ' ') return
      event.preventDefault()
      handlers.onHub(true)
      handlers.onHub(false)
    })
  }

  setHub(label: string) {
    this.label.textContent = label
  }

  setStep(pixels: number) {
    cancelAnimationFrame(this.frame)
    this.step = pixels
    this.carry = 0
    this.speed = 0
  }

  setLevel(level: number | null) {
    this.tube.classList.toggle('level', level !== null)
    if (level !== null) this.tube.style.setProperty('--level', String(level))
  }

  private drag(event: PointerEvent) {
    event.preventDefault()
    cancelAnimationFrame(this.frame)
    const { tube } = this
    tube.setPointerCapture(event.pointerId)
    tube.classList.add('held')
    let last = event.clientY
    let time = event.timeStamp
    this.speed = 0
    const control = new AbortController()
    const move = (e: PointerEvent) => {
      if (e.pointerId !== event.pointerId) return
      const change = e.clientY - last
      this.speed = this.speed * 0.6 + (change / Math.max(1, e.timeStamp - time)) * 0.4
      last = e.clientY
      time = e.timeStamp
      this.turn(change)
    }
    const end = (e: PointerEvent) => {
      if (e.pointerId !== event.pointerId) return
      control.abort()
      tube.classList.remove('held')
      if (performance.now() - time > 60 || tube.classList.contains('level')) this.speed = 0
      this.glide(performance.now())
    }
    tube.addEventListener('pointermove', move, { signal: control.signal })
    tube.addEventListener('pointerup', end, { signal: control.signal })
    tube.addEventListener('pointercancel', end, { signal: control.signal })
  }

  private glide(before: number) {
    if (Math.abs(this.speed) < FLICK) return
    this.frame = requestAnimationFrame((now) => {
      const elapsed = Math.min(34, now - before)
      this.turn(this.speed * elapsed)
      this.speed *= FRICTION ** (elapsed / 16)
      this.glide(now)
    })
  }

  private turn(pixels: number) {
    this.carry += pixels
    this.travel = (this.travel + pixels) % RIDGE
    this.tube.style.setProperty('--shift', `${this.travel}px`)
    const steps = Math.trunc(this.carry / this.step)
    if (steps === 0) return
    this.carry -= steps * this.step
    feel('tick')
    this.handlers.onTurn(steps)
  }
}
