// Contrato entre o renderer e o processo principal (window.api).
import type { Db } from './schema'

export interface BackupInfo {
  fileName: string
  /** YYYY-MM-DD para backups diários; data e hora para os preservados. */
  date: string
  sizeBytes: number
  /** daily = rotação dos 30; preserved = cópia de segurança que nunca é apagada sozinha. */
  kind: 'daily' | 'preserved'
}

export type LoadResult =
  | { ok: true; db: Db; migratedFrom?: number; createdNew?: boolean }
  | {
      ok: false
      reason: 'corrupt' | 'invalid' | 'future-version'
      message: string
      latestBackup?: BackupInfo
    }

export type SaveResult = { ok: true; savedAt: string } | { ok: false; message: string }

/**
 * Lançamento vindo do formulário ou da janela rápida. `monthKey` é o mês a que ele pertence:
 * nenhuma data muda o mês (a fatura de novembro pode vencer em dezembro e continua em novembro).
 */
export type QuickEntry =
  | {
      kind: 'gasto'
      monthKey: string
      note?: string
      description: string
      amountCents: number
      /** dia do lançamento */
      date: string
      dueDate?: string
      paid: boolean
      paidAt?: string
      categoryId: string
      paidBy: 'eu' | 'outro'
      paidByName?: string
    }
  | {
      kind: 'entrada'
      monthKey: string
      note?: string
      description: string
      amountCents: number
      date: string
      received: boolean
    }
  | {
      kind: 'guardei'
      monthKey: string
      note?: string
      description: string
      amountCents: number
      date: string
      type: 'deposito' | 'retirada'
    }

export type QuickResult = { ok: true; monthKey: string } | { ok: false; message: string }

export interface AppInfo {
  version: string
  dataPath: string
  isDev: boolean
  platform: string
  shortcut: string
  shortcutRegistered: boolean
}

export interface Api {
  db: {
    load(): Promise<LoadResult>
    /** O main valida com zod de novo antes de gravar. */
    save(db: Db): Promise<SaveResult>
    /** Gravação síncrona de emergência, usada só quando a janela está sendo descarregada. */
    saveSync(db: Db): SaveResult
    /** Último estado salvo, só leitura (usado pela janela de lançamento rápido). */
    peek(): Promise<Db | null>
  }
  backups: {
    list(): Promise<BackupInfo[]>
    /** Aceita só um fileName que veio de list(). */
    restore(fileName: string): Promise<LoadResult>
    openFolder(): Promise<void>
  }
  transfer: {
    exportJson(): Promise<{ ok: boolean; path?: string }>
    importJson(): Promise<LoadResult | { ok: false; reason: 'cancelled' }>
    exportCsv(content: string, defaultName: string): Promise<{ ok: boolean; path?: string }>
  }
  app: {
    info(): Promise<AppInfo>
    getLaunchAtLogin(): Promise<boolean>
    setLaunchAtLogin(enabled: boolean): Promise<boolean>
    /** O main pede para gravar o pendente antes de fechar. */
    onFlushRequest(cb: () => Promise<void>): () => void
    /** Lançamentos vindos da janela rápida chegam na janela principal por aqui. */
    onQuickAdd(cb: (entry: QuickEntry) => QuickResult): () => void
    /** Navegação pedida pelo main (menu da bandeja). */
    onNavigate(cb: (path: string) => void): () => void
  }
  quick: {
    submit(entry: QuickEntry): Promise<QuickResult>
    close(): void
  }
}
