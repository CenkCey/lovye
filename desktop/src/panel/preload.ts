import { contextBridge, ipcRenderer } from 'electron'
import type { PanelBridge } from '../types.ts'

const panel: PanelBridge = {
  onState: (handler) => ipcRenderer.on('state', (_e, state) => handler(state)),
  ready: () => ipcRenderer.send('ready'),
  renew: () => ipcRenderer.send('renew'),
  forget: (key) => ipcRenderer.send('forget', key),
  setInternet: (on) => ipcRenderer.send('setInternet', on),
  setAutostart: (on) => ipcRenderer.send('setAutostart', on),
  setTurn: (turn) => ipcRenderer.send('setTurn', turn),
  setTelegram: (token) => ipcRenderer.send('setTelegram', token),
}

contextBridge.exposeInMainWorld('panel', panel)
