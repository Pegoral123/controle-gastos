// Persistência em JSON local, sem Electron (testável com uma pasta temporária).
//
// Garantias:
// - Escrita atômica: grava em .tmp, faz fsync e rename. O arquivo final nunca fica pela metade.
// - Backup diário antes da primeira gravação do dia; mantém os 30 mais recentes.
// - Se o load falhar (JSON quebrado, inválido ou de versão futura), gravações ficam bloqueadas
//   até o usuário restaurar ou importar. O arquivo estragado nunca é sobrescrito sem cópia.
import fs from 'node:fs'
import path from 'node:path'
import type { BackupInfo, LoadResult, SaveResult } from '@shared/api'
import type { Db } from '@shared/schema'
import { createDefaultDb } from '@shared/defaults'
import { migrate } from '@shared/migrations'
import { todayIso } from '@shared/dates'
import { jsonErrorLocation } from '@shared/jsonError'

export const DATA_FILE = 'financas.json'
export const BACKUP_RETENTION = 30
const DAILY_RE = /^financas-(\d{4}-\d{2}-\d{2})\.json$/
const PRESERVED_RE =
  /^financas-(corrompido|antes-restaurar|antes-importar)-(\d{4}-\d{2}-\d{2})_(\d{2})(\d{2})(\d{2})\.json$/

export interface Storage {
  readonly dir: string
  readonly backupsDir: string
  load(): LoadResult
  save(data: unknown): SaveResult
  listBackups(): BackupInfo[]
  restore(fileName: string): LoadResult
  importContent(content: string): LoadResult
  exportContent(): string | null
  /** Último banco válido carregado ou gravado (só leitura). */
  current(): Db | null
  canSave(): boolean
}

function stamp(now: Date): string {
  const p = (n: number): string => String(n).padStart(2, '0')
  return `${todayIso(now)}_${p(now.getHours())}${p(now.getMinutes())}${p(now.getSeconds())}`
}

function renameWithRetry(from: string, to: string): void {
  // No Windows, antivírus ou indexador às vezes seguram o arquivo por alguns ms.
  for (let attempt = 0; ; attempt++) {
    try {
      fs.renameSync(from, to)
      return
    } catch (err) {
      const code = (err as NodeJS.ErrnoException).code
      if (attempt >= 5 || (code !== 'EPERM' && code !== 'EBUSY' && code !== 'EACCES')) throw err
      const until = Date.now() + 50 * (attempt + 1)
      while (Date.now() < until) {
        /* espera curta */
      }
    }
  }
}

export function writeAtomic(file: string, content: string): void {
  const tmp = `${file}.tmp`
  const fd = fs.openSync(tmp, 'w')
  try {
    fs.writeFileSync(fd, content, 'utf8')
    fs.fsyncSync(fd)
  } finally {
    fs.closeSync(fd)
  }
  renameWithRetry(tmp, file)
}

export function createStorage(dir: string, now: () => Date = () => new Date()): Storage {
  const file = path.join(dir, DATA_FILE)
  const backupsDir = path.join(dir, 'backups')
  let loadedOk = false
  let cache: Db | null = null

  fs.mkdirSync(backupsDir, { recursive: true })

  function serialize(db: Db): string {
    return JSON.stringify(db, null, 2) + '\n'
  }

  function listBackups(): BackupInfo[] {
    const out: BackupInfo[] = []
    for (const name of fs.readdirSync(backupsDir)) {
      const daily = DAILY_RE.exec(name)
      const preserved = PRESERVED_RE.exec(name)
      if (!daily && !preserved) continue
      const size = fs.statSync(path.join(backupsDir, name)).size
      if (daily) out.push({ fileName: name, date: daily[1]!, sizeBytes: size, kind: 'daily' })
      else if (preserved) {
        const [, , d, hh, mm] = preserved
        out.push({ fileName: name, date: `${d} ${hh}:${mm}`, sizeBytes: size, kind: 'preserved' })
      }
    }
    return out.sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0))
  }

  function latestDaily(): BackupInfo | undefined {
    return listBackups().find((b) => b.kind === 'daily')
  }

  function pruneBackups(): void {
    const daily = listBackups().filter((b) => b.kind === 'daily')
    for (const b of daily.slice(BACKUP_RETENTION)) {
      fs.rmSync(path.join(backupsDir, b.fileName), { force: true })
    }
  }

  function backupTodayIfNeeded(): void {
    if (!fs.existsSync(file)) return
    const target = path.join(backupsDir, `financas-${todayIso(now())}.json`)
    if (fs.existsSync(target)) return
    fs.copyFileSync(file, target)
    pruneBackups()
  }

  /** Copia o arquivo atual para uma cópia preservada (nunca apagada pela rotação). */
  function preserveCurrent(prefix: 'corrompido' | 'antes-restaurar' | 'antes-importar'): void {
    if (!fs.existsSync(file)) return
    fs.copyFileSync(file, path.join(backupsDir, `financas-${prefix}-${stamp(now())}.json`))
  }

  function parseContent(content: string): LoadResult {
    let raw: unknown
    try {
      raw = JSON.parse(content)
    } catch (err) {
      // o V8 nem sempre informa a posição; a linha vem do nosso localizador
      const loc = jsonErrorLocation(content)
      const where = loc ? ` (line ${loc.line} column ${loc.column})` : ''
      return {
        ok: false,
        reason: 'corrupt',
        message: `O arquivo não é um JSON válido${where}: ${(err as Error).message.split('\n')[0]}`
      }
    }
    const r = migrate(raw)
    if (!r.ok) return { ok: false, reason: r.reason, message: r.message }
    return r.migratedFrom
      ? { ok: true, db: r.db, migratedFrom: r.migratedFrom }
      : { ok: true, db: r.db }
  }

  function load(): LoadResult {
    loadedOk = false
    if (!fs.existsSync(file)) {
      const db = createDefaultDb()
      writeAtomic(file, serialize(db))
      loadedOk = true
      cache = db
      return { ok: true, db, createdNew: true }
    }
    const result = parseContent(fs.readFileSync(file, 'utf8'))
    if (!result.ok) {
      cache = null
      const latest = latestDaily()
      return latest ? { ...result, latestBackup: latest } : result
    }
    loadedOk = true
    cache = result.db
    if (result.migratedFrom) {
      // guarda a versão antiga antes de gravar no formato novo
      backupTodayIfNeeded()
      writeAtomic(file, serialize(result.db))
    }
    return result
  }

  function save(data: unknown): SaveResult {
    if (!loadedOk) {
      return {
        ok: false,
        message:
          'Gravação bloqueada: os dados não foram carregados com sucesso. Restaure um backup.'
      }
    }
    const r = migrate(data)
    if (!r.ok) return { ok: false, message: `Dados inválidos, nada foi gravado. ${r.message}` }
    try {
      backupTodayIfNeeded()
      writeAtomic(file, serialize(r.db))
      cache = r.db
      return { ok: true, savedAt: now().toISOString() }
    } catch (err) {
      return { ok: false, message: `Erro ao gravar: ${(err as Error).message}` }
    }
  }

  function restore(fileName: string): LoadResult {
    const known = listBackups().find((b) => b.fileName === fileName)
    if (!known) return { ok: false, reason: 'invalid', message: 'Backup não encontrado.' }
    const content = fs.readFileSync(path.join(backupsDir, known.fileName), 'utf8')
    const parsed = parseContent(content)
    if (!parsed.ok) {
      return { ...parsed, message: `Este backup também está com problema: ${parsed.message}` }
    }
    preserveCurrent(loadedOk ? 'antes-restaurar' : 'corrompido')
    writeAtomic(file, serialize(parsed.db))
    loadedOk = true
    cache = parsed.db
    return { ok: true, db: parsed.db }
  }

  function importContent(content: string): LoadResult {
    const parsed = parseContent(content)
    if (!parsed.ok) return parsed
    preserveCurrent(loadedOk ? 'antes-importar' : 'corrompido')
    writeAtomic(file, serialize(parsed.db))
    loadedOk = true
    cache = parsed.db
    return { ok: true, db: parsed.db }
  }

  function exportContent(): string | null {
    return cache ? serialize(cache) : null
  }

  return {
    dir,
    backupsDir,
    load,
    save,
    listBackups,
    restore,
    importContent,
    exportContent,
    current: () => cache,
    canSave: () => loadedOk
  }
}
