import { contextBridge, ipcRenderer } from 'electron'
import type { EngineBridge } from '../types.ts'

const bridge: EngineBridge = {
  config: () => ipcRenderer.invoke('config'),
  admit: (key, name, pair) => ipcRenderer.invoke('admit', key, name, pair),
  run: (op, args) => ipcRenderer.invoke('run', op, args),
  capture: (display) => ipcRenderer.invoke('capture', display),
  input: (message) => ipcRenderer.send('input', message),
  move: (dx, dy) => ipcRenderer.send('move', dx, dy),
  place: (x, y, display) => ipcRenderer.send('place', x, y, display),
  release: () => ipcRenderer.send('release'),
  openRead: (path) => ipcRenderer.invoke('openRead', path),
  read: (id) => ipcRenderer.invoke('read', id),
  openWrite: (dir, name) => ipcRenderer.invoke('openWrite', dir, name),
  write: (id, chunk) => ipcRenderer.invoke('write', id, chunk),
  finish: (id, complete) => ipcRenderer.invoke('finish', id, complete),
  status: (status) => ipcRenderer.send('status', status),
  answer: (id, reply) => ipcRenderer.send('answer', id, reply),
  onRequest: (handler) => ipcRenderer.on('request', (_e, id, request) => handler(id, request)),
  onOutput: (handler) => ipcRenderer.on('output', (_e, id, data) => handler(id, data)),
  onExit: (handler) => ipcRenderer.on('exit', (_e, id) => handler(id)),
  onEvent: (handler) => ipcRenderer.on('event', (_e, event) => handler(event)),
  onRevoke: (handler) => ipcRenderer.on('revoke', (_e, key) => handler(key)),
  onReload: (handler) => ipcRenderer.on('reload', () => handler()),
}

contextBridge.exposeInMainWorld('bridge', bridge)
