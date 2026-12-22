import { contextBridge, ipcRenderer } from 'electron'
import type { PanelBridge } from '../types.ts'

const panel: PanelBridge = {
  onState: (handler) => ipcRenderer.on('state', (_e, state) => handler(state)),
  onDesign: (handler) => ipcRenderer.on('design', (_e, design) => handler(design)),
  run: (op, args) => ipcRenderer.invoke('run', op, args),
  input: (message) => ipcRenderer.send('input', message),
  pickFolder: () => ipcRenderer.invoke('pickFolder'),
  tint: (symbol) => ipcRenderer.send('tint', symbol),
  ready: () => ipcRenderer.send('ready'),
  renew: () => ipcRenderer.send('renew'),
  forget: (key) => ipcRenderer.send('forget', key),
  setInternet: (on) => ipcRenderer.send('setInternet', on),
  setAutostart: (on) => ipcRenderer.send('setAutostart', on),
  setTurn: (turn) => ipcRenderer.send('setTurn', turn),
  setTelegram: (token) => ipcRenderer.send('setTelegram', token),
}

contextBridge.exposeInMainWorld('panel', panel)
