// Dados de teste FICTÍCIOS. Nunca usar valores reais aqui.
import type { Db, Expense, Month } from '../schema'
import { createDefaultDb } from '../defaults'

export function makeDb(): Db {
  return createDefaultDb()
}

export function catId(db: Db, name: string): string {
  const c = db.categories.find((x) => x.name === name)
  if (!c) throw new Error(`categoria ${name} não existe`)
  return c.id
}

export function emptyMonth(): Month {
  return {
    incomes: [],
    expenses: [],
    savings: [],
    goalChecks: [],
    journal: { sections: [] },
    closed: false,
    createdAt: '2026-01-01T00:00'
  }
}

let seq = 0
export function expense(
  partial: Partial<Expense> & Pick<Expense, 'categoryId' | 'amountCents'>
): Expense {
  return {
    id: `e${++seq}`,
    description: 'x',
    date: '2026-01-10',
    status: 'pago',
    paidBy: 'eu',
    ...partial
  }
}

/**
 * Mês fictício com a mesma estrutura do bloco de notas:
 * salário + aluguel recebido, contas pagas por mim, contas pagas por outra pessoa,
 * um depósito na reserva e uma retirada.
 *
 * Conta feita à mão:
 *   entradas            = 2.500,00 + 500,00                        = 3.000,00
 *   saídas (minhas)     = 900 + 200 + 120 + 80 + 400 + 50 (pend.)  = 1.750,00
 *   pago por outros     = 60 + 40                                  =   100,00
 *   guardado            = 700 − 100                                =   600,00
 *   sobra prevista      = 3.000 − 1.750 − 600                      =   650,00
 *   saídas pagas        = 1.750 − 50                               = 1.700,00
 *   entradas recebidas  = 2.500 (aluguel ainda não caiu)           = 2.500,00
 *   sobra realizada     = 2.500 − 1.700 − 600                      =   200,00
 */
export function acceptanceMonth(db: Db): Month {
  const m = emptyMonth()
  m.incomes.push(
    { id: 'i1', description: 'Salário', amountCents: 250000, date: '2026-01-05', received: true },
    { id: 'i2', description: 'Aluguel', amountCents: 50000, date: '2026-01-30', received: false }
  )
  m.expenses.push(
    expense({ categoryId: catId(db, 'Cartão'), amountCents: 90000 }),
    expense({ categoryId: catId(db, 'Luz'), amountCents: 20000 }),
    expense({ categoryId: catId(db, 'Gás'), amountCents: 12000 }),
    expense({ categoryId: catId(db, 'Academia'), amountCents: 8000 }),
    expense({ categoryId: catId(db, 'Compras'), amountCents: 40000 }),
    expense({ categoryId: catId(db, 'Internet'), amountCents: 5000, status: 'pendente' }),
    expense({
      categoryId: catId(db, 'Telefone'),
      amountCents: 6000,
      paidBy: 'outro',
      paidByName: 'Avó'
    }),
    expense({
      categoryId: catId(db, 'Água'),
      amountCents: 4000,
      paidBy: 'outro',
      paidByName: 'Avó'
    })
  )
  m.savings.push(
    { id: 's1', description: 'Guardei', amountCents: 70000, date: '2026-01-06', type: 'deposito' },
    { id: 's2', description: 'Retirada', amountCents: 10000, date: '2026-01-20', type: 'retirada' }
  )
  return m
}
