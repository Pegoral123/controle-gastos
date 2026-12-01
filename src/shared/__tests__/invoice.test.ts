// Faturas FICTÍCIAS, no mesmo formato dos arquivos dos bancos. Nunca usar valores reais aqui.
import { describe, expect, it } from 'vitest'
import {
  applyInvoiceTotal,
  parseInvoiceCsv,
  parseLineDate,
  parseSignedAmount,
  summarizeInvoice,
  undoInvoiceTotal,
  type ParsedInvoice
} from '../invoice'
import { catId, emptyMonth, expense, makeDb } from './fixtures'

// formato do Nubank: date,title,amount; valor entre aspas com vírgula decimal e "- " no negativo
const NUBANK = `date,title,amount
2026-03-28,Padaria Exemplo,"12,50"
2026-03-27,Mercado Fictício,"1.230,00"
2026-03-26,"IOF de ""Serviço Exemplo""","3,10"
2026-03-26,Serviço Exemplo,"88,60"
2026-03-20,"Estorno de ""Loja X"" (Loja X)","- 5,00"
2026-03-18,Loja Y - Parcela 1/4,"40,00"
2026-03-15,Posto Exemplo,"100,00"
2026-03-06,Pagamento recebido,"- 900,00"
2026-03-01,Loja Z - Parcela 3/6,"25,00"
2026-03-01,Loja W - Parcela 6/6,"10,00"
`

function parseNubank(text = NUBANK, name = 'Nubank_2026-04-08.csv'): ParsedInvoice {
  const r = parseInvoiceCsv(text, name, { now: new Date(2026, 3, 10) })
  if (!r.ok) throw new Error(r.message)
  return r.invoice
}

describe('valores e datas do CSV', () => {
  it('lê valores com sinal nos formatos dos bancos', () => {
    expect(parseSignedAmount('14,45')).toBe(1445)
    expect(parseSignedAmount('1.144,00')).toBe(114400)
    expect(parseSignedAmount('- 6,25')).toBe(-625)
    expect(parseSignedAmount('-1.370,73')).toBe(-137073)
    expect(parseSignedAmount('14.45')).toBe(1445)
    expect(parseSignedAmount('R$ 1.234,56')).toBe(123456)
    expect(parseSignedAmount('-R$ 10,00')).toBe(-1000)
    expect(parseSignedAmount('R$ -10,00')).toBe(-1000)
    expect(parseSignedAmount('(12,30)')).toBe(-1230)
    expect(parseSignedAmount('12,30-')).toBe(-1230)
    expect(parseSignedAmount('1,234.56')).toBe(123456)
    expect(parseSignedAmount('abc')).toBeNull()
    expect(parseSignedAmount('')).toBeNull()
  })

  it('lê datas ISO, dd/mm/aaaa e dd/mm (ano pela referência)', () => {
    expect(parseLineDate('2026-11-29', '2026-12-08')).toBe('2026-11-29')
    expect(parseLineDate('29/11/2026', '2026-12-08')).toBe('2026-11-29')
    expect(parseLineDate('29/11/26', '2026-12-08')).toBe('2026-11-29')
    expect(parseLineDate('29/11', '2026-12-08')).toBe('2026-11-29')
    expect(parseLineDate('20/12', '2026-01-08')).toBe('2025-12-20')
    expect(parseLineDate('31/02/2026', '2026-03-01')).toBeNull()
    expect(parseLineDate('Mercado', '2026-03-01')).toBeNull()
  })
})

describe('parseInvoiceCsv: Nubank', () => {
  it('detecta o banco, o vencimento pelo nome do arquivo e o mês das compras', () => {
    const inv = parseNubank()
    expect(inv.bank).toBe('nubank')
    expect(inv.dueDate).toBe('2026-04-08')
    expect(inv.monthKey).toBe('2026-03')
    expect(inv.lines).toHaveLength(10)
    expect(inv.skipped).toBe(0)
  })

  it('separa compras do mês, parceladas, ajustes e pagamento', () => {
    const inv = parseNubank()
    const kinds = Object.fromEntries(inv.lines.map((l) => [l.description, l.kind]))
    expect(kinds['Padaria Exemplo']).toBe('compra')
    expect(kinds['Mercado Fictício']).toBe('compra')
    expect(kinds['Serviço Exemplo']).toBe('compra')
    expect(kinds['IOF de "Serviço Exemplo"']).toBe('ajuste')
    expect(kinds['Estorno de "Loja X" (Loja X)']).toBe('ajuste')
    expect(kinds['Pagamento recebido']).toBe('pagamento')
    const parcela = inv.lines.find((l) => l.description === 'Loja Z')
    expect(parcela).toMatchObject({ kind: 'parcela', installment: { n: 3, of: 6 } })
  })

  it('total = tudo menos o pagamento; soma o que falta das parcelas', () => {
    const s = summarizeInvoice(parseNubank().lines)
    expect(s.compras.cents).toBe(1250 + 123000 + 8860 + 10000)
    expect(s.parcelas.cents).toBe(4000 + 2500 + 1000)
    expect(s.ajustes.cents).toBe(310 - 500)
    expect(s.pagamentos.cents).toBe(-90000)
    expect(s.total).toBe(s.compras.cents + s.parcelas.cents + s.ajustes.cents)
    // 1/4 faltam 3 × 40,00; 3/6 faltam 3 × 25,00; 6/6 não falta nada
    expect(s.parcelas.remaining).toBe(3 * 4000 + 3 * 2500)
    // mais recentes primeiro
    expect(s.compras.lines[0]?.description).toBe('Padaria Exemplo')
  })

  it('cobrança estornada por inteiro sai das listas; estorno parcial continua', () => {
    const text = `date,title,amount
2026-03-10,Assinatura Exemplo,"300,00"
2026-03-10,"IOF de ""Assinatura Exemplo""","10,50"
2026-03-11,"Crédito de ""Assinatura Exemplo""","- 300,00"
2026-03-11,"IOF de ""Assinatura Exemplo""","- 10,50"
2026-03-12,Streaming Exemplo,"20,00"
2026-03-20,"Estorno de ""Streaming Exemplo"" (Streaming Exemplo)","- 10,00"
`
    const s = summarizeInvoice(parseNubank(text).lines)
    expect(s.canceladas.lines).toHaveLength(4)
    expect(s.canceladas.cents).toBe(0)
    expect(s.compras.lines.map((l) => l.description)).toEqual(['Streaming Exemplo'])
    expect(s.ajustes.cents).toBe(-1000)
    expect(s.total).toBe(1000)
  })

  it('aceita o formato antigo (ponto decimal, sem aspas), BOM e CRLF', () => {
    const text = '﻿date,title,amount\r\n2026-03-02,Uber Exemplo,23.50\r\n2026-03-03,Café,7.9\r\n'
    const inv = parseNubank(text, 'fatura.csv')
    expect(inv.bank).toBe('nubank')
    expect(inv.lines.map((l) => l.amountCents)).toEqual([2350, 790])
    expect(inv.dueDate).toBeUndefined()
  })

  it('recusa arquivo vazio ou sem lançamentos', () => {
    expect(parseInvoiceCsv('', 'x.csv').ok).toBe(false)
    expect(parseInvoiceCsv('date,title,amount\n', 'x.csv').ok).toBe(false)
    expect(parseInvoiceCsv('nome,idade\nAna,30\n', 'x.csv').ok).toBe(false)
  })
})

describe('parseInvoiceCsv: Itaú e outros formatos', () => {
  it('ponto e vírgula, cabeçalho em português e parcela no fim ("03/10")', () => {
    const text = `Data;Lançamento;Valor (R$)
02/03/2026;SUPERMERCADO EXEMPLO;150,00
05/03/2026;LOJA FICTICIA 03/10;89,90
09/03/2026;PAGAMENTO EFETUADO;-1.000,00
10/03/2026;IOF COMPRA EXTERIOR;2,15
`
    const r = parseInvoiceCsv(text, 'fatura-itau.csv')
    expect(r.ok).toBe(true)
    if (!r.ok) return
    expect(r.invoice.bank).toBe('itau')
    const [mercado, loja, pagamento, iof] = r.invoice.lines
    expect(mercado).toMatchObject({ kind: 'compra', amountCents: 15000, date: '2026-03-02' })
    expect(loja).toMatchObject({
      kind: 'parcela',
      description: 'LOJA FICTICIA',
      installment: { n: 3, of: 10 }
    })
    expect(pagamento?.kind).toBe('pagamento')
    expect(iof?.kind).toBe('ajuste')
    expect(summarizeInvoice(r.invoice.lines).total).toBe(15000 + 8990 + 215)
  })

  it('sem cabeçalho: acha data, valor e descrição em cada linha', () => {
    const text = `05/03/2026;CINEMA EXEMPLO;40,00\n06/03/2026;FARMACIA FICTICIA;25,50\n`
    const r = parseInvoiceCsv(text, 'itau.csv')
    expect(r.ok).toBe(true)
    if (!r.ok) return
    expect(r.invoice.lines.map((l) => [l.description, l.amountCents])).toEqual([
      ['CINEMA EXEMPLO', 4000],
      ['FARMACIA FICTICIA', 2550]
    ])
  })

  it('extrato com débitos negativos: inverte o sinal', () => {
    const text = `data;descricao;valor\n05/03/2026;COMPRA A;-40,00\n06/03/2026;COMPRA B;-10,00\n07/03/2026;ESTORNO C;5,00\n`
    const r = parseInvoiceCsv(text, 'extrato.csv', { bank: 'itau' })
    expect(r.ok).toBe(true)
    if (!r.ok) return
    expect(r.invoice.lines.map((l) => l.amountCents)).toEqual([4000, 1000, -500])
    expect(summarizeInvoice(r.invoice.lines).total).toBe(4500)
  })
})

describe('applyInvoiceTotal', () => {
  const now = new Date(2026, 3, 10)

  it('atualiza o único gasto de cartão do mês e dá nome ao banco; desfazer volta tudo', () => {
    const db = makeDb()
    const cartao = catId(db, 'Cartão')
    db.months['2026-03'] = emptyMonth()
    db.months['2026-03'].expenses.push(
      expense({
        id: 'f',
        categoryId: cartao,
        amountCents: 50000,
        description: 'Fatura do cartão',
        status: 'pendente'
      }),
      expense({ id: 'm', categoryId: catId(db, 'Compras'), amountCents: 100 })
    )
    const r = applyInvoiceTotal(
      db,
      { bank: 'nubank', monthKey: '2026-03', totalCents: 123456, dueDate: '2026-04-08' },
      now
    )
    expect(r).toMatchObject({ ok: true, expenseId: 'f', created: false, createdMonth: false })
    const f = db.months['2026-03']!.expenses.find((e) => e.id === 'f')!
    expect(f).toMatchObject({
      description: 'Fatura Nubank',
      amountCents: 123456,
      dueDate: '2026-04-08',
      status: 'pendente'
    })
    if (!r.ok) return
    undoInvoiceTotal(db, r)
    expect(f).toMatchObject({ description: 'Fatura do cartão', amountCents: 50000 })
    expect(f.dueDate).toBeUndefined()
  })

  it('com dois bancos: cada fatura vai para o seu gasto', () => {
    const db = makeDb()
    db.months['2026-03'] = emptyMonth()
    db.months['2026-03'].expenses.push(
      expense({ id: 'g', categoryId: catId(db, 'Cartão'), amountCents: 1, description: '' })
    )
    applyInvoiceTotal(db, { bank: 'nubank', monthKey: '2026-03', totalCents: 1000 }, now)
    const r = applyInvoiceTotal(db, { bank: 'itau', monthKey: '2026-03', totalCents: 2000 }, now)
    expect(r).toMatchObject({ ok: true, created: true })
    const list = db.months['2026-03']!.expenses.map((e) => [e.description, e.amountCents])
    expect(list).toEqual([
      ['Fatura Nubank', 1000],
      ['Fatura Itaú', 2000]
    ])
    // importar de novo atualiza o mesmo gasto
    applyInvoiceTotal(db, { bank: 'itau', monthKey: '2026-03', totalCents: 2500 }, now)
    expect(db.months['2026-03']!.expenses).toHaveLength(2)
    expect(db.months['2026-03']!.expenses[1]?.amountCents).toBe(2500)
  })

  it('mantém a descrição que já cita o banco e o status pago', () => {
    const db = makeDb()
    db.months['2026-03'] = emptyMonth()
    db.months['2026-03'].expenses.push(
      expense({
        id: 'n',
        categoryId: catId(db, 'Cartão'),
        amountCents: 1,
        description: 'Cartão Nubank roxo',
        status: 'pago',
        paidAt: '2026-04-08'
      })
    )
    applyInvoiceTotal(db, { bank: 'nubank', monthKey: '2026-03', totalCents: 777 }, now)
    expect(db.months['2026-03']!.expenses[0]).toMatchObject({
      description: 'Cartão Nubank roxo',
      amountCents: 777,
      status: 'pago'
    })
  })

  it('cria o gasto quando não há cartão no mês, e avisa se havia vários genéricos', () => {
    const db = makeDb()
    const cartao = catId(db, 'Cartão')
    db.months['2026-03'] = emptyMonth()
    let r = applyInvoiceTotal(db, { bank: 'nubank', monthKey: '2026-03', totalCents: 500 }, now)
    expect(r).toMatchObject({ ok: true, created: true })
    expect(r.ok && r.warning).toBeFalsy()
    expect(db.months['2026-03']!.expenses[0]).toMatchObject({
      description: 'Fatura Nubank',
      categoryId: cartao,
      status: 'pendente',
      paidBy: 'eu',
      date: '2026-04-10'
    })

    const db2 = makeDb()
    db2.months['2026-03'] = emptyMonth()
    db2.months['2026-03'].expenses.push(
      expense({ categoryId: catId(db2, 'Cartão'), amountCents: 1, description: 'A' }),
      expense({ categoryId: catId(db2, 'Cartão'), amountCents: 1, description: 'B' })
    )
    r = applyInvoiceTotal(db2, { bank: 'itau', monthKey: '2026-03', totalCents: 500 }, now)
    expect(r).toMatchObject({ ok: true, created: true })
    expect(r.ok && r.warning).toContain('2 gastos')
  })

  it('mês ainda não aberto é criado (e desfazer remove); mês fechado recusa', () => {
    const db = makeDb()
    const r = applyInvoiceTotal(db, { bank: 'nubank', monthKey: '2026-05', totalCents: 900 }, now)
    expect(r).toMatchObject({ ok: true, created: true, createdMonth: true })
    expect(db.months['2026-05']).toBeDefined()
    if (r.ok) undoInvoiceTotal(db, r)
    expect(db.months['2026-05']).toBeUndefined()

    db.months['2026-02'] = { ...emptyMonth(), closed: true }
    const closed = applyInvoiceTotal(
      db,
      { bank: 'nubank', monthKey: '2026-02', totalCents: 900 },
      now
    )
    expect(closed).toMatchObject({ ok: false })
    expect(!closed.ok && closed.message).toContain('fechado')
  })

  it('sem categoria de cartão: cria "Cartão" e desfazer tira a categoria', () => {
    const db = makeDb()
    db.categories = db.categories.filter((c) => c.name !== 'Cartão')
    db.months['2026-03'] = emptyMonth()
    const r = applyInvoiceTotal(db, { bank: 'nubank', monthKey: '2026-03', totalCents: 100 }, now)
    expect(r.ok && r.createdCategoryId).toBeTruthy()
    expect(db.categories.some((c) => c.name === 'Cartão')).toBe(true)
    if (r.ok) undoInvoiceTotal(db, r)
    expect(db.categories.some((c) => c.name === 'Cartão')).toBe(false)
  })

  it('recusa total zero ou negativo', () => {
    const db = makeDb()
    expect(
      applyInvoiceTotal(db, { bank: 'nubank', monthKey: '2026-03', totalCents: 0 }, now).ok
    ).toBe(false)
  })
})
