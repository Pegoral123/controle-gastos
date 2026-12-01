import type { QuickEntry, QuickResult } from './api'
import type { Db } from './schema'
import { IsoDate, MonthKey } from './schema'
import { monthLabel, todayIso } from './dates'
import { newId } from './ids'
import { ensureMonth } from './month'

/**
 * Aplica um lançamento (do formulário ou da janela rápida) no banco. O lançamento vai para
 * `entry.monthKey`, criado com as contas fixas se ainda não existir. As datas não mudam o mês.
 */
export function applyEntry(db: Db, entry: QuickEntry, now?: Date): QuickResult {
  if (!(entry.amountCents > 0)) return { ok: false, message: 'Informe um valor maior que zero.' }
  const key = entry.monthKey
  if (!MonthKey.safeParse(key).success)
    return { ok: false, message: 'Escolha o mês do lançamento.' }
  if (!IsoDate.safeParse(entry.date).success) return { ok: false, message: 'Data inválida.' }
  if (db.months[key]?.closed) {
    return { ok: false, message: `${monthLabel(key)} está fechado. Reabra o mês para lançar.` }
  }
  const description = entry.description.trim()

  if (entry.kind === 'gasto') {
    if (!db.categories.some((c) => c.id === entry.categoryId)) {
      return { ok: false, message: 'Escolha uma categoria.' }
    }
    if (entry.dueDate && !IsoDate.safeParse(entry.dueDate).success) {
      return { ok: false, message: 'Vencimento inválido.' }
    }
    const m = ensureMonth(db, key, now)
    m.expenses.push({
      id: newId(),
      description,
      categoryId: entry.categoryId,
      amountCents: entry.amountCents,
      date: entry.date,
      ...(entry.dueDate ? { dueDate: entry.dueDate } : {}),
      status: entry.paid ? 'pago' : 'pendente',
      ...(entry.paid
        ? {
            paidAt:
              entry.paidAt && IsoDate.safeParse(entry.paidAt).success ? entry.paidAt : entry.date
          }
        : {}),
      paidBy: entry.paidBy,
      ...(entry.paidBy === 'outro' && entry.paidByName?.trim()
        ? { paidByName: entry.paidByName.trim() }
        : {}),
      ...(entry.note?.trim() ? { note: entry.note.trim() } : {})
    })
  } else if (entry.kind === 'entrada') {
    const m = ensureMonth(db, key, now)
    m.incomes.push({
      id: newId(),
      description: description || 'Entrada',
      amountCents: entry.amountCents,
      date: entry.date,
      received: entry.received,
      ...(entry.received ? { receivedAt: notAfterToday(entry.date, now) } : {}),
      ...(entry.note?.trim() ? { note: entry.note.trim() } : {})
    })
  } else {
    const m = ensureMonth(db, key, now)
    m.savings.push({
      id: newId(),
      description: description || (entry.type === 'deposito' ? 'Guardei' : 'Retirada'),
      amountCents: entry.amountCents,
      date: entry.date,
      type: entry.type
    })
  }
  return { ok: true, monthKey: key }
}

/** Recebimento não fica no futuro: uma entrada prevista para depois de hoje conta como hoje. */
function notAfterToday(date: string, now?: Date): string {
  const today = todayIso(now)
  return date > today ? today : date
}

export interface EntryRef {
  monthKey: string
  kind: QuickEntry['kind']
  id: string
}

function applyNote(target: { note?: string }, note: string | undefined): void {
  if (note === undefined) return
  const n = note.trim()
  if (n) target.note = n
  else delete target.note
}

/**
 * Edita um lançamento existente. Se o mês mudar, ele sai do mês antigo e vai para o novo
 * (mantendo id, ligação com conta fixa e observação). Meses fechados não podem ser alterados.
 */
export function updateEntry(db: Db, ref: EntryRef, entry: QuickEntry, now?: Date): QuickResult {
  if (entry.kind !== ref.kind)
    return { ok: false, message: 'Não dá para mudar o tipo do lançamento.' }
  if (!(entry.amountCents > 0)) return { ok: false, message: 'Informe um valor maior que zero.' }
  if (!MonthKey.safeParse(entry.monthKey).success)
    return { ok: false, message: 'Escolha o mês do lançamento.' }
  const source = db.months[ref.monthKey]
  if (!source) return { ok: false, message: 'Lançamento não encontrado.' }
  if (source.closed)
    return {
      ok: false,
      message: `${monthLabel(ref.monthKey)} está fechado. Reabra o mês para editar.`
    }
  if (db.months[entry.monthKey]?.closed) {
    return {
      ok: false,
      message: `${monthLabel(entry.monthKey)} está fechado. Reabra o mês para lançar.`
    }
  }
  const moving = entry.monthKey !== ref.monthKey
  const description = entry.description.trim()

  if (entry.kind === 'gasto') {
    const i = source.expenses.findIndex((x) => x.id === ref.id)
    const e = source.expenses[i]
    if (!e) return { ok: false, message: 'Lançamento não encontrado.' }
    if (!db.categories.some((c) => c.id === entry.categoryId))
      return { ok: false, message: 'Escolha uma categoria.' }
    if (entry.dueDate && !IsoDate.safeParse(entry.dueDate).success)
      return { ok: false, message: 'Vencimento inválido.' }
    e.description = description
    e.categoryId = entry.categoryId
    e.amountCents = entry.amountCents
    if (entry.dueDate) e.dueDate = entry.dueDate
    else delete e.dueDate
    e.status = entry.paid ? 'pago' : 'pendente'
    if (entry.paid)
      e.paidAt =
        entry.paidAt && IsoDate.safeParse(entry.paidAt).success
          ? entry.paidAt
          : (e.paidAt ?? entry.date)
    else delete e.paidAt
    e.paidBy = entry.paidBy
    if (entry.paidBy === 'outro' && entry.paidByName?.trim()) e.paidByName = entry.paidByName.trim()
    else delete e.paidByName
    applyNote(e, entry.note)
    if (moving) {
      source.expenses.splice(i, 1)
      ensureMonth(db, entry.monthKey, now).expenses.push(e)
    }
  } else if (entry.kind === 'entrada') {
    const i = source.incomes.findIndex((x) => x.id === ref.id)
    const inc = source.incomes[i]
    if (!inc) return { ok: false, message: 'Lançamento não encontrado.' }
    if (!IsoDate.safeParse(entry.date).success) return { ok: false, message: 'Data inválida.' }
    inc.description = description || 'Entrada'
    inc.amountCents = entry.amountCents
    inc.date = entry.date
    if (entry.received) {
      // continua recebida: mantém o dia do recebimento; acabou de ser recebida: usa a data
      if (!inc.received || !inc.receivedAt) inc.receivedAt = notAfterToday(entry.date, now)
    } else delete inc.receivedAt
    inc.received = entry.received
    applyNote(inc, entry.note)
    if (moving) {
      source.incomes.splice(i, 1)
      ensureMonth(db, entry.monthKey, now).incomes.push(inc)
    }
  } else {
    const i = source.savings.findIndex((x) => x.id === ref.id)
    const s = source.savings[i]
    if (!s) return { ok: false, message: 'Lançamento não encontrado.' }
    if (!IsoDate.safeParse(entry.date).success) return { ok: false, message: 'Data inválida.' }
    s.description = description || (entry.type === 'deposito' ? 'Guardei' : 'Retirada')
    s.amountCents = entry.amountCents
    s.date = entry.date
    s.type = entry.type
    if (moving) {
      source.savings.splice(i, 1)
      ensureMonth(db, entry.monthKey, now).savings.push(s)
    }
  }
  return { ok: true, monthKey: entry.monthKey }
}

const norm = (s: string): string => s.trim().toLocaleLowerCase('pt-BR')

/** Descrições de gastos já usadas, da mais recente para a mais antiga, sem repetir. */
export function knownDescriptions(db: Db, limit = 200): string[] {
  const seen = new Set<string>()
  const out: string[] = []
  for (const key of Object.keys(db.months).sort().reverse()) {
    for (const e of [...(db.months[key]?.expenses ?? [])].reverse()) {
      const d = e.description.trim()
      if (!d || seen.has(norm(d))) continue
      seen.add(norm(d))
      out.push(d)
      if (out.length >= limit) return out
    }
  }
  return out
}

/** Nomes já usados em "pago por outra pessoa", do mais recente para o mais antigo. */
export function knownPayers(db: Db): string[] {
  const seen = new Set<string>()
  const out: string[] = []
  for (const key of Object.keys(db.months).sort().reverse()) {
    for (const e of [...(db.months[key]?.expenses ?? [])].reverse()) {
      const n = e.paidByName?.trim()
      if (e.paidBy !== 'outro' || !n || seen.has(norm(n))) continue
      seen.add(norm(n))
      out.push(n)
    }
  }
  return out
}

/**
 * Categoria mais usada com essa descrição nos últimos `window` lançamentos dela.
 * Ex.: "Mercado" → Compras, usada nas últimas 4 vezes.
 */
export function suggestCategory(
  db: Db,
  description: string,
  window = 10
): { categoryId: string; times: number; total: number } | null {
  const target = norm(description)
  if (!target) return null
  const uses: string[] = []
  for (const key of Object.keys(db.months).sort().reverse()) {
    for (const e of [...(db.months[key]?.expenses ?? [])].reverse()) {
      if (norm(e.description) === target) uses.push(e.categoryId)
      if (uses.length >= window) break
    }
    if (uses.length >= window) break
  }
  if (!uses.length) return null
  const count = new Map<string, number>()
  for (const id of uses) count.set(id, (count.get(id) ?? 0) + 1)
  const [categoryId, times] = [...count.entries()].sort((a, b) => b[1] - a[1])[0]!
  if (!db.categories.some((c) => c.id === categoryId && !c.archived)) return null
  return { categoryId, times, total: uses.length }
}
