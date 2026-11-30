import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { BACKUP_RETENTION, createStorage, DATA_FILE } from '../store'
import { createDefaultDb } from '@shared/defaults'

let dir: string
const file = (): string => path.join(dir, DATA_FILE)
const day =
  (d: number): (() => Date) =>
  () =>
    new Date(2026, 0, d, 12, 0, 0)

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cg-test-'))
})
afterEach(() => {
  fs.rmSync(dir, { recursive: true, force: true })
})

describe('load', () => {
  it('cria o banco padrão quando o arquivo não existe', () => {
    const s = createStorage(dir)
    const r = s.load()
    expect(r).toMatchObject({ ok: true, createdNew: true })
    expect(fs.existsSync(file())).toBe(true)
    expect(s.canSave()).toBe(true)
  })

  it('JSON quebrado: retorna corrupt, bloqueia gravação e não sobrescreve', () => {
    fs.writeFileSync(file(), '{ "schemaVersion": 1, ')
    const s = createStorage(dir)
    expect(s.load()).toMatchObject({ ok: false, reason: 'corrupt' })
    expect(s.save(createDefaultDb())).toMatchObject({ ok: false })
    expect(fs.readFileSync(file(), 'utf8')).toBe('{ "schemaVersion": 1, ')
  })

  it('JSON válido mas fora do modelo: invalid', () => {
    fs.writeFileSync(file(), JSON.stringify({ schemaVersion: 1, months: 'x' }))
    expect(createStorage(dir).load()).toMatchObject({ ok: false, reason: 'invalid' })
  })

  it('versão futura: future-version', () => {
    fs.writeFileSync(file(), JSON.stringify({ ...createDefaultDb(), schemaVersion: 7 }))
    expect(createStorage(dir).load()).toMatchObject({ ok: false, reason: 'future-version' })
  })

  it('em falha, indica o backup diário mais recente', () => {
    const s = createStorage(dir, day(1))
    s.load()
    s.save(createDefaultDb()) // cria backup do dia 1
    fs.writeFileSync(file(), 'lixo')
    const r = createStorage(dir, day(2)).load()
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.latestBackup?.fileName).toBe('financas-2026-01-01.json')
  })
})

describe('save', () => {
  it('grava de forma atômica (sem sobrar .tmp) e valida antes', () => {
    const s = createStorage(dir)
    s.load()
    const db = createDefaultDb()
    db.settings.theme = 'dark'
    expect(s.save(db).ok).toBe(true)
    expect(fs.existsSync(file() + '.tmp')).toBe(false)
    expect(JSON.parse(fs.readFileSync(file(), 'utf8')).settings.theme).toBe('dark')

    const before = fs.readFileSync(file(), 'utf8')
    const bad = { ...db, settings: { ...db.settings, theme: 'roxo' } }
    expect(s.save(bad).ok).toBe(false)
    expect(fs.readFileSync(file(), 'utf8')).toBe(before)
  })

  it('faz um backup por dia, antes da primeira gravação, com o conteúdo anterior', () => {
    let d = 1
    const s = createStorage(dir, () => new Date(2026, 0, d, 12))
    s.load()
    const original = fs.readFileSync(file(), 'utf8')
    const db = createDefaultDb()
    s.save(db)
    s.save(db)
    expect(s.listBackups().map((b) => b.fileName)).toEqual(['financas-2026-01-01.json'])
    expect(fs.readFileSync(path.join(s.backupsDir, 'financas-2026-01-01.json'), 'utf8')).toBe(
      original
    )
    d = 2
    s.save(db)
    expect(s.listBackups()).toHaveLength(2)
  })

  it(`mantém só os ${BACKUP_RETENTION} backups diários mais recentes e nunca apaga os preservados`, () => {
    let d = 0
    const s = createStorage(dir, () => new Date(2026, 0, 1 + d, 12))
    s.load()
    // um backup preservado (como o de um arquivo corrompido)
    fs.writeFileSync(path.join(s.backupsDir, 'financas-corrompido-2025-12-31_101010.json'), '{}')
    for (d = 0; d < BACKUP_RETENTION + 5; d++) s.save(createDefaultDb())
    const list = s.listBackups()
    expect(list.filter((b) => b.kind === 'daily')).toHaveLength(BACKUP_RETENTION)
    expect(list.some((b) => b.fileName === 'financas-corrompido-2025-12-31_101010.json')).toBe(true)
    // os mais antigos saíram
    expect(list.some((b) => b.fileName === 'financas-2026-01-01.json')).toBe(false)
  })
})

describe('restore e import', () => {
  it('restaura um backup guardando antes o arquivo corrompido', () => {
    const s1 = createStorage(dir, day(1))
    s1.load()
    const db = createDefaultDb()
    db.settings.theme = 'light'
    s1.save(db) // backup do dia 1 = banco padrão; arquivo = tema claro
    fs.writeFileSync(file(), 'quebrado')

    const s2 = createStorage(dir, day(2))
    expect(s2.load().ok).toBe(false)
    const r = s2.restore('financas-2026-01-01.json')
    expect(r.ok).toBe(true)
    expect(s2.canSave()).toBe(true)
    const preserved = s2.listBackups().filter((b) => b.kind === 'preserved')
    expect(preserved).toHaveLength(1)
    expect(preserved[0]?.fileName).toMatch(/^financas-corrompido-2026-01-02_/)
    expect(fs.readFileSync(path.join(s2.backupsDir, preserved[0]!.fileName), 'utf8')).toBe(
      'quebrado'
    )
  })

  it('recusa nome de arquivo que não veio da lista (sem acesso a caminhos arbitrários)', () => {
    const s = createStorage(dir)
    s.load()
    expect(s.restore('../financas.json')).toMatchObject({ ok: false })
    expect(s.restore('/etc/passwd')).toMatchObject({ ok: false })
  })

  it('importa um JSON válido e recusa um inválido sem tocar no atual', () => {
    const s = createStorage(dir)
    s.load()
    const before = fs.readFileSync(file(), 'utf8')
    expect(s.importContent('{"a":1}').ok).toBe(false)
    expect(fs.readFileSync(file(), 'utf8')).toBe(before)

    const other = createDefaultDb()
    other.settings.theme = 'dark'
    expect(s.importContent(JSON.stringify(other)).ok).toBe(true)
    expect(s.current()?.settings.theme).toBe('dark')
    expect(s.listBackups().some((b) => b.fileName.startsWith('financas-antes-importar-'))).toBe(
      true
    )
  })
})
