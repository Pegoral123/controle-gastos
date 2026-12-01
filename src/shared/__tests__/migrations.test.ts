import { describe, expect, it } from 'vitest'
import { migrate } from '../migrations'
import { parseDb } from '../schema'
import { toCsv } from '../csv'
import { acceptanceMonth, makeDb } from './fixtures'

describe('migrate e validação', () => {
  it('aceita o banco padrão', () => {
    const r = migrate(JSON.parse(JSON.stringify(makeDb())))
    expect(r.ok).toBe(true)
  })

  it('migra a v1: vencimento das contas fixas e data de pagamento dos pagos', () => {
    const v1 = JSON.parse(JSON.stringify(makeDb()))
    v1.schemaVersion = 1
    delete v1.settings.currencyChanges
    v1.months['2026-03'] = {
      incomes: [],
      savings: [],
      goalChecks: [],
      journal: { sections: [] },
      closed: false,
      createdAt: '2026-03-01T10:00',
      expenses: [
        {
          id: 'a',
          description: 'Luz',
          categoryId: v1.categories[1].id,
          amountCents: 100,
          date: '2026-03-10',
          status: 'pendente',
          paidBy: 'eu',
          recurringId: 'r1'
        },
        {
          id: 'b',
          description: 'Mercado',
          categoryId: v1.categories[8].id,
          amountCents: 200,
          date: '2026-03-03',
          status: 'pago',
          paidBy: 'eu'
        }
      ]
    }
    const r = migrate(v1)
    expect(r).toMatchObject({ ok: true, migratedFrom: 1 })
    if (!r.ok) return
    expect(r.db.schemaVersion).toBe(5)
    expect(r.db.settings.currencyChanges).toEqual([])
    const [luz, mercado] = r.db.months['2026-03']!.expenses
    expect(luz).toMatchObject({ dueDate: '2026-03-10' })
    expect(luz?.paidAt).toBeUndefined()
    expect(mercado).toMatchObject({ paidAt: '2026-03-03' })
    expect(mercado?.dueDate).toBeUndefined()
  })

  it('migra a v3: entrada recebida ganha a data de recebimento', () => {
    const v3 = JSON.parse(JSON.stringify(makeDb()))
    v3.schemaVersion = 3
    v3.months['2026-04'] = {
      expenses: [],
      savings: [],
      goalChecks: [],
      journal: { sections: [] },
      closed: false,
      createdAt: '2026-04-01T10:00',
      incomes: [
        { id: 'a', description: 'Salário', amountCents: 100, date: '2026-04-05', received: true },
        { id: 'b', description: 'Freela', amountCents: 50, date: '2026-04-20', received: false }
      ]
    }
    const r = migrate(v3)
    expect(r).toMatchObject({ ok: true, migratedFrom: 3 })
    if (!r.ok) return
    expect(r.db.schemaVersion).toBe(5)
    const [salario, freela] = r.db.months['2026-04']!.incomes
    expect(salario?.receivedAt).toBe('2026-04-05')
    expect(freela?.receivedAt).toBeUndefined()
  })

  it('migra a v4: meta cujo último andamento marcado é Concluí fica concluída', () => {
    const v4 = JSON.parse(JSON.stringify(makeDb()))
    v4.schemaVersion = 4
    v4.goals = [
      { id: 'g1', title: 'Fim', order: 1, archived: false, createdAt: '2026-01-01' },
      { id: 'g2', title: 'Continua', order: 2, archived: false, createdAt: '2026-01-01' }
    ]
    const month = (s1: string, s2: string) => ({
      incomes: [],
      expenses: [],
      savings: [],
      journal: { sections: [] },
      closed: false,
      createdAt: '2026-01-01T10:00',
      goalChecks: [
        { goalId: 'g1', status: s1, note: '' },
        { goalId: 'g2', status: s2, note: '' }
      ]
    })
    v4.months['2026-01'] = month('avancou', 'concluida')
    v4.months['2026-02'] = month('concluida', 'avancou')
    v4.months['2026-03'] = month('sem_avanco', 'sem_avanco')
    const r = migrate(v4)
    expect(r).toMatchObject({ ok: true, migratedFrom: 4 })
    if (!r.ok) return
    expect(r.db.goals[0]?.completedIn).toBe('2026-02')
    expect(r.db.goals[1]?.completedIn).toBeUndefined()
  })

  it('recusa versão futura com mensagem clara', () => {
    const r = migrate({ ...makeDb(), schemaVersion: 99 })
    expect(r).toMatchObject({ ok: false, reason: 'future-version' })
  })

  it('recusa arquivo sem schemaVersion ou que não é objeto', () => {
    expect(migrate([])).toMatchObject({ ok: false, reason: 'invalid' })
    expect(migrate({ foo: 1 })).toMatchObject({ ok: false, reason: 'invalid' })
  })

  it('recusa dinheiro em float e saída sem categoria', () => {
    const db = makeDb()
    const bad = JSON.parse(JSON.stringify(db))
    bad.months['2026-01'] = JSON.parse(JSON.stringify(acceptanceMonth(db)))
    bad.months['2026-01'].incomes[0].amountCents = 10.5
    expect(parseDb(bad).ok).toBe(false)

    const bad2 = JSON.parse(JSON.stringify(db))
    bad2.recurring.push({
      id: 'r',
      description: 'x',
      type: 'saida',
      amountCents: 1,
      frequency: 'mensal',
      startMonth: '2026-01',
      active: true
    })
    const r = parseDb(bad2)
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.message).toContain('categoria')
  })
})

describe('CSV', () => {
  it('usa ponto e vírgula, vírgula decimal e escapa aspas', () => {
    const db = makeDb()
    const m = acceptanceMonth(db)
    m.incomes[0]!.description = 'Salário "extra"; bônus'
    db.months['2026-01'] = m
    const csv = toCsv(db, ['2026-01'])
    const lines = csv.trim().split('\r\n')
    expect(lines[0]).toBe(
      'Mês;Tipo;Data;Descrição;Categoria;Valor;Moeda;Situação;Vencimento;Pago em;Pago por'
    )
    expect(lines[1]).toBe(
      '2026-01;Entrada;05/01/2026;"Salário ""extra""; bônus";;2.500,00;BRL;Recebido;;;'
    )
    expect(csv).toContain(';Avó')
    expect(lines).toHaveLength(1 + 2 + 8 + 2)
  })
})
