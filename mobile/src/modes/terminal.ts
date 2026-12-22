import { FitAddon } from '@xterm/addon-fit'
import { WebglAddon } from '@xterm/addon-webgl'
import { Terminal } from '@xterm/xterm'
import '@xterm/xterm/css/xterm.css'
import type { TerminalInfo } from '@lovye/shared'
import { h } from '../dom.ts'
import { watchGestures } from '../gestures.ts'
import type { Context, Key, Mode } from './mode.ts'

const THEME = {
  background: '#0c2426', foreground: '#e9ecdf', cursor: '#f5c431', cursorAccent: '#0c2426', selectionBackground: '#3d7d7588',
  black: '#0c2426', red: '#ef7565', green: '#8fcf9b', yellow: '#f5c431', blue: '#7fb6e6', magenta: '#d3a4dc', cyan: '#73d0c4', white: '#d8dfd2',
  brightBlack: '#6f918b', brightRed: '#ff9686', brightGreen: '#aee6b7', brightYellow: '#ffdb6b', brightBlue: '#a5d0f5', brightMagenta: '#e6c1ed', brightCyan: '#9be6dc', brightWhite: '#f8f7ec',
}

export function terminal(): Mode {
  let context: Context
  let term: Terminal
  let fit: FitAddon
  let tabs: HTMLElement
  let sessions: TerminalInfo[] = []
  let current = ''
  let ctrl = false
  let cleanup: (() => void)[] = []

  const write = (data: string) => {
    if (current) context.link.call('terminal.write', { id: current, data }).catch(context.report)
  }
  const edit = (text: string, back: number) => {
    let data = '\x7f'.repeat(back) + text.replaceAll('\n', '\r')
    if (ctrl && /^[a-z]$/i.test(text)) data = String.fromCharCode(text.toUpperCase().charCodeAt(0) - 64)
    ctrl = false
    drawKeys()
    write(data)
  }
  const drawKeys = () => {
    const key = (label: string, data: string): Key => ({ label, press: () => write(data) })
    context.setKeys([
      { label: 'Yaz', press: () => context.keyboard.open(edit) },
      { label: 'Ctrl', pressed: ctrl, press: () => ((ctrl = !ctrl), drawKeys()) },
      key('Tab', '\t'), key('Esc', '\x1b'), key('Ctrl C', '\x03'),
      key('←', '\x1b[D'), key('→', '\x1b[C'), key('|', '|'), key('\\', '\\'), key('~', '~'), key('-', '-'),
      { label: 'Kapat', press: () => current && context.link.call('terminal.close', { id: current }).catch(context.report) },
    ])
  }
  const drawTabs = () => {
    tabs.replaceChildren(
      ...sessions.map((s) => h('button', { type: 'button', aria: { pressed: String(s.id === current) }, onclick: () => void show(s.id) }, s.title)),
      h('button', { type: 'button', className: 'add', aria: { label: 'Yeni terminal' }, onclick: () => void choose() }, 'Yeni'),
    )
  }
  const show = async (id: string) => {
    current = id
    drawTabs()
    term.reset()
    const { cols, rows } = term
    try {
      term.write(await context.link.call('terminal.attach', { id, cols, rows }))
    } catch (error) {
      context.report(error)
    }
  }
  const start = async (shell: string) => {
    const { cols, rows } = term
    const info = await context.link.call('terminal.open', { shell, cols, rows })
    sessions.push(info)
    await show(info.id)
  }
  const choose = async () => {
    try {
      const shells = await context.link.call('terminal.shells')
      if (shells.length === 1) return await start(shells[0]!.id)
      tabs.replaceChildren(...shells.map((s) => h('button', { type: 'button', onclick: () => start(s.id).catch(context.report) }, s.title)))
    } catch (error) {
      context.report(error)
    }
  }

  return {
    name: 'Terminal',
    open(stage, ctx) {
      context = ctx
      ctrl = false
      tabs = h('div', { className: 'tabs' })
      const screen = h('div', { className: 'screen' })
      stage.append(h('div', { className: 'terminal' }, tabs, screen))
      term = new Terminal({ fontFamily: "'Overpass Mono Variable', monospace", fontSize: 13, lineHeight: 1.15, theme: THEME, disableStdin: true, cursorBlink: false, scrollback: 5000 })
      fit = new FitAddon()
      term.loadAddon(fit)
      term.open(screen)
      try {
        const renderer = new WebglAddon()
        renderer.onContextLoss(() => renderer.dispose())
        term.loadAddon(renderer)
      } catch {
        term.options.customGlyphs = false
      }
      let rest = 0
      const watcher = new ResizeObserver(() => {
        const { cols, rows } = term
        fit.fit()
        if (current && (cols !== term.cols || rows !== term.rows)) ctx.link.call('terminal.resize', { id: current, cols: term.cols, rows: term.rows }).catch(() => undefined)
      })
      watcher.observe(screen)
      cleanup = [
        () => watcher.disconnect(),
        ctx.link.on('output', ({ id, data }) => id === current && term.write(data)),
        ctx.link.on('exit', ({ id }) => {
          sessions = sessions.filter((s) => s.id !== id)
          if (id !== current) return drawTabs()
          current = ''
          const next = sessions.at(-1)
          if (next) void show(next.id)
          else {
            drawTabs()
            term.write('\r\n\x1b[33mTerminal kapandı. Yeni’ye dokun.\x1b[0m\r\n')
          }
        }),
        watchGestures(screen, {
          tap: () => ctx.keyboard.open(edit),
          move: (_dx, dy) => {
            rest -= dy
            const line = screen.clientHeight / term.rows
            const lines = Math.trunc(rest / line)
            rest -= lines * line
            if (lines) term.scrollLines(lines)
          },
        }),
      ]
      ctx.setHub('Enter')
      drawKeys()
      drawTabs()
      const begin = async () => {
        fit.fit()
        sessions = await ctx.link.call('terminal.list')
        const last = sessions.find((s) => s.id === current) ?? sessions.at(-1)
        if (last) await show(last.id)
        else await start('')
      }
      begin().catch(ctx.report)
    },
    close() {
      cleanup.forEach((stop) => stop())
      context.keyboard.close()
      term.dispose()
    },
    turn: (steps) => write((steps > 0 ? '\x1b[B' : '\x1b[A').repeat(Math.abs(steps))),
    hub: (down) => {
      if (down) write('\r')
    },
  }
}
