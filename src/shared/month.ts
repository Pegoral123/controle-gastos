// Ciclo de vida do mês: criação a partir das contas fixas, conversão de avulso em conta fixa,
// e alertas de vencimento.
import type { Db, Expense, Income, Month, Recurring, Section } from './schema'
import {
  addDays,
  addMonths,
  daysBetween,
  dateInMonth,
  monthKeyOf,
  nowStamp,
  splitKey,
  todayIso
} from './dates'
import { defaultSections } from './defaults'
import { newId } from './ids'

/** A conta fixa gera lançamento neste mês? */
export function recurringAppliesTo(r: Recurring, key: string): boolean {
  if (!r.active) return false
  if (key < r.startMonth) return false
  if (r.endMonth && key > r.endMonth) return false
  if (r.frequency === 'anual') return r.month === splitKey(key).month
  return true
}

export interface MonthPreview {
  incomes: Recurring[]
  expenses: Recurring[]
}

/** O que seria gerado ao abrir o mês (para mostrar antes de criar). */
export function previewMonth(db: Db, key: string): MonthPreview {
  const applies = db.recurring.filter((r) => recurringAppliesTo(r, key))
  return {
    incomes: applies.filter((r) => r.type === 'entrada'),
    expenses: applies.filter((r) => r.type === 'saida')
  }
}

/** Vencimento de uma conta fixa no mês `key` (pode cair no mês seguinte). */
export function dueDateFor(r: Recurring, key: string): string {
  return dateInMonth(r.dueNextMonth ? addMonths(key, 1) : key, r.dueDay ?? 1)
}

function expenseFrom(r: Recurring, key: string, now: Date): Expense {
  return {
    id: newId(),
    description: r.description,
    categoryId: r.categoryId ?? '',
    amountCents: r.amountCents,
    date: todayIso(now),
    dueDate: dueDateFor(r, key),
    status: 'pendente',
    paidBy: 'eu',
    recurringId: r.id
  }
}

function incomeFrom(r: Recurring, key: string): Income {
  return {
    id: newId(),
    description: r.description,
    amountCents: r.amountCents,
    date: dateInMonth(key, r.dueDay ?? 1),
    received: false,
    recurringId: r.id
  }
}

/**
 * Cria o mês uma única vez. Gera os lançamentos das contas fixas ativas (entradas como
 * "a receber", gastos como "a pagar"), as metas não arquivadas como "sem avanço"
 * e as seções iniciais do relatório.
 */
export function createMonth(
  db: Db,
  key: string,
  options: { fromRecurring?: boolean; now?: Date } = {}
): Month {
  const { fromRecurring = true, now = new Date() } = options
  const preview = fromRecurring ? previewMonth(db, key) : { incomes: [], expenses: [] }

  // metas concluídas antes deste mês não entram mais
  const goalChecks = db.goals
    .filter((g) => !g.archived && (!g.completedIn || key <= g.completedIn))
    .sort((a, b) => a.order - b.order)
    .map((g) => ({ goalId: g.id, status: 'sem_avanco' as const, note: '' }))

  return {
    incomes: preview.incomes.map((r) => incomeFrom(r, key)),
    expenses: preview.expenses.map((r) => expenseFrom(r, key, now)),
    savings: [],
    goalChecks,
    journal: { sections: defaultSections() },
    closed: false,
    createdAt: nowStamp(now)
  }
}

export interface SyncResult {
  added: string[]
  updated: string[]
  removed: string[]
}

/**
 * Leva uma conta fixa nova ou alterada para os meses já abertos, a partir de `fromKey`.
 * - mês aberto sem o lançamento dessa conta → adiciona;
 * - lançamento ainda a pagar / a receber → atualiza descrição, valor, categoria e vencimento;
 * - conta pausada ou fora da vigência → remove o lançamento se ainda estiver a pagar / a receber.
 * Meses fechados, meses anteriores a `fromKey` e lançamentos já pagos/recebidos não mudam.
 */
export function syncRecurringToOpenMonths(
  db: Db,
  r: Recurring,
  fromKey: string,
  now: Date = new Date()
): SyncResult {
  const out: SyncResult = { added: [], updated: [], removed: [] }
  for (const [key, m] of Object.entries(db.months).sort(([a], [b]) => (a < b ? -1 : 1))) {
    if (key < fromKey || m.closed) continue
    const applies = recurringAppliesTo(r, key)
    if (r.type === 'saida') {
      const i = m.expenses.findIndex((e) => e.recurringId === r.id)
      const e = m.expenses[i]
      if (!e) {
        if (applies) {
          m.expenses.push(expenseFrom(r, key, now))
          out.added.push(key)
        }
      } else if (e.status === 'pendente' && e.paidBy === 'eu') {
        if (!applies) {
          m.expenses.splice(i, 1)
          out.removed.push(key)
        } else {
          e.description = r.description
          e.amountCents = r.amountCents
          e.categoryId = r.categoryId ?? e.categoryId
          e.dueDate = dueDateFor(r, key)
          out.updated.push(key)
        }
      }
    } else {
      const i = m.incomes.findIndex((x) => x.recurringId === r.id)
      const inc = m.incomes[i]
      if (!inc) {
        if (applies) {
          m.incomes.push(incomeFrom(r, key))
          out.added.push(key)
        }
      } else if (!inc.received) {
        if (!applies) {
          m.incomes.splice(i, 1)
          out.removed.push(key)
        } else {
          inc.description = r.description
          inc.amountCents = r.amountCents
          inc.date = dateInMonth(key, r.dueDay ?? 1)
          out.updated.push(key)
        }
      }
    }
  }
  return out
}

/** Garante que o mês existe, criando com as contas fixas se precisar. Retorna o mês. */
export function ensureMonth(db: Db, key: string, now?: Date): Month {
  const existing = db.months[key]
  if (existing) return existing
  const m = createMonth(db, key, { now })
  db.months[key] = m
  return m
}

/**
 * Transforma um lançamento avulso em conta fixa. A conta começa no mês seguinte e o
 * lançamento original fica ligado a ela, então nada duplica neste mês.
 */
export function recurringFromEntry(
  entry: Income | Expense,
  kind: 'entrada' | 'saida',
  key: string
): Recurring {
  const due = 'dueDate' in entry ? entry.dueDate : undefined
  const day = Number((due ?? entry.date).slice(8, 10))
  return {
    id: newId(),
    description: entry.description.trim() || (kind === 'entrada' ? 'Entrada fixa' : 'Conta fixa'),
    type: kind,
    categoryId: 'categoryId' in entry ? entry.categoryId : undefined,
    amountCents: entry.amountCents,
    frequency: 'mensal',
    dueDay: day,
    ...(due && monthKeyOf(due) > key ? { dueNextMonth: true } : {}),
    startMonth: addMonths(key, 1),
    active: true
  }
}

export function isSectionEmpty(s: Section): boolean {
  return s.text.trim() === ''
}

export interface DueAlert {
  expense: Expense & { dueDate: string }
  /** Dias até vencer. Negativo = atrasada. */
  daysLeft: number
}

/** Meus gastos a pagar, com vencimento, atrasados ou que vencem nos próximos `days` dias. */
export function dueAlerts(m: Month, today: string, days = 3): DueAlert[] {
  const limit = addDays(today, days)
  return m.expenses
    .filter(
      (e): e is Expense & { dueDate: string } =>
        e.paidBy === 'eu' && e.status === 'pendente' && !!e.dueDate && e.dueDate <= limit
    )
    .map((e) => ({ expense: e, daysLeft: daysBetween(today, e.dueDate) }))
    .sort((a, b) => a.daysLeft - b.daysLeft)
}

/**
 * Quando uma meta é criada, ela entra nos meses abertos (não fechados) a partir do mês
 * atual, para aparecer no relatório sem precisar recriar o mês.
 */
export function addGoalToOpenMonths(db: Db, goalId: string, fromKey: string): void {
  const goal = db.goals.find((g) => g.id === goalId)
  for (const [key, m] of Object.entries(db.months)) {
    if (key < fromKey || m.closed) continue
    if (goal?.completedIn && key > goal.completedIn) continue
    if (!m.goalChecks.some((g) => g.goalId === goalId)) {
      m.goalChecks.push({ goalId, status: 'sem_avanco', note: '' })
    }
  }
}
