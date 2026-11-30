import { describe, expect, it } from 'vitest'
import { currencyFor, currencyPeriods, removeCurrencyChange, setCurrencyFrom } from '../currency'
import { compareWithPrevious, savedAccumulated, savedAccumulatedByCurrency } from '../calc'
import { formatCompactMoney, formatMoney, formatSignedMoney, parseBRL } from '../money'
import { toCsv } from '../csv'
import { catId, emptyMonth, expense, makeDb } from './fixtures'

describe('moeda por período', () => {
  it('sem trocas, tudo é real', () => {
    const db = makeDb()
    expect(currencyFor(db, '2026-01')).toBe('BRL')
    expect(currencyFor(db, '2030-12')).toBe('BRL')
  })

  it('a troca vale a partir do mês escolhido; os meses de antes continuam em real', () => {
    const db = makeDb()
    expect(setCurrencyFrom(db, '2026-12', 'EUR')).toEqual({ ok: true })
    expect(currencyFor(db, '2026-01')).toBe('BRL')
    expect(currencyFor(db, '2026-11')).toBe('BRL')
    expect(currencyFor(db, '2026-12')).toBe('EUR')
    expect(currencyFor(db, '2027-06')).toBe('EUR')
  })

  it('várias trocas formam uma linha do tempo', () => {
    const db = makeDb()
    setCurrencyFrom(db, '2027-06', 'USD')
    setCurrencyFrom(db, '2026-12', 'EUR')
    expect(currencyFor(db, '2027-05')).toBe('EUR')
    expect(currencyFor(db, '2027-06')).toBe('USD')
    expect(currencyPeriods(db)).toEqual([
      { currency: 'BRL', to: '2026-11' },
      { currency: 'EUR', from: '2026-12', to: '2027-05' },
      { currency: 'USD', from: '2027-06' }
    ])
  })

  it('recusa troca sem efeito e substitui a troca do mesmo mês', () => {
    const db = makeDb()
    expect(setCurrencyFrom(db, '2026-12', 'BRL').ok).toBe(false)
    setCurrencyFrom(db, '2026-12', 'EUR')
    expect(setCurrencyFrom(db, '2027-01', 'EUR').ok).toBe(false)
    setCurrencyFrom(db, '2026-12', 'USD')
    expect(db.settings.currencyChanges).toEqual([{ fromMonth: '2026-12', currency: 'USD' }])
    // voltar dezembro para real apaga a troca
    expect(setCurrencyFrom(db, '2026-12', 'BRL').ok).toBe(true)
    expect(db.settings.currencyChanges).toEqual([])
  })

  it('remover uma troca devolve os meses à moeda anterior e limpa trocas redundantes', () => {
    const db = makeDb()
    setCurrencyFrom(db, '2026-12', 'EUR')
    setCurrencyFrom(db, '2027-06', 'BRL')
    removeCurrencyChange(db, '2026-12')
    expect(db.settings.currencyChanges).toEqual([])
    expect(currencyFor(db, '2027-01')).toBe('BRL')
  })
})

describe('somas não misturam moedas', () => {
  function db2() {
    const db = makeDb()
    setCurrencyFrom(db, '2026-12', 'EUR')
    const mk = (guard: number, cartao: number) => {
      const m = emptyMonth()
      m.savings.push({
        id: `s${guard}`,
        description: '',
        amountCents: guard,
        date: '2026-01-01',
        type: 'deposito'
      })
      m.expenses.push(expense({ categoryId: catId(db, 'Cartão'), amountCents: cartao }))
      return m
    }
    db.months['2026-09'] = mk(30000, 100000)
    db.months['2026-10'] = mk(30000, 100000)
    db.months['2026-11'] = mk(10000, 100000)
    db.months['2026-12'] = mk(5000, 40000)
    db.months['2027-01'] = mk(5000, 50000)
    return db
  }

  it('reserva acumulada separada por moeda, com a moeda do mês primeiro', () => {
    const db = db2()
    expect(savedAccumulatedByCurrency(db, '2026-11')).toEqual([{ currency: 'BRL', cents: 70000 }])
    expect(savedAccumulatedByCurrency(db, '2027-01')).toEqual([
      { currency: 'EUR', cents: 10000 },
      { currency: 'BRL', cents: 70000 }
    ])
    expect(savedAccumulated(db, '2027-01')).toBe(10000)
  })

  it('comparação com a média usa só meses da mesma moeda', () => {
    const db = db2()
    const c = compareWithPrevious(db, '2027-01').find((x) => x.categoryId === catId(db, 'Cartão'))
    expect(c?.average).toBe(40000) // só dezembro (euro); setembro a novembro estão em real
    expect(c?.delta).toBeCloseTo(0.25)
  })

  it('CSV traz a moeda de cada mês', () => {
    const db = db2()
    const csv = toCsv(db, ['2026-11', '2026-12'])
    expect(csv).toContain('2026-11;Gasto;10/01/2026;x;Cartão;1.000,00;BRL;')
    expect(csv).toContain('2026-12;Gasto;10/01/2026;x;Cartão;400,00;EUR;')
  })
})

describe('formatação por moeda', () => {
  it('usa o símbolo de cada moeda no padrão brasileiro de número', () => {
    expect(formatMoney(123456, 'BRL')).toBe('R$ 1.234,56')
    expect(formatMoney(123456, 'EUR')).toBe('€ 1.234,56')
    expect(formatMoney(123456, 'USD')).toBe('US$ 1.234,56')
    expect(formatSignedMoney(-5000, 'EUR')).toBe('−€ 50,00')
    expect(formatCompactMoney(220000, 'USD')).toBe('US$ 2,2 mil')
  })
  it('o campo de valor aceita o símbolo colado', () => {
    expect(parseBRL('€ 12,50')).toBe(1250)
    expect(parseBRL('US$ 1.000')).toBe(100000)
  })
})
