import { describe, expect, it } from 'vitest'
import {
  compareWithPrevious,
  monthTotals,
  previousMonthKeys,
  savedAccumulated,
  totalsByCategory
} from '../calc'
import { acceptanceMonth, catId, emptyMonth, expense, makeDb } from './fixtures'

describe('teste de aceitação (mês fictício com a estrutura do bloco de notas)', () => {
  const db = makeDb()
  const t = monthTotals(acceptanceMonth(db))

  it('entradas', () => {
    expect(t.entradasPrevistas).toBe(300000)
    expect(t.entradasRecebidas).toBe(250000)
  })
  it('saídas contam só o que eu pago', () => {
    expect(t.saidasPrevistas).toBe(175000)
    expect(t.saidasPagas).toBe(170000)
    expect(t.pendente).toBe(5000)
  })
  it('o que outra pessoa pagou aparece separado e fora das saídas', () => {
    expect(t.pagoPorOutros).toBe(10000)
  })
  it('guardado = depósitos − retiradas', () => {
    expect(t.depositos).toBe(70000)
    expect(t.retiradas).toBe(10000)
    expect(t.guardado).toBe(60000)
  })
  it('sobra prevista e realizada', () => {
    expect(t.sobraPrevista).toBe(65000)
    expect(t.sobraRealizada).toBe(20000)
  })
  it('comprometido = (saídas + guardado) / entradas', () => {
    expect(t.comprometido).toBeCloseTo((175000 + 60000) / 300000)
  })
})

describe('casos de borda', () => {
  it('sobra negativa quando falta entrada (o furo que o app deve mostrar)', () => {
    const db = makeDb()
    const m = emptyMonth()
    m.incomes.push({
      id: 'i',
      description: 'Salário',
      amountCents: 200000,
      date: '2026-01-05',
      received: true
    })
    m.expenses.push(expense({ categoryId: catId(db, 'Cartão'), amountCents: 180000 }))
    m.savings.push({
      id: 's',
      description: '',
      amountCents: 60000,
      date: '2026-01-05',
      type: 'deposito'
    })
    expect(monthTotals(m).sobraPrevista).toBe(-40000)
  })

  it('mês vazio não quebra e não tem % comprometido', () => {
    const t = monthTotals(emptyMonth())
    expect(t.sobraPrevista).toBe(0)
    expect(t.comprometido).toBeNull()
  })

  it('total por categoria ignora o que outra pessoa pagou', () => {
    const db = makeDb()
    const totals = totalsByCategory(acceptanceMonth(db))
    expect(totals[0]).toEqual({ categoryId: catId(db, 'Cartão'), cents: 90000 })
    expect(totals.find((x) => x.categoryId === catId(db, 'Telefone'))).toBeUndefined()
  })
})

describe('entre meses', () => {
  it('saldo guardado acumulado soma os meses até o exibido', () => {
    const db = makeDb()
    db.months['2026-01'] = acceptanceMonth(db) // +600
    const fev = emptyMonth()
    fev.savings.push({
      id: 'a',
      description: '',
      amountCents: 30000,
      date: '2026-02-01',
      type: 'deposito'
    })
    db.months['2026-02'] = fev // +300
    const mar = emptyMonth()
    mar.savings.push({
      id: 'b',
      description: '',
      amountCents: 20000,
      date: '2026-03-01',
      type: 'retirada'
    })
    db.months['2026-03'] = mar // −200
    expect(savedAccumulated(db, '2026-01')).toBe(60000)
    expect(savedAccumulated(db, '2026-02')).toBe(90000)
    expect(savedAccumulated(db, '2026-03')).toBe(70000)
  })

  it('compara com a média dos 3 meses anteriores que existem', () => {
    const db = makeDb()
    const cartao = catId(db, 'Cartão')
    const mk = (v: number) => {
      const m = emptyMonth()
      m.expenses.push(expense({ categoryId: cartao, amountCents: v }))
      return m
    }
    db.months['2026-01'] = mk(80000)
    // fevereiro não foi aberto: não entra na média
    db.months['2026-03'] = mk(100000)
    db.months['2026-04'] = mk(120000)
    db.months['2026-05'] = mk(120000)
    const c = compareWithPrevious(db, '2026-05').find((x) => x.categoryId === cartao)
    expect(c?.average).toBe(100000) // (80 + 100 + 120) / 3
    expect(c?.delta).toBeCloseTo(0.2)
  })

  it('mês aberto mas vazio não entra na média (não puxa a média para baixo)', () => {
    const db = makeDb()
    const cartao = catId(db, 'Cartão')
    const mk = (v: number) => {
      const m = emptyMonth()
      m.expenses.push(expense({ categoryId: cartao, amountCents: v }))
      return m
    }
    db.months['2026-01'] = mk(90000)
    db.months['2026-02'] = mk(60000)
    db.months['2026-03'] = mk(90000)
    db.months['2026-04'] = emptyMonth() // aberto, sem nada
    db.months['2026-05'] = mk(100000)
    expect(previousMonthKeys(db, '2026-05', 3)).toEqual(['2026-03', '2026-02', '2026-01'])
    const c = compareWithPrevious(db, '2026-05').find((x) => x.categoryId === cartao)
    expect(c?.average).toBe(80000) // (90 + 60 + 90) / 3, sem o zero de abril
  })
})
