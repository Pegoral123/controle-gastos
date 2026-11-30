// Texto do "Copiar texto" do Relatório, no formato do antigo bloco de notas.
import type { Db } from './schema'
import { monthTotals, totalsByCategory } from './calc'
import { currencyFor } from './currency'
import { monthLabel } from './dates'
import { formatMoney } from './money'
import { isSectionEmpty } from './month'
import { expenseLabelText } from './labels'

const STATUS_TEXT = {
  sem_avanco: 'sem avanço',
  avancou: 'avançou',
  pausada: 'parou',
  concluida: 'concluí'
} as const

export function monthReportText(db: Db, key: string): string {
  const m = db.months[key]
  const title = monthLabel(key).toUpperCase()
  if (!m) return `${title}\nMês ainda não aberto.\n`
  const cur = currencyFor(db, key)
  const f = (c: number): string => formatMoney(c, cur)
  const t = monthTotals(m)
  const lines: string[] = [title]
  lines.push(
    `Entrou: ${f(t.entradasPrevistas)} | Saiu: ${f(t.saidasPrevistas)} | Guardou: ${f(t.guardado)} | Sobrou: ${t.sobraPrevista < 0 ? '−' : ''}${f(Math.abs(t.sobraPrevista))}`
  )

  const cats = totalsByCategory(m)
  if (cats.length) {
    lines.push('', 'Gastos')
    for (const c of cats) {
      const name = db.categories.find((x) => x.id === c.categoryId)?.name ?? 'Sem categoria'
      lines.push(`- ${name}: ${f(c.cents)}`)
    }
  }
  if (t.pendente > 0) lines.push(`Ainda a pagar: ${f(t.pendente)}`)

  const others = m.expenses.filter((e) => e.paidBy === 'outro')
  if (others.length) {
    lines.push('', 'Pago por outras pessoas')
    for (const e of others) {
      const name = expenseLabelText(
        db.categories.find((x) => x.id === e.categoryId)?.name,
        e.description
      )
      lines.push(`- ${name}: ${f(e.amountCents)} (${e.paidByName || 'outra pessoa'})`)
    }
  }

  const goals = m.goalChecks
    .map((c) => ({ c, g: db.goals.find((x) => x.id === c.goalId) }))
    .filter((x) => x.g)
    .sort((a, b) => a.g!.order - b.g!.order)
  if (goals.length) {
    lines.push('', 'Metas')
    for (const { c, g } of goals) {
      lines.push(
        `- ${g!.title}${g!.archived ? ' (arquivada)' : ''}: ${STATUS_TEXT[c.status]}${c.note.trim() ? ` (${c.note.trim()})` : ''}`
      )
    }
  }

  for (const s of m.journal.sections) {
    if (isSectionEmpty(s)) continue
    lines.push('', s.title || 'Anotações', s.text.trim())
  }
  return lines.join('\n') + '\n'
}
