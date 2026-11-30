// Números da aba Gráficos. Nada é salvo: tudo sai dos lançamentos.
// Regras: só gastos seus (pagos ou a pagar; o que outra pessoa pagou fica de fora), só meses com
// lançamentos e nunca misturando moedas.
import type { Db, Month } from './schema'
import { monthHasData, previousMonthKeys, totalsByCategory } from './calc'
import { currencyFor } from './currency'

export interface MonthSpend {
  key: string
  total: number
  /** gastos em categorias do tipo "fixa" */
  fixas: number
  /** gastos em categorias do tipo "variável" (ou sem categoria conhecida) */
  variaveis: number
}

/** Seus gastos do mês, separados pelo tipo da categoria. */
export function monthSpend(db: Db, key: string): MonthSpend {
  const kind = new Map(db.categories.map((c) => [c.id, c.kind]))
  let fixas = 0
  let variaveis = 0
  for (const e of db.months[key]?.expenses ?? []) {
    if (e.paidBy !== 'eu') continue
    if (kind.get(e.categoryId) === 'fixa') fixas += e.amountCents
    else variaveis += e.amountCents
  }
  return { key, total: fixas + variaveis, fixas, variaveis }
}

/** Meses com lançamentos, do mais antigo ao mais recente (todas as moedas). */
export function monthsWithData(db: Db): string[] {
  return Object.keys(db.months)
    .sort()
    .filter((k) => monthHasData(db.months[k] as Month))
}

/**
 * Mês de referência: `wanted` se tiver lançamentos; senão o último com lançamentos antes dele;
 * senão o primeiro com lançamentos. null quando não há nenhum.
 */
export function resolveReference(db: Db, wanted: string): string | null {
  const keys = monthsWithData(db)
  if (!keys.length) return null
  if (keys.includes(wanted)) return wanted
  return keys.filter((k) => k < wanted).at(-1) ?? keys[0]!
}

/**
 * Meses dos gráficos mês a mês: os últimos `limit` com lançamentos na moeda de `ref`
 * (`null` = todos). Se `ref` ficar antes desse período, o período termina nele, para o mês
 * escolhido sempre aparecer.
 */
export function chartWindow(db: Db, ref: string, limit: number | null): string[] {
  const cur = currencyFor(db, ref)
  const keys = monthsWithData(db).filter((k) => currencyFor(db, k) === cur)
  if (!limit || keys.length <= limit) return keys
  const i = keys.indexOf(ref)
  const end = i >= 0 && i < keys.length - limit ? Math.max(i + 1, limit) : keys.length
  return keys.slice(end - limit, end)
}

export type BaselineMode = 'media3' | 'anterior'

/** Meses de base para comparar com `key`, do mais antigo ao mais recente. */
export function baselineKeys(db: Db, key: string, mode: BaselineMode): string[] {
  return previousMonthKeys(db, key, mode === 'media3' ? 3 : 1).reverse()
}

export interface CategoryCompareRow {
  categoryId: string
  current: number
  /** média dos meses de base (0 quando a categoria não aparece neles) */
  baseline: number
  /** current − baseline */
  diff: number
  /** diferença relativa (0.18 = 18% acima). null quando a base é zero ou não existe. */
  delta: number | null
}

export interface CategoryComparison {
  baseKeys: string[]
  rows: CategoryCompareRow[]
  currentTotal: number
  /** média do total dos meses de base (0 sem base) */
  baselineTotal: number
  /** null sem base ou com base zero */
  totalDelta: number | null
  /** maior alta e maior queda em dinheiro (só com base) */
  up: CategoryCompareRow | null
  down: CategoryCompareRow | null
}

/**
 * Cada categoria do mês `key` comparada com a base: média dos 3 meses anteriores com lançamentos
 * ("media3") ou o mês anterior com lançamentos ("anterior"), sempre na mesma moeda.
 * Ordem: maior gasto no mês primeiro; as que só existem na base vão para o fim.
 */
export function compareCategories(db: Db, key: string, mode: BaselineMode): CategoryComparison {
  const baseKeys = baselineKeys(db, key, mode)
  const n = baseKeys.length
  const month = db.months[key]
  const cur = new Map((month ? totalsByCategory(month) : []).map((t) => [t.categoryId, t.cents]))
  const sums = new Map<string, number>()
  for (const k of baseKeys) {
    for (const t of totalsByCategory(db.months[k]!)) {
      sums.set(t.categoryId, (sums.get(t.categoryId) ?? 0) + t.cents)
    }
  }
  const rows = [...new Set([...cur.keys(), ...sums.keys()])]
    .map((categoryId) => {
      const current = cur.get(categoryId) ?? 0
      const baseline = n ? Math.round((sums.get(categoryId) ?? 0) / n) : 0
      return {
        categoryId,
        current,
        baseline,
        diff: current - baseline,
        delta: baseline > 0 ? (current - baseline) / baseline : null
      }
    })
    .sort((a, b) => b.current - a.current || b.baseline - a.baseline)

  const currentTotal = monthSpend(db, key).total
  const baselineTotal = n
    ? Math.round(baseKeys.reduce((a, k) => a + monthSpend(db, k).total, 0) / n)
    : 0
  let up: CategoryCompareRow | null = null
  let down: CategoryCompareRow | null = null
  if (n) {
    for (const r of rows) {
      if (r.diff > 0 && (!up || r.diff > up.diff)) up = r
      if (r.diff < 0 && (!down || r.diff < down.diff)) down = r
    }
  }
  return {
    baseKeys,
    rows,
    currentTotal,
    baselineTotal,
    totalDelta: baselineTotal > 0 ? (currentTotal - baselineTotal) / baselineTotal : null,
    up,
    down
  }
}

/** Quanto uma categoria somou em cada mês (0 quando não apareceu num mês com lançamentos). */
export function categorySeries(
  db: Db,
  keys: string[],
  categoryId: string
): Array<{ key: string; value: number }> {
  return keys.map((key) => ({
    key,
    value: (db.months[key]?.expenses ?? [])
      .filter((e) => e.paidBy === 'eu' && e.categoryId === categoryId)
      .reduce((a, e) => a + e.amountCents, 0)
  }))
}

/** Média simples (arredondada) de uma lista de centavos; null para lista vazia. */
export function averageCents(values: number[]): number | null {
  return values.length ? Math.round(values.reduce((a, b) => a + b, 0) / values.length) : null
}
