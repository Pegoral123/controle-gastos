import { describe, expect, it } from 'vitest'
import { monthReportText } from '../report'
import { acceptanceMonth, makeDb } from './fixtures'

describe('Copiar texto do relatório', () => {
  it('gera o texto no formato do bloco de notas', () => {
    const db = makeDb()
    const m = acceptanceMonth(db)
    db.goals.push({
      id: 'g',
      title: 'Melhorar de emprego',
      order: 1,
      archived: false,
      createdAt: '2026-01-01'
    })
    m.goalChecks.push({ goalId: 'g', status: 'avancou', note: '' })
    m.journal.sections = [
      { id: 'a', title: 'Como foi o mês', text: 'Mês tranquilo.' },
      { id: 'b', title: 'Problemas para mitigar', text: '  ' }
    ]
    db.months['2026-01'] = m
    const txt = monthReportText(db, '2026-01')
    expect(txt.split('\n').slice(0, 2)).toEqual([
      'JANEIRO 2026',
      'Entrou: R$ 3.000,00 | Saiu: R$ 1.750,00 | Guardou: R$ 600,00 | Sobrou: R$ 650,00'
    ])
    expect(txt).toContain('\nGastos\n- Cartão: R$ 900,00\n')
    expect(txt).toContain('Ainda a pagar: R$ 50,00')
    expect(txt).toContain('- Telefone · x: R$ 60,00 (Avó)')
    expect(txt).toContain('\nMetas\n- Melhorar de emprego: avançou\n')
    expect(txt).toContain('\nComo foi o mês\nMês tranquilo.\n')
    expect(txt).not.toContain('Problemas para mitigar')
  })

  it('meta arquivada que ficou no mês como histórico aparece marcada', () => {
    const db = makeDb()
    const m = acceptanceMonth(db)
    db.goals.push({
      id: 'g',
      title: 'Meta fictícia',
      order: 1,
      archived: true,
      createdAt: '2026-01-01'
    })
    m.goalChecks.push({ goalId: 'g', status: 'pausada', note: 'Nota fictícia' })
    db.months['2026-01'] = m
    expect(monthReportText(db, '2026-01')).toContain(
      '- Meta fictícia (arquivada): parou (Nota fictícia)'
    )
  })

  it('sobra negativa usa o sinal de menos tipográfico', () => {
    const db = makeDb()
    const m = acceptanceMonth(db)
    m.incomes = []
    db.months['2026-01'] = m
    expect(monthReportText(db, '2026-01')).toContain('Sobrou: −R$ 2.350,00')
  })
})
