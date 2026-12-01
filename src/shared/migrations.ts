import { CURRENT_SCHEMA_VERSION } from './defaults'
import { parseDb, type Db } from './schema'

export type MigrateResult =
  | { ok: true; db: Db; migratedFrom?: number }
  | { ok: false; reason: 'invalid' | 'future-version'; message: string }

type Migration = (data: Record<string, unknown>) => Record<string, unknown>

/**
 * Migrações por versão: MIGRATIONS[n] leva um arquivo da versão n para n + 1.
 * Ao mudar o modelo: aumente CURRENT_SCHEMA_VERSION, escreva a migração aqui e um teste.
 */
const MIGRATIONS: Record<number, Migration> = {
  // v1 → v2: gasto ganha vencimento (dueDate) e data de pagamento (paidAt).
  // Na v1 a "data" de um gasto vindo de conta fixa era o vencimento; a de um gasto pago,
  // a melhor aproximação de quando foi pago.
  1: (data) => {
    const months = (data.months ?? {}) as Record<
      string,
      { expenses?: Array<Record<string, unknown>> }
    >
    for (const m of Object.values(months)) {
      for (const e of m.expenses ?? []) {
        if (e.recurringId && !e.dueDate) e.dueDate = e.date
        if (e.status === 'pago' && !e.paidAt) e.paidAt = e.date
      }
    }
    return data
  },
  // v2 → v3: moeda por período. Tudo o que já existe continua em real.
  2: (data) => {
    const settings = (data.settings ?? {}) as Record<string, unknown>
    if (!Array.isArray(settings.currencyChanges)) settings.currencyChanges = []
    return { ...data, settings }
  },
  // v3 → v4: entrada ganha data de recebimento (receivedAt). Para as já recebidas, a melhor
  // aproximação é a própria data da entrada.
  3: (data) => {
    const months = (data.months ?? {}) as Record<
      string,
      { incomes?: Array<Record<string, unknown>> }
    >
    for (const m of Object.values(months)) {
      for (const i of m.incomes ?? []) {
        if (i.received === true && !i.receivedAt) i.receivedAt = i.date
      }
    }
    return data
  },
  // v4 → v5: meta ganha completedIn. Regra nova: "Concluí" encerra a meta. A meta cujo último
  // andamento marcado (sem contar "sem avanço") é "Concluí" fica concluída naquele mês.
  4: (data) => {
    const months = (data.months ?? {}) as Record<
      string,
      { goalChecks?: Array<{ goalId?: unknown; status?: unknown }> }
    >
    const keys = Object.keys(months).sort()
    for (const g of (data.goals ?? []) as Array<Record<string, unknown>>) {
      if (g.completedIn) continue
      let last: { key: string; status: unknown } | null = null
      for (const k of keys) {
        const c = months[k]?.goalChecks?.find((x) => x.goalId === g.id)
        if (c && c.status !== 'sem_avanco') last = { key: k, status: c.status }
      }
      if (last?.status === 'concluida') g.completedIn = last.key
    }
    return data
  }
}

export function migrate(raw: unknown): MigrateResult {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    return { ok: false, reason: 'invalid', message: 'O arquivo não contém um objeto JSON.' }
  }
  let data = raw as Record<string, unknown>
  const version = data.schemaVersion
  if (typeof version !== 'number' || !Number.isInteger(version) || version < 1) {
    return { ok: false, reason: 'invalid', message: 'schemaVersion ausente ou inválido.' }
  }
  if (version > CURRENT_SCHEMA_VERSION) {
    return {
      ok: false,
      reason: 'future-version',
      message: `O arquivo é da versão ${version} do app, mas esta instalação entende até a ${CURRENT_SCHEMA_VERSION}. Atualize o app.`
    }
  }
  for (let v = version; v < CURRENT_SCHEMA_VERSION; v++) {
    const step = MIGRATIONS[v]
    if (!step) return { ok: false, reason: 'invalid', message: `Sem migração da versão ${v}.` }
    data = { ...step(data), schemaVersion: v + 1 }
  }
  const parsed = parseDb(data)
  if (!parsed.ok) return { ok: false, reason: 'invalid', message: parsed.message }
  return version === CURRENT_SCHEMA_VERSION
    ? { ok: true, db: parsed.db }
    : { ok: true, db: parsed.db, migratedFrom: version }
}
