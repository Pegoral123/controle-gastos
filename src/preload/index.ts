// Ponte mínima e tipada entre a interface e o processo principal.
// Com sandbox ativo, este arquivo só pode usar 'electron' (os imports de tipo somem no build).
import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron'
import type { Api, QuickEntry, QuickResult } from '../shared/api'

function listen<T>(channel: string, handler: (payload: T) => void): () => void {
  const wrapped = (_e: IpcRendererEvent, payload: T): void => handler(payload)
  ipcRenderer.on(channel, wrapped)
  return () => ipcRenderer.removeListener(channel, wrapped)
}

const api: Api = {
  db: {
    load: () => ipcRenderer.invoke('db:load'),
    save: (db) => ipcRenderer.invoke('db:save', db),
    saveSync: (db) => ipcRenderer.sendSync('db:saveSync', db),
    peek: () => ipcRenderer.invoke('db:peek')
  },
  backups: {
    list: () => ipcRenderer.invoke('backups:list'),
    restore: (fileName) => ipcRenderer.invoke('backups:restore', fileName),
    openFolder: () => ipcRenderer.invoke('backups:openFolder')
  },
  transfer: {
    exportJson: () => ipcRenderer.invoke('transfer:exportJson'),
    importJson: () => ipcRenderer.invoke('transfer:importJson'),
    exportCsv: (content, defaultName) =>
      ipcRenderer.invoke('transfer:exportCsv', content, defaultName)
  },
  app: {
    info: () => ipcRenderer.invoke('app:info'),
    getLaunchAtLogin: () => ipcRenderer.invoke('app:getLaunchAtLogin'),
    setLaunchAtLogin: (enabled) => ipcRenderer.invoke('app:setLaunchAtLogin', enabled),
    onFlushRequest: (cb) =>
      listen<void>('app:flush-request', () => {
        void cb().finally(() => ipcRenderer.send('app:flushed'))
      }),
    onQuickAdd: (cb) =>
      listen<{ requestId: number; entry: QuickEntry }>('quick:add', ({ requestId, entry }) => {
        let result: QuickResult
        try {
          result = cb(entry)
        } catch (err) {
          result = { ok: false, message: (err as Error).message }
        }
        ipcRenderer.send('quick:result', { requestId, result })
      }),
    onNavigate: (cb) => listen<string>('app:navigate', cb)
  },
  quick: {
    submit: (entry) => ipcRenderer.invoke('quick:submit', entry),
    close: () => ipcRenderer.send('quick:close')
  }
}

contextBridge.exposeInMainWorld('api', api)
