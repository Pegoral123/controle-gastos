// Acesso ao processo principal. No app Electron vem do preload (window.api).
// Na prévia do navegador, uma implementação de demonstração guarda tudo no localStorage.
import type { Api, LoadResult, QuickEntry, QuickResult } from '@shared/api'
import type { Db } from '@shared/schema'
import { migrate } from '@shared/migrations'
import { todayIso } from '@shared/dates'
import { createDemoDb } from './demo'

export const isWebPreview = typeof window.api === 'undefined'

// muda quando os dados de demonstração mudam, para a prévia não reaproveitar dados antigos
const KEY = 'controle-gastos:demo-v3'

function download(content: string, name: string, type: string): void {
  const url = URL.createObjectURL(new Blob([content], { type }))
  const a = document.createElement('a')
  a.href = url
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

function readStore(): string | null {
  try {
    return localStorage.getItem(KEY)
  } catch {
    return null
  }
}

function writeStore(value: string): void {
  try {
    localStorage.setItem(KEY, value)
  } catch {
    /* prévia sem armazenamento: fica só em memória */
  }
}

export function resetDemo(): void {
  writeStore(JSON.stringify(createDemoDb()))
}

function createWebApi(): Api {
  let cache: Db | null = null
  let quickHandler: ((e: QuickEntry) => QuickResult) | null = null

  const parse = (content: string): LoadResult => {
    try {
      const r = migrate(JSON.parse(content))
      return r.ok ? { ok: true, db: r.db } : { ok: false, reason: r.reason, message: r.message }
    } catch (err) {
      return { ok: false, reason: 'corrupt', message: (err as Error).message }
    }
  }

  return {
    db: {
      async load() {
        const stored = readStore()
        if (!stored) {
          cache = createDemoDb()
          writeStore(JSON.stringify(cache))
          return { ok: true, db: cache, createdNew: true }
        }
        const r = parse(stored)
        if (r.ok) cache = r.db
        return r
      },
      async save(db) {
        const r = migrate(db)
        if (!r.ok) return { ok: false, message: r.message }
        cache = r.db
        writeStore(JSON.stringify(r.db))
        return { ok: true, savedAt: new Date().toISOString() }
      },
      saveSync(db) {
        const r = migrate(db)
        if (!r.ok) return { ok: false, message: r.message }
        cache = r.db
        writeStore(JSON.stringify(r.db))
        return { ok: true, savedAt: new Date().toISOString() }
      },
      async peek() {
        return cache
      }
    },
    backups: {
      async list() {
        return []
      },
      async restore() {
        return { ok: false, reason: 'invalid', message: 'Backups só existem no app instalado.' }
      },
      async openFolder() {}
    },
    transfer: {
      async exportJson() {
        if (!cache) return { ok: false }
        download(
          JSON.stringify(cache, null, 2),
          `financas-backup-${todayIso()}.json`,
          'application/json'
        )
        return { ok: true }
      },
      importJson() {
        return new Promise((resolve) => {
          const input = document.createElement('input')
          input.type = 'file'
          input.accept = '.json,application/json'
          input.onchange = async () => {
            const file = input.files?.[0]
            if (!file) return resolve({ ok: false, reason: 'cancelled' })
            const r = parse(await file.text())
            if (r.ok) {
              cache = r.db
              writeStore(JSON.stringify(r.db))
            }
            resolve(r)
          }
          input.click()
        })
      },
      async exportCsv(content, name) {
        download('﻿' + content, name, 'text/csv;charset=utf-8')
        return { ok: true }
      }
    },
    app: {
      async info() {
        return {
          version: 'prévia',
          dataPath: 'Navegador (localStorage)',
          isDev: false,
          platform: 'web',
          shortcut: 'Ctrl+Alt+G',
          shortcutRegistered: false
        }
      },
      async getLaunchAtLogin() {
        return false
      },
      async setLaunchAtLogin() {
        return false
      },
      onFlushRequest() {
        return () => {}
      },
      onQuickAdd(cb) {
        quickHandler = cb
        return () => {
          quickHandler = null
        }
      },
      onNavigate() {
        return () => {}
      }
    },
    quick: {
      async submit(entry) {
        return quickHandler ? quickHandler(entry) : { ok: false, message: 'App não está pronto.' }
      },
      close() {
        window.location.hash = '#/'
      }
    }
  }
}

export const api: Api = window.api ?? createWebApi()
