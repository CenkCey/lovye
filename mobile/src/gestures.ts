export interface Point {
  id: number
  x: number
  y: number
}

export interface GestureHandlers {
  tap?(fingers: number, at: Point): void
  hold?(at: Point): void
  dragStart?(at: Point): void
  move?(dx: number, dy: number, at: Point, elapsed: number): void
  dragEnd?(): void
  pan?(dx: number, dy: number, spread: number, center: { x: number; y: number }): void
  swipe?(direction: 'up' | 'down' | 'left' | 'right'): void
}

const TAP_TIME = 230
const HOLD_TIME = 480
const SLOP = 7
const SWIPE = 44

export function watchGestures(surface: HTMLElement, handlers: GestureHandlers): () => void {
  const control = new AbortController()
  const { signal } = control
  const points = new Map<number, Point>()
  let most = 0
  let started = 0
  let travel = 0
  let last = 0
  let isDragging = false
  let isHeld = false
  let lastTap = 0
  let sum = { x: 0, y: 0 }
  let holdTimer: ReturnType<typeof setTimeout>

  const local = (event: PointerEvent): Point => {
    const box = surface.getBoundingClientRect()
    return { id: event.pointerId, x: event.clientX - box.left, y: event.clientY - box.top }
  }
  const pair = () => {
    const [a, b] = [...points.values()] as [Point, Point]
    return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, spread: Math.hypot(a.x - b.x, a.y - b.y) }
  }

  const down = (event: PointerEvent) => {
    event.preventDefault()
    surface.setPointerCapture(event.pointerId)
    const point = local(event)
    points.set(event.pointerId, point)
    if (points.size === 1) {
      most = 0
      started = event.timeStamp
      travel = 0
      isDragging = false
      isHeld = false
      sum = { x: 0, y: 0 }
      last = event.timeStamp
      holdTimer = setTimeout(() => {
        if (travel < SLOP && points.size === 1 && handlers.hold) {
          isHeld = true
          handlers.hold(point)
        }
      }, HOLD_TIME)
    } else clearTimeout(holdTimer)
    most = Math.max(most, points.size)
  }

  const move = (event: PointerEvent) => {
    const before = points.get(event.pointerId)
    if (!before) return
    const point = local(event)
    const dx = point.x - before.x
    const dy = point.y - before.y
    travel += Math.hypot(dx, dy)
    if (travel >= SLOP) clearTimeout(holdTimer)

    if (points.size === 2 && most === 2) {
      const old = pair()
      points.set(event.pointerId, point)
      const now = pair()
      handlers.pan?.(now.x - old.x, now.y - old.y, old.spread > 0 ? now.spread / old.spread : 1, now)
      return
    }
    points.set(event.pointerId, point)
    if (most >= 3) {
      sum.x += dx / points.size
      sum.y += dy / points.size
      return
    }
    if (most !== 1 || isHeld) return
    if (!isDragging && travel >= SLOP) {
      isDragging = true
      if (started - lastTap < 280) handlers.dragStart?.(point)
    }
    handlers.move?.(dx, dy, point, Math.max(1, event.timeStamp - last))
    last = event.timeStamp
  }

  const up = (event: PointerEvent) => {
    const point = points.get(event.pointerId)
    if (!point) return
    points.delete(event.pointerId)
    if (points.size > 0) return
    clearTimeout(holdTimer)
    if (most >= 3 && Math.hypot(sum.x, sum.y) > SWIPE) {
      const isSideways = Math.abs(sum.x) > Math.abs(sum.y)
      handlers.swipe?.(isSideways ? (sum.x > 0 ? 'right' : 'left') : sum.y > 0 ? 'down' : 'up')
    } else if (!isDragging && !isHeld && travel < SLOP * most && event.timeStamp - started < TAP_TIME) {
      lastTap = event.timeStamp
      handlers.tap?.(most, point)
    }
    handlers.dragEnd?.()
  }

  const cancel = (event: PointerEvent) => {
    points.delete(event.pointerId)
    clearTimeout(holdTimer)
    if (points.size === 0) handlers.dragEnd?.()
  }

  surface.addEventListener('pointerdown', down, { signal })
  surface.addEventListener('pointermove', move, { signal })
  surface.addEventListener('pointerup', up, { signal })
  surface.addEventListener('pointercancel', cancel, { signal })
  return () => {
    clearTimeout(holdTimer)
    control.abort()
  }
}
