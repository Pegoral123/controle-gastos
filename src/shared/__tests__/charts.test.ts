// Dados FICTÍCIOS.
import { describe, expect, it } from 'vitest'
import {
  averageCents,
  baselineKeys,
  categorySeries,
  chartWindow,
  compareCategories,
  monthSpend,
  monthsWithData,
  resolveReference
} from '../charts'
import { setCurrencyFrom } from '../currency'
import { addMonths } from '../dates'
import type { Db, Month } from '../schema'
import { acceptanceMonth, catId, emptyMonth, expense, makeDb } from './fixtures'

/** Mês com gastos meus: { Cartão: 80000, ... } */
function monthWith(db: Db, values: Record<string, number>): Month {
  const m = emptyMonth()
  for (const [name, cents] of Object.entries(values)) {
    m.expenses.push(expense({ categoryId: catId(db, name), amountCents: cents }))
  }
  return m
}

/**
 * Jan, fev e abr com gastos; mar aberto e vazio; mai é o mês comparado.
 *   Cartão  800 · 1.000 · — · 1.200 → média 1.000 · mai 1.300
 *   Luz     200 ·   200 · — ·   200 → média   200 · mai   210
 *   Compras 300 ·   300 · — ·   300 → média   300 · mai     0 (não teve)
 *   Lazer     0 ·     0 · — ·     0 → média     0 · mai   150 (nova)
 * Telefone em abril foi pago por outra pessoa: fica fora de tudo.
 */
function scenario(): Db {
  const db = makeDb()
  db.months['2026-01'] = monthWith(db, { Cartão: 80000, Luz: 20000, Compras: 30000 })
  db.months['2026-02'] = monthWith(db, { Cartão: 100000, Luz: 20000, Compras: 30000 })
  db.months['2026-03'] = emptyMonth()
  const abr = monthWith(db, { Cartão: 120000, Luz: 20000, Compras: 30000 })
  abr.expenses.push(
    expense({ categoryId: catId(db, 'Telefone'), amountCents: 6000, paidBy: 'outro' })
  )
  db.months['2026-04'] = abr
  db.months['2026-05'] = monthWith(db, { Cartão: 130000, Luz: 21000, Lazer: 15000 })
  return db
}

describe('monthSpend', () => {
  it('separa fixas e variáveis pelo tipo da categoria, conta pendentes e ignora o que outros pagaram', () => {
    const db = makeDb()
    db.months['2026-01'] = acceptanceMonth(db)
    // fixas: Luz 200 + Gás 120 + Academia 80 + Internet 50 (pendente) · variáveis: Cartão 900 + Compras 400
    expect(monthSpend(db, '2026-01')).toEqual({
      key: '2026-01',
      total: 175000,
      fixas: 45000,
      variaveis: 130000
    })
  })
  it('mês que não existe soma zero', () => {
    expect(monthSpend(makeDb(), '2026-01').total).toBe(0)
  })
})

describe('meses com dados e mês de referência', () => {
  it('ignora meses abertos e vazios', () => {
    expect(monthsWithData(scenario())).toEqual(['2026-01', '2026-02', '2026-04', '2026-05'])
  })
  it('usa o mês pedido se tiver dados; senão o anterior com dados; senão o primeiro', () => {
    const db = scenario()
    expect(resolveReference(db, '2026-05')).toBe('2026-05')
    expect(resolveReference(db, '2026-03')).toBe('2026-02')
    expect(resolveReference(db, '2026-12')).toBe('2026-05')
    expect(resolveReference(db, '2025-06')).toBe('2026-01')
    expect(resolveReference(makeDb(), '2026-05')).toBeNull()
  })
})

describe('chartWindow', () => {
  const db12 = (): Db => {
    const db = makeDb()
    for (let i = 0; i < 12; i++) {
      db.months[addMonths('2026-01', i)] = monthWith(db, { Cartão: 10000 * (i + 1) })
    }
    return db
  }
  it('mostra os últimos N meses com dados', () => {
    expect(chartWindow(db12(), '2026-12', 3)).toEqual(['2026-10', '2026-11', '2026-12'])
    expect(chartWindow(db12(), '2026-11', 3)).toEqual(['2026-10', '2026-11', '2026-12'])
    expect(chartWindow(db12(), '2026-12', null)).toHaveLength(12)
  })
  it('se o mês escolhido estiver antes do período, o período termina nele', () => {
    expect(chartWindow(db12(), '2026-06', 3)).toEqual(['2026-04', '2026-05', '2026-06'])
    expect(chartWindow(db12(), '2026-02', 6)).toEqual([
      '2026-01',
      '2026-02',
      '2026-03',
      '2026-04',
      '2026-05',
      '2026-06'
    ])
  })
  it('não mistura moedas e não inclui meses vazios', () => {
    const db = db12()
    db.months['2027-01'] = emptyMonth()
    setCurrencyFrom(db, '2026-11', 'EUR')
    expect(chartWindow(db, '2026-12', 6)).toEqual(['2026-11', '2026-12'])
    expect(chartWindow(db, '2026-10', 3)).toEqual(['2026-08', '2026-09', '2026-10'])
  })
})

describe('compareCategories', () => {
  it('média dos 3 meses anteriores com dados, pulando o mês vazio', () => {
    const db = scenario()
    const c = compareCategories(db, '2026-05', 'media3')
    expect(c.baseKeys).toEqual(['2026-01', '2026-02', '2026-04'])
    const byName = (n: string) => c.rows.find((r) => r.categoryId === catId(db, n))
    expect(byName('Cartão')).toMatchObject({ current: 130000, baseline: 100000, diff: 30000 })
    expect(byName('Cartão')?.delta).toBeCloseTo(0.3)
    expect(byName('Luz')?.delta).toBeCloseTo(0.05)
    expect(byName('Compras')).toMatchObject({ current: 0, baseline: 30000, diff: -30000 })
    expect(byName('Compras')?.delta).toBeCloseTo(-1)
    expect(byName('Lazer')).toMatchObject({ current: 15000, baseline: 0, delta: null })
    expect(byName('Telefone')).toBeUndefined()
  })
  it('ordena pelo gasto do mês; as que só existem na base vão para o fim', () => {
    const db = scenario()
    const names = compareCategories(db, '2026-05', 'media3').rows.map(
      (r) => db.categories.find((x) => x.id === r.categoryId)?.name
    )
    expect(names).toEqual(['Cartão', 'Luz', 'Lazer', 'Compras'])
  })
  it('totais, maior alta e maior queda', () => {
    const db = scenario()
    const c = compareCategories(db, '2026-05', 'media3')
    expect(c.currentTotal).toBe(166000)
    expect(c.baselineTotal).toBe(150000) // (1.300 + 1.500 + 1.700) / 3
    expect(c.totalDelta).toBeCloseTo(16000 / 150000)
    expect(c.up?.categoryId).toBe(catId(db, 'Cartão'))
    expect(c.down?.categoryId).toBe(catId(db, 'Compras'))
  })
  it('"mês anterior" usa o último mês com dados antes dele', () => {
    const db = scenario()
    expect(baselineKeys(db, '2026-05', 'anterior')).toEqual(['2026-04'])
    expect(baselineKeys(db, '2026-04', 'anterior')).toEqual(['2026-02']) // março está vazio
    const c = compareCategories(db, '2026-05', 'anterior')
    expect(c.rows.find((r) => r.categoryId === catId(db, 'Cartão'))?.baseline).toBe(120000)
  })
  it('sem meses anteriores: sem base, sem diferença relativa, sem alta/queda', () => {
    const c = compareCategories(scenario(), '2026-01', 'media3')
    expect(c.baseKeys).toEqual([])
    expect(c.baselineTotal).toBe(0)
    expect(c.totalDelta).toBeNull()
    expect(c.rows.every((r) => r.baseline === 0 && r.delta === null)).toBe(true)
    expect(c.up).toBeNull()
    expect(c.down).toBeNull()
  })
  it('meses em outra moeda não entram na base', () => {
    const db = scenario()
    setCurrencyFrom(db, '2026-05', 'EUR')
    expect(compareCategories(db, '2026-05', 'media3').baseKeys).toEqual([])
  })
})

describe('categorySeries e averageCents', () => {
  it('soma a categoria em cada mês, com zero onde não apareceu', () => {
    const db = scenario()
    const keys = ['2026-01', '2026-02', '2026-04', '2026-05']
    expect(categorySeries(db, keys, catId(db, 'Cartão')).map((x) => x.value)).toEqual([
      80000, 100000, 120000, 130000
    ])
    expect(categorySeries(db, keys, catId(db, 'Lazer')).map((x) => x.value)).toEqual([
      0, 0, 0, 15000
    ])
    // pago por outra pessoa não conta
    expect(categorySeries(db, keys, catId(db, 'Telefone')).map((x) => x.value)).toEqual([
      0, 0, 0, 0
    ])
  })
  it('média arredondada; lista vazia dá null', () => {
    expect(averageCents([])).toBeNull()
    expect(averageCents([10000, 20000, 30000])).toBe(20000)
    expect(averageCents([1, 2])).toBe(2)
  })
})
