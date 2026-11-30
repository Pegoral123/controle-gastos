import { describe, expect, it } from 'vitest'
import type { Db, Recurring } from '../schema'
import {
  addGoalToOpenMonths,
  createMonth,
  dueAlerts,
  ensureMonth,
  recurringAppliesTo,
  recurringFromEntry,
  syncRecurringToOpenMonths
} from '../month'
import { applyEntry } from '../entries'
import { DEFAULT_SECTION_TITLES } from '../defaults'
import { catId, emptyMonth, expense, makeDb } from './fixtures'

function rec(db: Db, partial: Partial<Recurring>): Recurring {
  return {
    id: partial.id ?? `r-${Math.random()}`,
    description: 'Conta',
    type: 'saida',
    categoryId: catId(db, 'Luz'),
    amountCents: 10000,
    frequency: 'mensal',
    dueDay: 10,
    startMonth: '2026-01',
    active: true,
    ...partial
  }
}

describe('contas fixas', () => {
  it('respeita início, fim, ativa e mês da conta anual', () => {
    const db = makeDb()
    const mensal = rec(db, { startMonth: '2026-03', endMonth: '2026-06' })
    expect(recurringAppliesTo(mensal, '2026-02')).toBe(false)
    expect(recurringAppliesTo(mensal, '2026-03')).toBe(true)
    expect(recurringAppliesTo(mensal, '2026-06')).toBe(true)
    expect(recurringAppliesTo(mensal, '2026-07')).toBe(false)
    expect(recurringAppliesTo({ ...mensal, active: false }, '2026-04')).toBe(false)

    const anual = rec(db, { frequency: 'anual', month: 4 })
    expect(recurringAppliesTo(anual, '2026-04')).toBe(true)
    expect(recurringAppliesTo(anual, '2026-05')).toBe(false)
    expect(recurringAppliesTo(anual, '2027-04')).toBe(true)
  })
})

describe('createMonth', () => {
  it('gera entradas não recebidas, gastos pendentes, metas e seções iniciais', () => {
    const db = makeDb()
    db.recurring.push(
      rec(db, {
        id: 'sal',
        type: 'entrada',
        categoryId: undefined,
        description: 'Salário',
        amountCents: 250000,
        dueDay: 5
      }),
      rec(db, { id: 'luz', description: 'Luz', dueDay: 31 }),
      rec(db, { id: 'velha', description: 'Encerrada', endMonth: '2026-01' })
    )
    db.goals.push(
      { id: 'g2', title: 'B', order: 2, archived: false, createdAt: '2026-01-01' },
      { id: 'g1', title: 'A', order: 1, archived: false, createdAt: '2026-01-01' },
      { id: 'g3', title: 'C', order: 3, archived: true, createdAt: '2026-01-01' }
    )
    const m = createMonth(db, '2026-02')
    expect(m.incomes).toHaveLength(1)
    expect(m.incomes[0]).toMatchObject({ received: false, recurringId: 'sal', date: '2026-02-05' })
    expect(m.expenses).toHaveLength(1)
    expect(m.expenses[0]).toMatchObject({
      status: 'pendente',
      paidBy: 'eu',
      recurringId: 'luz',
      dueDate: '2026-02-28'
    })
    expect(m.goalChecks.map((g) => g.goalId)).toEqual(['g1', 'g2'])
    expect(m.goalChecks.every((g) => g.status === 'sem_avanco')).toBe(true)
    expect(m.journal.sections.map((s) => s.title)).toEqual([...DEFAULT_SECTION_TITLES])
  })

  it('mês vazio não usa as contas fixas', () => {
    const db = makeDb()
    db.recurring.push(rec(db, {}))
    expect(createMonth(db, '2026-02', { fromRecurring: false }).expenses).toHaveLength(0)
  })

  it('é criado uma vez só e mudar a conta fixa não altera o mês já criado', () => {
    const db = makeDb()
    const r = rec(db, { amountCents: 10000 })
    db.recurring.push(r)
    const first = ensureMonth(db, '2026-02')
    r.amountCents = 99999
    const again = ensureMonth(db, '2026-02')
    expect(again).toBe(first)
    expect(again.expenses).toHaveLength(1)
    expect(again.expenses[0]?.amountCents).toBe(10000)
  })
})

describe('transformar avulso em conta fixa', () => {
  it('começa no mês seguinte, então não duplica no mês atual', () => {
    const db = makeDb()
    const e = expense({
      categoryId: catId(db, 'Assinaturas'),
      amountCents: 1190,
      description: 'Streaming',
      date: '2026-03-15'
    })
    const r = recurringFromEntry(e, 'saida', '2026-03')
    expect(r).toMatchObject({
      startMonth: '2026-04',
      dueDay: 15,
      amountCents: 1190,
      type: 'saida',
      frequency: 'mensal'
    })
    db.recurring.push(r)
    expect(recurringAppliesTo(r, '2026-03')).toBe(false)
    expect(createMonth(db, '2026-04').expenses).toHaveLength(1)
  })
})

describe('alertas de vencimento', () => {
  it('lista atrasadas e as que vencem em até 3 dias, só as minhas pendentes', () => {
    const db = makeDb()
    const c = catId(db, 'Luz')
    const m = emptyMonth()
    m.expenses.push(
      expense({ categoryId: c, amountCents: 1, dueDate: '2026-03-08', status: 'pendente' }), // atrasada
      expense({ categoryId: c, amountCents: 1, dueDate: '2026-03-13', status: 'pendente' }), // vence em 3
      expense({ categoryId: c, amountCents: 1, dueDate: '2026-03-14', status: 'pendente' }), // fora
      expense({ categoryId: c, amountCents: 1, dueDate: '2026-03-11', status: 'pago' }), // paga
      expense({
        categoryId: c,
        amountCents: 1,
        dueDate: '2026-03-11',
        status: 'pendente',
        paidBy: 'outro'
      }),
      expense({ categoryId: c, amountCents: 1, status: 'pendente' }) // sem vencimento: sem alerta
    )
    const alerts = dueAlerts(m, '2026-03-10')
    expect(alerts.map((a) => a.daysLeft)).toEqual([-2, 3])
  })
})

describe('metas novas', () => {
  it('entram só nos meses abertos a partir do mês atual', () => {
    const db = makeDb()
    db.months['2026-01'] = emptyMonth()
    db.months['2026-02'] = { ...emptyMonth(), closed: true }
    db.months['2026-03'] = emptyMonth()
    addGoalToOpenMonths(db, 'g', '2026-02')
    expect(db.months['2026-01']?.goalChecks).toHaveLength(0)
    expect(db.months['2026-02']?.goalChecks).toHaveLength(0)
    expect(db.months['2026-03']?.goalChecks).toHaveLength(1)
  })
})

describe('applyEntry', () => {
  it('cria o mês escolhido se ainda não existe e lança o gasto', () => {
    const db = makeDb()
    const r = applyEntry(db, {
      kind: 'gasto',
      monthKey: '2026-05',
      description: ' Mercado ',
      amountCents: 5000,
      date: '2026-05-02',
      categoryId: catId(db, 'Compras'),
      paid: true,
      paidBy: 'eu'
    })
    expect(r).toEqual({ ok: true, monthKey: '2026-05' })
    expect(db.months['2026-05']?.expenses[0]).toMatchObject({
      description: 'Mercado',
      status: 'pago',
      paidAt: '2026-05-02'
    })
  })

  it('a fatura de novembro que vence em dezembro continua em novembro', () => {
    const db = makeDb()
    const r = applyEntry(db, {
      kind: 'gasto',
      monthKey: '2026-11',
      description: 'Fatura do cartão',
      amountCents: 79600,
      date: '2026-11-30',
      dueDate: '2026-12-08',
      categoryId: catId(db, 'Cartão'),
      paid: false,
      paidBy: 'eu'
    })
    expect(r).toEqual({ ok: true, monthKey: '2026-11' })
    expect(db.months['2026-12']).toBeUndefined()
    expect(db.months['2026-11']?.expenses[0]).toMatchObject({
      dueDate: '2026-12-08',
      status: 'pendente'
    })
    expect(db.months['2026-11']?.expenses[0]?.paidAt).toBeUndefined()
  })

  it('registra a data de pagamento informada', () => {
    const db = makeDb()
    applyEntry(db, {
      kind: 'gasto',
      monthKey: '2026-11',
      description: '',
      amountCents: 100,
      date: '2026-11-30',
      categoryId: catId(db, 'Luz'),
      paid: true,
      paidAt: '2026-11-28',
      paidBy: 'eu'
    })
    expect(db.months['2026-11']?.expenses[0]?.paidAt).toBe('2026-11-28')
  })

  it('recusa lançar em mês fechado, sem mês, valor zero e categoria inexistente', () => {
    const db = makeDb()
    db.months['2026-05'] = { ...emptyMonth(), closed: true }
    const base = {
      kind: 'entrada' as const,
      monthKey: '2026-05',
      description: '',
      amountCents: 100,
      date: '2026-05-02',
      received: true
    }
    expect(applyEntry(db, base)).toMatchObject({
      ok: false,
      message: expect.stringContaining('fechado')
    })
    expect(applyEntry(db, { ...base, monthKey: '2026-06', amountCents: 0 }).ok).toBe(false)
    expect(applyEntry(db, { ...base, monthKey: '' }).ok).toBe(false)
    expect(
      applyEntry(db, {
        kind: 'gasto',
        monthKey: '2026-06',
        description: '',
        amountCents: 1,
        date: '2026-06-01',
        categoryId: 'nao-existe',
        paid: false,
        paidBy: 'eu'
      }).ok
    ).toBe(false)
  })
})

describe('vencimento no mês seguinte', () => {
  it('conta fixa com "vence no mês seguinte" gera o vencimento no mês de depois', () => {
    const db = makeDb()
    db.recurring.push(
      rec(db, { id: 'cartao', categoryId: catId(db, 'Cartão'), dueDay: 8, dueNextMonth: true })
    )
    expect(createMonth(db, '2026-11').expenses[0]?.dueDate).toBe('2026-12-08')
    expect(createMonth(db, '2026-12').expenses[0]?.dueDate).toBe('2027-01-08')
  })

  it('transformar em conta fixa mantém o vencimento no mês seguinte', () => {
    const db = makeDb()
    const e = expense({
      categoryId: catId(db, 'Cartão'),
      amountCents: 1,
      date: '2026-11-30',
      dueDate: '2026-12-08'
    })
    expect(recurringFromEntry(e, 'saida', '2026-11')).toMatchObject({
      dueDay: 8,
      dueNextMonth: true
    })
  })
})

describe('syncRecurringToOpenMonths', () => {
  function setup() {
    const db = makeDb()
    db.months['2026-10'] = { ...emptyMonth(), closed: true }
    db.months['2026-11'] = emptyMonth()
    db.months['2026-12'] = emptyMonth()
    const r = rec(db, { id: 'luz', startMonth: '2026-01', amountCents: 25000 })
    db.recurring.push(r)
    return { db, r }
  }

  it('conta fixa nova entra nos meses abertos a partir do atual, não nos fechados', () => {
    const { db, r } = setup()
    const res = syncRecurringToOpenMonths(db, r, '2026-11')
    expect(res.added).toEqual(['2026-11', '2026-12'])
    expect(db.months['2026-10']?.expenses).toHaveLength(0)
    expect(db.months['2026-12']?.expenses[0]).toMatchObject({
      recurringId: 'luz',
      status: 'pendente',
      dueDate: '2026-12-10'
    })
  })

  it('não duplica, atualiza o que está a pagar e não mexe no que já foi pago', () => {
    const { db, r } = setup()
    syncRecurringToOpenMonths(db, r, '2026-11')
    db.months['2026-11']!.expenses[0]!.status = 'pago'
    r.amountCents = 30000
    const res = syncRecurringToOpenMonths(db, r, '2026-11')
    expect(res).toEqual({ added: [], updated: ['2026-12'], removed: [] })
    expect(db.months['2026-11']?.expenses[0]?.amountCents).toBe(25000)
    expect(db.months['2026-12']?.expenses[0]?.amountCents).toBe(30000)
    expect(db.months['2026-12']?.expenses).toHaveLength(1)
  })

  it('pausar a conta tira o lançamento que ainda está a pagar', () => {
    const { db, r } = setup()
    syncRecurringToOpenMonths(db, r, '2026-11')
    r.active = false
    expect(syncRecurringToOpenMonths(db, r, '2026-11').removed).toEqual(['2026-11', '2026-12'])
  })

  it('entrada fixa nova entra como a receber', () => {
    const { db } = setup()
    const sal = rec(db, {
      id: 'sal',
      type: 'entrada',
      categoryId: undefined,
      dueDay: 5,
      amountCents: 250000
    })
    db.recurring.push(sal)
    syncRecurringToOpenMonths(db, sal, '2026-11')
    expect(db.months['2026-11']?.incomes[0]).toMatchObject({
      recurringId: 'sal',
      received: false,
      date: '2026-11-05'
    })
  })
})
