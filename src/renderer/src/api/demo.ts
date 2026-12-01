// Dados de DEMONSTRAÇÃO para a prévia no navegador. Todos fictícios.
import type { Db, Month } from '@shared/schema'
import { createDefaultDb } from '@shared/defaults'
import { addMonths, currentMonthKey, dateInMonth, todayIso } from '@shared/dates'
import { createMonth } from '@shared/month'
import { newId } from '@shared/ids'

export function createDemoDb(now: Date = new Date()): Db {
  const db = createDefaultDb()
  const cat = (name: string): string => db.categories.find((c) => c.name === name)!.id
  const current = currentMonthKey(now)
  const today = todayIso(now)
  const first = addMonths(current, -6)

  const rec = (
    description: string,
    type: 'entrada' | 'saida',
    amountCents: number,
    dueDay: number,
    categoryId?: string
  ) => {
    db.recurring.push({
      id: newId(),
      description,
      type,
      amountCents,
      frequency: 'mensal',
      dueDay,
      startMonth: first,
      active: true,
      ...(categoryId ? { categoryId } : {})
    })
  }
  rec('Salário', 'entrada', 250000, 5)
  rec('Aluguel do quarto', 'entrada', 60000, 28)
  rec('Luz', 'saida', 21000, 10, cat('Luz'))
  rec('Gás', 'saida', 12000, 15, cat('Gás'))
  rec('Água', 'saida', 7000, 18, cat('Água'))
  rec('Internet', 'saida', 9900, 20, cat('Internet'))
  rec('Telefone', 'saida', 3500, 12, cat('Telefone'))
  rec('Academia', 'saida', 9000, 5, cat('Academia'))
  db.recurring.push({
    id: newId(),
    description: 'Música (plano anual)',
    type: 'saida',
    categoryId: cat('Assinaturas'),
    amountCents: 11900,
    frequency: 'anual',
    month: Number(addMonths(current, -2).slice(5, 7)),
    dueDay: 8,
    startMonth: first,
    active: true
  })

  const goals = [
    'Estudar inglês 3x por semana',
    'Reserva de emergência de R$ 5.000',
    'Ler um livro por mês'
  ]
  goals.forEach((title, i) =>
    db.goals.push({ id: newId(), title, order: i + 1, archived: false, createdAt: `${first}-01` })
  )
  // meta concluída em outubro: some dos meses seguintes e aparece em Concluídas
  const doneGoalId = newId()
  const doneIn = addMonths(first, 4)
  db.goals.push({
    id: doneGoalId,
    title: 'Organizar os documentos da casa',
    order: goals.length + 1,
    archived: false,
    createdAt: `${first}-01`,
    completedIn: doneIn
  })
  const doneStatuses = ['sem_avanco', 'avancou', 'avancou', 'pausada', 'concluida'] as const

  // variações fixas (sem aleatoriedade) para os gráficos terem forma
  const cartao = [82000, 91500, 76000, 104000, 88000, 95000, 61000]
  const compras = [52000, 61000, 48000, 70500, 55000, 64000, 38000]
  const lazer = [12000, 18000, 9000, 25000, 14000, 21000, 6000]
  const transporte = [8000, 9500, 7000, 11000, 8500, 9000, 4000]
  const guardei = [60000, 50000, 70000, 30000, 60000, 55000, 50000]
  const luz = [19800, 21500, 23100, 20400, 22600, 24100, 21000]
  const statuses = [
    ['sem_avanco', 'avancou', 'sem_avanco'],
    ['avancou', 'avancou', 'pausada'],
    ['avancou', 'sem_avanco', 'avancou'],
    ['sem_avanco', 'avancou', 'avancou'],
    ['avancou', 'avancou', 'concluida'],
    ['avancou', 'sem_avanco', 'avancou'],
    ['sem_avanco', 'sem_avanco', 'sem_avanco']
  ] as const

  for (let i = 0; i <= 6; i++) {
    const key = addMonths(first, i)
    const m: Month = createMonth(db, key, { now })
    const isCurrent = key === current
    const day = (d: number): string => dateInMonth(key, d)

    // contas fixas: luz varia; água paga por outra pessoa em dois meses
    for (const e of m.expenses) {
      if (e.categoryId === cat('Luz')) e.amountCents = luz[i]!
      e.date = dateInMonth(key, 1)
      const due = e.dueDate ?? e.date
      e.status = !isCurrent || due <= today ? 'pago' : 'pendente'
      if (e.status === 'pago') e.paidAt = due
      if (e.categoryId === cat('Água') && (i === 2 || i === 5)) {
        e.paidBy = 'outro'
        e.paidByName = 'Avó'
        e.note = 'Ajuda neste mês'
      }
    }
    for (const inc of m.incomes) {
      inc.received = !isCurrent || inc.date <= today
      if (inc.received) inc.receivedAt = inc.date
    }
    if (isCurrent) {
      // mostra na demonstração uma conta atrasada e uma entrada ainda não recebida
      const internet = m.expenses.find((e) => e.categoryId === cat('Internet'))
      if (internet) {
        internet.status = 'pendente'
        delete internet.paidAt
      }
      const aluguel = m.incomes.find((x) => x.description.startsWith('Aluguel'))
      if (aluguel) {
        aluguel.received = false
        delete aluguel.receivedAt
      }
      // uma conta paga adiantada hoje, para o selo verde "pago" aparecer no mês atual
      const early = m.expenses
        .filter((e) => e.status === 'pendente' && e.categoryId !== cat('Internet'))
        .sort((a, b) => ((a.dueDate ?? a.date) < (b.dueDate ?? b.date) ? -1 : 1))[0]
      if (early) {
        early.status = 'pago'
        early.paidAt = today
      }
    }

    const add = (categoryId: string, description: string, cents: number, d: number) => {
      const date = day(d)
      if (isCurrent && date > today) return
      m.expenses.push({
        id: newId(),
        description,
        categoryId,
        amountCents: cents,
        date,
        status: 'pago',
        paidAt: date,
        paidBy: 'eu'
      })
    }
    // a fatura do cartão é gasto do mês, mas vence dia 8 do mês seguinte
    const cartaoDue = dateInMonth(addMonths(key, 1), 8)
    m.expenses.push({
      id: newId(),
      description: 'Fatura do cartão',
      categoryId: cat('Cartão'),
      amountCents: cartao[i]!,
      date: day(28),
      dueDate: cartaoDue,
      status: cartaoDue <= today ? 'pago' : 'pendente',
      ...(cartaoDue <= today ? { paidAt: cartaoDue } : {}),
      paidBy: 'eu'
    })
    add(cat('Compras'), 'Mercado do mês', compras[i]!, 3)
    add(cat('Lazer'), 'Cinema e lanche', lazer[i]!, 14)
    add(cat('Transporte'), 'Passagens', transporte[i]!, 2)

    // no mês atual, o depósito na reserva só entra depois do dia 6 (nada com data futura)
    if (!isCurrent || day(6) <= today) {
      m.savings.push({
        id: newId(),
        description: 'Reserva',
        amountCents: guardei[i]!,
        date: day(6),
        type: 'deposito'
      })
    }
    if (i === 3) {
      m.savings.push({
        id: newId(),
        description: 'Conserto do celular',
        amountCents: 20000,
        date: day(22),
        type: 'retirada'
      })
    }

    m.goalChecks.forEach((g, gi) => {
      g.status =
        g.goalId === doneGoalId
          ? (doneStatuses[i] ?? 'sem_avanco')
          : (statuses[i]![gi] ?? 'sem_avanco')
      g.note = g.status === 'avancou' && gi === 0 ? 'Duas aulas na semana' : ''
    })
    if (!isCurrent) {
      m.journal.sections[0]!.text =
        i === 3
          ? 'Mês apertado: o cartão veio alto por causa de presentes e precisei tirar da reserva para o conserto do celular.'
          : 'Mês dentro do planejado.'
      if (i === 3) m.journal.sections[1]!.text = 'Cortar pedidos de comida no cartão.'
    }
    m.closed = i < 5
    db.months[key] = m
  }
  return db
}

/**
 * Fatura de DEMONSTRAÇÃO no formato do CSV do Nubank (date,title,amount), com compras do mês
 * passado e vencimento no dia 8 deste mês. Tudo fictício.
 */
export function demoInvoiceCsv(now: Date = new Date()): { name: string; text: string } {
  const current = currentMonthKey(now)
  const month = addMonths(current, -1)
  const due = dateInMonth(current, 8)
  const d = (day: number): string => dateInMonth(month, day)
  const rows: Array<[string, string, string]> = [
    [d(28), 'Padaria Pão Quente', '18,90'],
    [d(27), 'Mercado Bom Preço', '214,37'],
    [d(26), 'IOF de "Streaming Global"', '1,93'],
    [d(26), 'Streaming Global', '55,90'],
    [d(22), 'Posto Avenida', '150,00'],
    [d(20), 'Estorno de "Loja Online" (Loja Online)', '- 19,90'],
    [d(18), 'Loja de Roupas Centro - Parcela 2/5', '79,80'],
    [d(15), 'Restaurante Sabor', '62,50'],
    [d(12), 'Farmácia Saúde', '34,15'],
    [d(11), 'Assinatura Exemplo', '1.200,00'],
    [d(11), 'Crédito de "Assinatura Exemplo"', '- 1.200,00'],
    [d(10), 'App de Transporte', '23,40'],
    [d(8), 'Pagamento recebido', '- 912,44'],
    [d(5), 'Loja Online', '39,80'],
    [d(1), 'Eletrônicos Exemplo - Parcela 4/10', '129,90'],
    [d(1), 'Curso Online - Parcela 1/3', '99,00']
  ]
  const cell = (v: string): string => (/[",]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v)
  const text = ['date,title,amount', ...rows.map(([a, b, c]) => `${a},${cell(b)},"${c}"`)].join(
    '\n'
  )
  return { name: `Nubank_${due}.csv`, text: `${text}\n` }
}
