import { existsSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { spawn, type IPty } from 'node-pty'
import { randomId, type TerminalInfo } from '@lovye/shared'

const REPLAY_LIMIT = 200_000
const FLUSH_MS = 6

interface Shell {
  id: string
  title: string
  file: string
  args: string[]
}

interface Session {
  info: TerminalInfo
  pty: IPty
  replay: string
  pending: string
}

function onPath(file: string): boolean {
  return (process.env.PATH ?? '').split(process.platform === 'win32' ? ';' : ':').some((dir) => dir && existsSync(join(dir, file)))
}

function availableShells(): Shell[] {
  if (process.platform !== 'win32') return [{ id: 'sh', title: 'Kabuk', file: 'bash', args: ['--norc'] }]
  const shells: Shell[] = []
  if (onPath('pwsh.exe')) shells.push({ id: 'pwsh', title: 'PowerShell 7', file: 'pwsh.exe', args: ['-NoLogo'] })
  shells.push({ id: 'powershell', title: 'PowerShell', file: 'powershell.exe', args: ['-NoLogo'] })
  shells.push({ id: 'cmd', title: 'Komut İstemi', file: 'cmd.exe', args: [] })
  if (onPath('wsl.exe')) shells.push({ id: 'wsl', title: 'WSL', file: 'wsl.exe', args: ['~'] })
  return shells
}

export class Terminals {
  private sessions = new Map<string, Session>()
  private available = availableShells()
  private onOutput: (id: string, data: string) => void
  private onExit: (id: string) => void

  constructor(onOutput: (id: string, data: string) => void, onExit: (id: string) => void) {
    this.onOutput = onOutput
    this.onExit = onExit
  }

  shells(): TerminalInfo[] {
    return this.available.map(({ id, title }) => ({ id, title }))
  }

  list(): TerminalInfo[] {
    return [...this.sessions.values()].map((s) => s.info)
  }

  open(shellId: string, cols: number, rows: number): TerminalInfo {
    const shell = this.available.find((s) => s.id === shellId) ?? this.available[0]!
    const pty = spawn(shell.file, shell.args, { name: 'xterm-256color', cols, rows, cwd: homedir(), env: process.env as Record<string, string> })
    const session: Session = { info: { id: randomId(6), title: shell.title }, pty, replay: '', pending: '' }
    const { id } = session.info
    this.sessions.set(id, session)
    pty.onData((data) => {
      if (!session.pending) setTimeout(() => this.flush(session), FLUSH_MS)
      session.pending += data
    })
    pty.onExit(() => {
      this.flush(session)
      this.sessions.delete(id)
      this.onExit(id)
    })
    return session.info
  }

  attach(id: string, cols: number, rows: number): string {
    const session = this.get(id)
    this.flush(session)
    this.resize(id, cols, rows)
    return session.replay
  }

  write(id: string, data: string) {
    this.get(id).pty.write(data)
  }

  resize(id: string, cols: number, rows: number) {
    this.get(id).pty.resize(Math.max(20, Math.min(cols, 400)), Math.max(4, Math.min(rows, 200)))
  }

  close(id: string) {
    this.get(id).pty.kill()
  }

  closeAll() {
    for (const session of this.sessions.values()) session.pty.kill()
  }

  private flush(session: Session) {
    if (!session.pending) return
    const data = session.pending
    session.pending = ''
    session.replay = (session.replay + data).slice(-REPLAY_LIMIT)
    this.onOutput(session.info.id, data)
  }

  private get(id: string): Session {
    const session = this.sessions.get(id)
    if (!session) throw new Error('Bu terminal kapanmış.')
    return session
  }
}
