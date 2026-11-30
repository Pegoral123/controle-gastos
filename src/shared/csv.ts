import type { Db } from './schema'
import { fullDateLabel } from './dates'
import { centsToInput } from './money'
import { currencyFor } from './currency'

const HEADER = [
  'Mês',
  'Tipo',
  'Data',
  'Descrição',
  'Categoria',
  'Valor',
  'Moeda',
  'Situação',
  'Vencimento',
  'Pago em',
  'Pago por'
]

function cell(v: string): string {
  return /[";\n\r]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v
}

/**
 * CSV com ponto e vírgula e vírgula decimal, que o Excel em português abre direto.
 * `keys` são os meses a exportar (YYYY-MM).
 */
export function toCsv(db: Db, keys: string[]): string {
  const cat = new Map(db.categories.map((c) => [c.id, c.name]))
  const rows: string[][] = [HEADER]
  for (const key of [...keys].sort()) {
    const m = db.months[key]
    if (!m) continue
    const cur = currencyFor(db, key)
    for (const i of m.incomes) {
      rows.push([
        key,
        'Entrada',
        fullDateLabel(i.date),
        i.description,
        '',
        centsToInput(i.amountCents),
        cur,
        i.received ? 'Recebido' : 'A receber',
        '',
        '',
        ''
      ])
    }
    for (const e of m.expenses) {
      rows.push([
        key,
        'Gasto',
        fullDateLabel(e.date),
        e.description,
        cat.get(e.categoryId) ?? '',
        centsToInput(e.amountCents),
        cur,
        e.status === 'pago' ? 'Pago' : 'A pagar',
        e.dueDate ? fullDateLabel(e.dueDate) : '',
        e.paidAt ? fullDateLabel(e.paidAt) : '',
        e.paidBy === 'eu' ? 'Eu' : e.paidByName || 'Outra pessoa'
      ])
    }
    for (const s of m.savings) {
      rows.push([
        key,
        s.type === 'deposito' ? 'Guardei' : 'Retirei da reserva',
        fullDateLabel(s.date),
        s.description,
        '',
        centsToInput(s.amountCents),
        cur,
        '',
        '',
        '',
        ''
      ])
    }
  }
  return rows.map((r) => r.map(cell).join(';')).join('\r\n') + '\r\n'
}
