// Moeda por período: cada troca vale a partir de um mês. Sem conversão de valores.
import type { Db } from './schema'
import type { Currency } from './money'
import { addMonths } from './dates'

export const DEFAULT_CURRENCY: Currency = 'BRL'

type Changes = Db['settings']['currencyChanges']

function sorted(changes: Changes): Changes {
  return [...changes].sort((a, b) =>
    a.fromMonth < b.fromMonth ? -1 : a.fromMonth > b.fromMonth ? 1 : 0
  )
}

/** Moeda em que os valores do mês `key` são lidos. */
export function currencyFor(db: Pick<Db, 'settings'>, key: string): Currency {
  let cur: Currency = DEFAULT_CURRENCY
  for (const c of sorted(db.settings.currencyChanges)) {
    if (c.fromMonth <= key) cur = c.currency
    else break
  }
  return cur
}

export type CurrencyChangeResult = { ok: true } | { ok: false; message: string }

/**
 * Registra uma troca de moeda a partir de `fromMonth`. Uma troca no mesmo mês é substituída.
 * Trocas que ficariam sem efeito (mesma moeda que já vale) são recusadas ou limpas.
 */
export function setCurrencyFrom(
  db: Pick<Db, 'settings'>,
  fromMonth: string,
  currency: Currency
): CurrencyChangeResult {
  const others = db.settings.currencyChanges.filter((c) => c.fromMonth !== fromMonth)
  const before = currencyFor({ settings: { ...db.settings, currencyChanges: others } }, fromMonth)
  if (before === currency) {
    if (others.length === db.settings.currencyChanges.length) {
      return { ok: false, message: 'Essa já é a moeda desse mês.' }
    }
  }
  const next = before === currency ? others : [...others, { fromMonth, currency }]
  db.settings.currencyChanges = normalize(next)
  return { ok: true }
}

/** Remove a troca de `fromMonth` (os meses dela voltam para a moeda anterior). */
export function removeCurrencyChange(db: Pick<Db, 'settings'>, fromMonth: string): void {
  db.settings.currencyChanges = normalize(
    db.settings.currencyChanges.filter((c) => c.fromMonth !== fromMonth)
  )
}

/** Ordena e tira trocas redundantes (mesma moeda da troca anterior). */
function normalize(changes: Changes): Changes {
  const out: Changes = []
  let cur: Currency = DEFAULT_CURRENCY
  for (const c of sorted(changes)) {
    if (c.currency === cur) continue
    out.push(c)
    cur = c.currency
  }
  return out
}

export interface CurrencyPeriod {
  currency: Currency
  /** primeiro mês do período (undefined = desde o início) */
  from?: string
  /** último mês do período (undefined = sem fim) */
  to?: string
}

/** Períodos de moeda em ordem: [{BRL, até 2026-11}, {EUR, de 2026-12}] */
export function currencyPeriods(db: Pick<Db, 'settings'>): CurrencyPeriod[] {
  const changes = sorted(db.settings.currencyChanges)
  const periods: CurrencyPeriod[] = [{ currency: DEFAULT_CURRENCY }]
  for (const c of changes) {
    periods[periods.length - 1]!.to = addMonths(c.fromMonth, -1)
    periods.push({ currency: c.currency, from: c.fromMonth })
  }
  return periods
}
