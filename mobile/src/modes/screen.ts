import type { DisplayInfo } from '@lovye/shared'
import { h } from '../dom.ts'
import { watchGestures } from '../gestures.ts'
import { feel } from '../native.ts'
import type { Context, Mode } from './mode.ts'

const MAX_ZOOM = 6

let chosenWindow: { id: string; title: string } | null = null

export function viewWindow(window: { id: string; title: string }) {
  chosenWindow = window
}

export async function takeShot(context: Context, id: string): Promise<void> {
  const path = await context.link.call('screen.shot', { id })
  context.say('Bilgisayarda Resimler, Lövye klasörüne kaydedildi')
  await context.link.download(path, () => undefined)
}

export function screen(): Mode {
  let context: Context
  let video: HTMLVideoElement
  let frame: HTMLElement
  let displays: DisplayInfo[] = []
  let display = ''
  let sharp = false
  let wide = false
  let zoom = 1
  let offset = { x: 0, y: 0 }
  let pressing = false
  let cleanup: (() => void)[] = []

  const primary = () => (displays.find((d) => d.primary) ?? displays[0])?.id ?? ''
  const picture = () => {
    const { clientWidth: w, clientHeight: hh } = frame
    const ratio = video.videoWidth / video.videoHeight || 16 / 9
    const width = Math.min(w, hh * ratio)
    return { width, height: width / ratio, left: (w - width) / 2, top: (hh - width / ratio) / 2 }
  }
  const place = (x: number, y: number) => {
    const { width, height, left, top } = picture()
    context.link.place(((x - offset.x) / zoom - left) / width, ((y - offset.y) / zoom - top) / height)
  }
  const draw = () => {
    const { clientWidth: w, clientHeight: hh } = frame
    offset.x = Math.min(0, Math.max(w * (1 - zoom), offset.x))
    offset.y = Math.min(0, Math.max(hh * (1 - zoom), offset.y))
    video.style.transform = `translate(${offset.x}px, ${offset.y}px) scale(${zoom})`
  }
  const click = (b: 0 | 1) => {
    feel('press')
    context.link.input({ t: 'button', b, down: true })
    context.link.input({ t: 'button', b, down: false })
  }
  const edit = (text: string, back: number) => context.link.input({ t: 'text', s: text, back })
  const start = async () => {
    frame.classList.add('waiting')
    await context.link.call('screen.start', { id: display, sharp })
    await video.play().catch(() => undefined)
  }
  const drawKeys = (): void =>
    context.setKeys([
      { label: wide ? 'Kadranı göster' : 'Tam ekran', pressed: wide, press: () => ((wide = !wide), context.setWide(wide), drawKeys(), draw()) },
      { label: 'Sağ tık', press: () => click(1) },
      { label: 'Yaz', press: () => context.keyboard.open(edit) },
      { label: 'Görüntü al', press: () => void takeShot(context, display).catch(context.report) },
      ...(display.startsWith('window:') ? [{ label: 'Bütün ekran', press: () => ((display = primary()), drawKeys(), void start().catch(context.report)) }] : []),
      { label: sharp ? 'Akıcı görüntü' : 'Net görüntü', press: () => ((sharp = !sharp), drawKeys(), void start().catch(context.report)) },
      { label: video.muted ? 'Sesi aç' : 'Sesi kapat', press: () => ((video.muted = !video.muted), drawKeys()) },
      ...displays.filter(() => displays.length > 1).map((d) => ({
        label: d.name,
        pressed: d.id === display,
        press: () => ((display = d.id), drawKeys(), void start().catch(context.report)),
      })),
    ])

  return {
    name: 'Ekran',
    detent: 5,
    open(stage, ctx) {
      context = ctx
      wide = false
      zoom = 1
      offset = { x: 0, y: 0 }
      video = h('video', { muted: true, autoplay: true, playsInline: true, disablePictureInPicture: true })
      video.setAttribute('playsinline', '')
      frame = h('div', { className: 'mirror waiting' }, video, h('p', {}, 'Ekran açılıyor'))
      stage.append(frame)
      video.srcObject = ctx.link.stream
      video.onplaying = video.onresize = () => frame.classList.remove('waiting')
      cleanup = [
        ctx.link.on('video', (stream) => (video.srcObject = stream)),
        watchGestures(frame, {
          tap: (fingers, at) => {
            if (fingers === 1) place(at.x, at.y)
            click(fingers === 2 ? 1 : 0)
          },
          hold: (at) => {
            place(at.x, at.y)
            click(1)
          },
          move: (_dx, _dy, at) => {
            place(at.x, at.y)
            if (pressing) return
            pressing = true
            ctx.link.input({ t: 'button', b: 0, down: true })
          },
          dragEnd: () => {
            if (pressing) ctx.link.input({ t: 'button', b: 0, down: false })
            pressing = false
          },
          pan: (dx, dy, spread, center) => {
            const next = Math.min(MAX_ZOOM, Math.max(1, zoom * spread))
            const change = next / zoom
            offset.x = center.x - (center.x - offset.x) * change + dx
            offset.y = center.y - (center.y - offset.y) * change + dy
            zoom = next
            draw()
          },
        }),
      ]
      ctx.setHub('Tıkla')
      drawKeys()
      const begin = async () => {
        displays = await ctx.link.call('screen.list')
        if (chosenWindow) {
          display = `window:${chosenWindow.id}`
          await ctx.link.call('windows.act', { id: chosenWindow.id, action: 'focus' })
          ctx.say(chosenWindow.title)
          chosenWindow = null
        } else if (!displays.some((d) => d.id === display)) display = primary()
        drawKeys()
        await start()
      }
      begin().catch(ctx.report)
    },
    close() {
      cleanup.forEach((stop) => stop())
      context.keyboard.close()
      video.srcObject = null
      if (context.link.state === 'online') context.link.call('screen.stop').catch(() => undefined)
    },
    turn: (steps) => context.link.input({ t: 'wheel', x: 0, y: -steps * 40 }),
    hub: (down) => context.link.input({ t: 'button', b: 0, down }),
  }
}
