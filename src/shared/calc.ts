// Todos os valores derivados. Nada disso é salvo: é sempre recalculado a partir dos lançamentos.
import type { Db, Month } from './schema'
import { addMonths } from './dates'
import type { Currency } from './money'
import { currencyFor } from './currency'

const sum = (xs: number[]): number => xs.reduce((a, b) => a + b, 0)

export interface MonthTotals {
  /** Todas as entradas do mês, recebidas ou não. */
  entradasPrevistas: number
  /** Só as entradas marcadas como recebidas. */
  entradasRecebidas: number
  /** Gastos pagos por mim, pendentes ou pagos. */
  saidasPrevistas: number
  /** Gastos pagos por mim já marcados como pagos. */
  saidasPagas: number
  /** Quanto ainda falta pagar (meus gastos pendentes). */
  pendente: number
  /** Gastos pagos por outra pessoa: aparecem no mês, mas não entram nas saídas. */
  pagoPorOutros: number
  depositos: number
  retiradas: number
  /** depósitos − retiradas */
  guardado: number
  /** entradas previstas − saídas previstas − guardado */
  sobraPrevista: number
  /** entradas recebidas − saídas pagas − guardado */
  sobraRealizada: number
  /** (saídas previstas + guardado) / entradas previstas, de 0 a 1+. null se não há entrada. */
  comprometido: number | null
}

export function monthTotals(m: Month): MonthTotals {
  const mine = m.expenses.filter((e) => e.paidBy === 'eu')
  const entradasPrevistas = sum(m.incomes.map((i) => i.amountCents))
  const entradasRecebidas = sum(m.incomes.filter((i) => i.received).map((i) => i.amountCents))
  const saidasPrevistas = sum(mine.map((e) => e.amountCents))
  const saidasPagas = sum(mine.filter((e) => e.status === 'pago').map((e) => e.amountCents))
  const pagoPorOutros = sum(
    m.expenses.filter((e) => e.paidBy === 'outro').map((e) => e.amountCents)
  )
  const depositos = sum(m.savings.filter((s) => s.type === 'deposito').map((s) => s.amountCents))
  const retiradas = sum(m.savings.filter((s) => s.type === 'retirada').map((s) => s.amountCents))
  const guardado = depositos - retiradas
  return {
    entradasPrevistas,
    entradasRecebidas,
    saidasPrevistas,
    saidasPagas,
    pendente: saidasPrevistas - saidasPagas,
    pagoPorOutros,
    depositos,
    retiradas,
    guardado,
    sobraPrevista: entradasPrevistas - saidasPrevistas - guardado,
    sobraRealizada: entradasRecebidas - saidasPagas - guardado,
    comprometido:
      entradasPrevistas > 0 ? (saidasPrevistas + Math.max(guardado, 0)) / entradasPrevistas : null
  }
}

/**
 * Saldo guardado acumulado até `key`, separado por moeda (não há conversão).
 * A moeda do mês `key` vem primeiro; as outras, na ordem em que apareceram.
 */
export function savedAccumulatedByCurrency(
  db: Db,
  key: string
): Array<{ currency: Currency; cents: number }> {
  const totals = new Map<Currency, number>()
  for (const [k, m] of Object.entries(db.months).sort(([a], [b]) => (a < b ? -1 : 1))) {
    if (k > key) continue
    const c = currencyFor(db, k)
    totals.set(c, (totals.get(c) ?? 0) + monthTotals(m).guardado)
  }
  const main = currencyFor(db, key)
  const list = [...totals.entries()].map(([currency, cents]) => ({ currency, cents }))
  const first = list.find((x) => x.currency === main) ?? { currency: main, cents: 0 }
  return [first, ...list.filter((x) => x.currency !== main)]
}

/** Saldo guardado acumulado na moeda do mês `key` (soma só os meses dessa moeda). */
export function savedAccumulated(db: Db, key: string): number {
  return savedAccumulatedByCurrency(db, key)[0]?.cents ?? 0
}

/** Meus gastos (pagos por mim) somados por categoria, do maior para o menor. */
export function totalsByCategory(m: Month): Array<{ categoryId: string; cents: number }> {
  const map = new Map<string, number>()
  for (const e of m.expenses) {
    if (e.paidBy !== 'eu') continue
    map.set(e.categoryId, (map.get(e.categoryId) ?? 0) + e.amountCents)
  }
  return [...map.entries()]
    .map(([categoryId, cents]) => ({ categoryId, cents }))
    .sort((a, b) => b.cents - a.cents)
}

export interface CategoryComparison {
  categoryId: string
  current: number
  average: number
  /** Diferença relativa (0.18 = +18%). null quando não há média para comparar. */
  delta: number | null
}

/**
 * Até `n` meses anteriores a `key` com lançamentos e na mesma moeda, do mais recente ao mais
 * antigo (procura até 24 meses para trás). Mês vazio não entra em média (mesma regra do bug 2).
 */
export function previousMonthKeys(db: Db, key: string, n: number): string[] {
  const cur = currencyFor(db, key)
  const out: string[] = []
  for (let i = 1; i <= 24 && out.length < n; i++) {
    const k = addMonths(key, -i)
    const m = db.months[k]
    if (m && monthHasData(m) && currencyFor(db, k) === cur) out.push(k)
  }
  return out
}

function previousSameCurrency(db: Db, key: string, n: number): Month[] {
  return previousMonthKeys(db, key, n).map((k) => db.months[k]!)
}

/**
 * Compara cada categoria do mês com a média dos `n` meses anteriores com lançamentos.
 * Meses que não foram abertos, vazios ou em outra moeda não entram na média.
 */
export function compareWithPrevious(db: Db, key: string, n = 3): CategoryComparison[] {
  const current = db.months[key]
  if (!current) return []
  const previous = previousSameCurrency(db, key, n)
  const cur = new Map(totalsByCategory(current).map((t) => [t.categoryId, t.cents]))
  const avg = new Map<string, number>()
  for (const m of previous) {
    for (const t of totalsByCategory(m))
      avg.set(t.categoryId, (avg.get(t.categoryId) ?? 0) + t.cents)
  }
  const ids = new Set([...cur.keys(), ...avg.keys()])
  return [...ids]
    .map((categoryId) => {
      const c = cur.get(categoryId) ?? 0
      const a = previous.length ? Math.round((avg.get(categoryId) ?? 0) / previous.length) : 0
      return { categoryId, current: c, average: a, delta: a > 0 ? (c - a) / a : null }
    })
    .sort((x, y) => Math.abs(y.current - y.average) - Math.abs(x.current - x.average))
}

export function previousMonthsCount(db: Db, key: string, n = 3): number {
  return previousSameCurrency(db, key, n).length
}

/** O mês tem algum lançamento? (meses abertos e vazios não entram em médias nem gráficos) */
export function monthHasData(m: Month): boolean {
  return m.incomes.length + m.expenses.length + m.savings.length > 0
}
