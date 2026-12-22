import { h, s } from './dom.ts'
import { feel } from './native.ts'

const MODE_GAP = 17
const TICKS = 45
const FRICTION = 0.94
const FLICK = 0.09
const TAP_SLOP = 8

const RING_OUTER = 236
const LABEL_EDGE = 161
const WHEEL_OUTER = 142
const WHEEL_INNER = 66

export interface DialHandlers {
  onMode(index: number): void
  onTurn(steps: number): void
  onHub(down: boolean): void
}

const wrap = (value: number, span: number) => value - span * Math.round(value / span)

export class Dial {
  readonly element: HTMLElement
  private face: SVGSVGElement
  private wheel: SVGSVGElement
  private labels: SVGGElement[]
  private hub: HTMLButtonElement
  private hubLabel: HTMLElement
  private handlers: DialHandlers
  private count: number
  private position = 0
  private index = 0
  private angle = 0
  private carry = 0
  private detent = 12
  private speed = 0
  private frame = 0

  constructor(names: string[], handlers: DialHandlers) {
    this.handlers = handlers
    this.count = names.length
    const box = `${-RING_OUTER} ${-RING_OUTER} ${RING_OUTER * 2} ${RING_OUTER * 2}`

    this.labels = names.map((name) => s('g', { class: 'mode' }, s('text', { x: -LABEL_EDGE, y: 6, 'text-anchor': 'end' }, name)))
    this.face = s('svg', { viewBox: box, class: 'face' }, s('circle', { r: RING_OUTER, class: 'ring' }), ...this.labels)
    const ticks = Array.from({ length: TICKS }, (_, i) =>
      s('line', { x1: -WHEEL_OUTER + 10, x2: -WHEEL_OUTER + (i % 5 === 0 ? 34 : 22), transform: `rotate(${(i * 360) / TICKS})` }),
    )
    const grips = [0, 120, 240].map((turn) => s('circle', { cx: -88, r: 11, transform: `rotate(${turn})`, class: 'grip' }))
    this.wheel = s('svg', { viewBox: box, class: 'wheel' }, s('circle', { r: WHEEL_OUTER, class: 'disc' }), ...ticks, ...grips)
    const pointer = s('svg', { viewBox: box, class: 'pointer' }, s('path', { d: `M${-WHEEL_OUTER + 1} 0 l-13 8 v-16 z` }))

    this.hubLabel = h('span')
    this.hub = h('button', { type: 'button', className: 'hub' }, this.hubLabel)
    this.element = h('div', { className: 'dial' }, this.face as unknown as Node, this.wheel as unknown as Node, pointer as unknown as Node, this.hub)

    this.element.addEventListener('pointerdown', (event) => this.grab(event))
    this.hub.addEventListener('pointerdown', (event) => {
      event.preventDefault()
      event.stopPropagation()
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
    this.drawModes()
  }

  setHub(label: string) {
    this.hubLabel.textContent = label
  }

  setDetent(degrees: number) {
    this.detent = degrees
    this.carry = 0
    this.speed = 0
  }

  setIdle(idle: boolean) {
    this.element.classList.toggle('idle', idle)
  }

  select(index: number) {
    this.index = index
    this.glide(index)
  }

  private polar(event: PointerEvent) {
    const box = this.face.getBoundingClientRect()
    const scale = box.width / (RING_OUTER * 2)
    const x = event.clientX - box.left - box.width / 2
    const y = event.clientY - box.top - box.height / 2
    return { radius: Math.hypot(x, y) / scale, angle: (Math.atan2(-y, -x) * 180) / Math.PI }
  }

  private grab(event: PointerEvent) {
    const start = this.polar(event)
    if (this.element.classList.contains('idle') || start.radius > RING_OUTER) return
    event.preventDefault()
    if (start.radius > WHEEL_OUTER + 3) this.dragModes(event, start.angle)
    else if (start.radius > WHEEL_INNER - 8) this.dragWheel(event, start.angle)
  }

  private follow(event: PointerEvent, move: (event: PointerEvent) => void, end: () => void) {
    const { element } = this
    element.setPointerCapture(event.pointerId)
    const control = new AbortController()
    const only = (handler: (e: PointerEvent) => void) => (e: PointerEvent) => e.pointerId === event.pointerId && handler(e)
    const finish = only(() => {
      control.abort()
      end()
    })
    element.addEventListener('pointermove', only(move), { signal: control.signal })
    element.addEventListener('pointerup', finish, { signal: control.signal })
    element.addEventListener('pointercancel', finish, { signal: control.signal })
  }

  private dragWheel(event: PointerEvent, from: number) {
    cancelAnimationFrame(this.frame)
    let last = from
    let time = event.timeStamp
    this.speed = 0
    this.follow(
      event,
      (e) => {
        const { angle } = this.polar(e)
        const change = wrap(angle - last, 360)
        const elapsed = Math.max(1, e.timeStamp - time)
        this.speed = this.speed * 0.6 + (change / elapsed) * 0.4
        last = angle
        time = e.timeStamp
        this.turn(change)
      },
      () => {
        if (performance.now() - time > 60) this.speed = 0
        this.spin(performance.now())
      },
    )
  }

  private spin(before: number) {
    if (Math.abs(this.speed) < FLICK) return
    this.frame = requestAnimationFrame((now) => {
      const elapsed = Math.min(34, now - before)
      this.turn(this.speed * elapsed)
      this.speed *= FRICTION ** (elapsed / 16)
      this.spin(now)
    })
  }

  private turn(degrees: number) {
    this.angle += degrees
    this.carry += degrees
    this.wheel.style.transform = `rotate(${this.angle}deg)`
    const steps = Math.trunc(this.carry / this.detent)
    if (steps === 0) return
    this.carry -= steps * this.detent
    feel('tick')
    this.handlers.onTurn(steps)
  }

  private dragModes(event: PointerEvent, from: number) {
    cancelAnimationFrame(this.frame)
    let last = from
    let travel = 0
    let passed = Math.round(this.position)
    this.follow(
      event,
      (e) => {
        const { angle } = this.polar(e)
        const change = wrap(angle - last, 360)
        last = angle
        travel += Math.abs(change)
        this.position += change / MODE_GAP
        const nearest = Math.round(this.position)
        if (nearest !== passed) feel('detent')
        passed = nearest
        this.drawModes()
      },
      () => {
        const isTap = travel * 3.3 < TAP_SLOP
        const target = Math.round(isTap ? this.position - from / MODE_GAP : this.position)
        const next = ((target % this.count) + this.count) % this.count
        if (isTap) feel('detent')
        this.glide(target)
        if (next !== this.index) {
          this.index = next
          this.handlers.onMode(next)
        }
      },
    )
  }

  private glide(target: number) {
    cancelAnimationFrame(this.frame)
    const goal = this.position + wrap(target - this.position, this.count)
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) this.position = goal
    const step = () => {
      this.position += (goal - this.position) * 0.24
      if (Math.abs(goal - this.position) < 0.002) this.position = ((goal % this.count) + this.count) % this.count
      else this.frame = requestAnimationFrame(step)
      this.drawModes()
    }
    step()
  }

  private drawModes() {
    this.labels.forEach((label, i) => {
      const offset = wrap(i - this.position, this.count)
      label.setAttribute('transform', `rotate(${-offset * MODE_GAP})`)
      label.classList.toggle('chosen', Math.abs(offset) < 0.5)
      label.style.visibility = Math.abs(offset) > 3.3 ? 'hidden' : 'visible'
    })
  }
}
