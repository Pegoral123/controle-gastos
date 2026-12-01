import { describe, expect, it } from 'vitest'
import {
  applyEntry,
  knownDescriptions,
  knownPayers,
  suggestCategory,
  updateEntry
} from '../entries'
import { monthHasData } from '../calc'
import { createMonth } from '../month'
import { catId, emptyMonth, expense, makeDb } from './fixtures'

describe('updateEntry', () => {
  function setup() {
    const db = makeDb()
    db.months['2026-11'] = emptyMonth()
    db.months['2026-11'].expenses.push(
      expense({
        id: 'x',
        categoryId: catId(db, 'Luz'),
        amountCents: 25000,
        status: 'pendente',
        dueDate: '2026-11-10',
        recurringId: 'r',
        note: 'obs'
      })
    )
    return db
  }
  const base = {
    kind: 'gasto' as const,
    monthKey: '2026-11',
    description: 'Luz',
    amountCents: 26000,
    date: '2026-11-30',
    paid: true,
    paidAt: '2026-11-12',
    paidBy: 'eu' as const
  }

  it('edita no lugar, mantendo id, conta fixa e observação', () => {
    const db = setup()
    const r = updateEntry(
      db,
      { monthKey: '2026-11', kind: 'gasto', id: 'x' },
      { ...base, categoryId: catId(db, 'Luz') }
    )
    expect(r).toEqual({ ok: true, monthKey: '2026-11' })
    expect(db.months['2026-11']?.expenses[0]).toMatchObject({
      id: 'x',
      amountCents: 26000,
      status: 'pago',
      paidAt: '2026-11-12',
      recurringId: 'r',
      note: 'obs'
    })
    expect(db.months['2026-11']?.expenses[0]?.dueDate).toBeUndefined()
  })

  it('move para outro mês quando o mês muda', () => {
    const db = setup()
    updateEntry(
      db,
      { monthKey: '2026-11', kind: 'gasto', id: 'x' },
      { ...base, monthKey: '2026-12', categoryId: catId(db, 'Luz') }
    )
    expect(db.months['2026-11']?.expenses).toHaveLength(0)
    expect(db.months['2026-12']?.expenses.find((e) => e.id === 'x')).toBeTruthy()
  })

  it('não edita mês fechado nem troca o tipo', () => {
    const db = setup()
    db.months['2026-11']!.closed = true
    expect(
      updateEntry(
        db,
        { monthKey: '2026-11', kind: 'gasto', id: 'x' },
        { ...base, categoryId: catId(db, 'Luz') }
      ).ok
    ).toBe(false)
    db.months['2026-11']!.closed = false
    expect(
      updateEntry(
        db,
        { monthKey: '2026-11', kind: 'gasto', id: 'x' },
        {
          kind: 'entrada',
          monthKey: '2026-11',
          description: '',
          amountCents: 1,
          date: '2026-11-01',
          received: true
        }
      ).ok
    ).toBe(false)
  })

  it('observação vazia é removida', () => {
    const db = setup()
    updateEntry(
      db,
      { monthKey: '2026-11', kind: 'gasto', id: 'x' },
      { ...base, categoryId: catId(db, 'Luz'), note: '  ' }
    )
    expect(db.months['2026-11']?.expenses[0]?.note).toBeUndefined()
  })
})

describe('sugestões do formulário', () => {
  function withHistory() {
    const db = makeDb()
    const mk = (cat: string, desc: string, payer?: string) =>
      expense({
        categoryId: catId(db, cat),
        amountCents: 1,
        description: desc,
        ...(payer ? { paidBy: 'outro' as const, paidByName: payer } : {})
      })
    db.months['2026-09'] = {
      ...emptyMonth(),
      expenses: [mk('Outros', 'Mercado'), mk('Água', 'Água', 'Tia')]
    }
    db.months['2026-10'] = {
      ...emptyMonth(),
      expenses: [mk('Compras', 'mercado'), mk('Compras', 'Mercado ')]
    }
    db.months['2026-11'] = {
      ...emptyMonth(),
      expenses: [mk('Compras', 'Mercado'), mk('Compras', 'Farmácia'), mk('Água', 'Água', 'Avó')]
    }
    return db
  }

  it('sugere a categoria mais usada com a mesma descrição (sem diferenciar maiúsculas)', () => {
    const db = withHistory()
    expect(suggestCategory(db, 'MERCADO')).toEqual({
      categoryId: catId(db, 'Compras'),
      times: 3,
      total: 4
    })
    expect(suggestCategory(db, 'Nunca usado')).toBeNull()
  })

  it('lista descrições e nomes já usados, mais recentes primeiro', () => {
    const db = withHistory()
    expect(knownDescriptions(db).slice(0, 3)).toEqual(['Água', 'Farmácia', 'Mercado'])
    expect(knownPayers(db)).toEqual(['Avó', 'Tia'])
  })

  it('applyEntry grava a observação', () => {
    const db = makeDb()
    applyEntry(db, {
      kind: 'entrada',
      monthKey: '2026-11',
      description: 'Freela',
      amountCents: 100,
      date: '2026-11-05',
      received: true,
      note: ' site '
    })
    expect(db.months['2026-11']?.incomes[0]?.note).toBe('site')
  })
})

describe('data de recebimento das entradas', () => {
  const now = new Date(2026, 10, 15) // 15/11/2026
  const entrada = {
    kind: 'entrada' as const,
    monthKey: '2026-11',
    description: 'Freela',
    amountCents: 100,
    date: '2026-11-05'
  }

  it('lançada como recebida grava receivedAt (nunca no futuro)', () => {
    const db = makeDb()
    applyEntry(db, { ...entrada, received: true }, now)
    applyEntry(db, { ...entrada, date: '2026-11-28', received: true }, now)
    applyEntry(db, { ...entrada, received: false }, now)
    const [a, b, c] = db.months['2026-11']!.incomes
    expect(a?.receivedAt).toBe('2026-11-05')
    expect(b?.receivedAt).toBe('2026-11-15')
    expect(c?.receivedAt).toBeUndefined()
  })

  it('edição mantém o dia do recebimento e desmarcar apaga', () => {
    const db = makeDb()
    applyEntry(db, { ...entrada, received: true }, now)
    const inc = db.months['2026-11']!.incomes[0]!
    inc.receivedAt = '2026-11-07'
    const ref = { monthKey: '2026-11', kind: 'entrada' as const, id: inc.id }
    updateEntry(db, ref, { ...entrada, amountCents: 200, received: true }, now)
    expect(inc.receivedAt).toBe('2026-11-07')
    updateEntry(db, ref, { ...entrada, received: false }, now)
    expect(inc.receivedAt).toBeUndefined()
    updateEntry(db, ref, { ...entrada, received: true }, now)
    expect(inc.receivedAt).toBe('2026-11-05')
  })
})

describe('bug 4: geração do mês a partir das contas fixas', () => {
  it('vencimento cai no mês certo (dia/mês não trocados)', () => {
    const db = makeDb()
    db.recurring.push({
      id: 'l',
      description: 'Luz',
      type: 'saida',
      categoryId: catId(db, 'Luz'),
      amountCents: 1,
      frequency: 'mensal',
      dueDay: 10,
      startMonth: '2026-01',
      active: true
    })
    db.recurring.push({
      id: 's',
      description: 'Salário',
      type: 'entrada',
      amountCents: 1,
      frequency: 'mensal',
      dueDay: 1,
      startMonth: '2026-01',
      active: true
    })
    for (const key of ['2026-01', '2026-11', '2026-12']) {
      const m = createMonth(db, key)
      expect(m.expenses[0]?.dueDate).toBe(`${key}-10`)
      expect(m.incomes[0]?.date).toBe(`${key}-01`)
    }
  })

  it('mês aberto sem lançamentos não conta como mês com dados', () => {
    expect(monthHasData(emptyMonth())).toBe(false)
  })
})
