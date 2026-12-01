// Como um gasto aparece em listas e textos: a categoria vem primeiro; a descrição só
// aparece se existir e for diferente do nome da categoria ("Cartão", "Cartão · Fatura de novembro").

export interface ExpenseLabel {
  /** nome da categoria (sempre presente) */
  main: string
  /** descrição, ou '' quando vazia ou igual à categoria */
  extra: string
}

const norm = (s: string): string => s.trim().toLocaleLowerCase('pt-BR')

export function expenseLabel(categoryName: string | undefined, description: string): ExpenseLabel {
  const main = categoryName?.trim() || 'Sem categoria'
  const d = description.trim()
  return { main, extra: d && norm(d) !== norm(main) ? d : '' }
}

/** "Cartão" ou "Cartão · Fatura de novembro" */
export function expenseLabelText(categoryName: string | undefined, description: string): string {
  const l = expenseLabel(categoryName, description)
  return l.extra ? `${l.main} · ${l.extra}` : l.main
}

// ---------- reserva ----------
// Na reserva, o tipo faz o papel da categoria: "Guardei" ou "Retirei" vem primeiro; a descrição
// só aparece se existir. Descrições automáticas antigas ("Guardei", "Retirada") contam como vazias.
const SAVING_DEFAULTS = new Set(['guardei', 'retirei', 'retirada'])

export function savingTypeLabel(type: 'deposito' | 'retirada'): string {
  return type === 'deposito' ? 'Guardei' : 'Retirei'
}

/** Descrição escrita pela pessoa ('' quando vazia ou automática). */
export function savingDescription(description: string): string {
  const d = description.trim()
  return d && !SAVING_DEFAULTS.has(norm(d)) ? d : ''
}

export function savingLabel(type: 'deposito' | 'retirada', description: string): ExpenseLabel {
  return { main: savingTypeLabel(type), extra: savingDescription(description) }
}

/** "Guardei" ou "Guardei · Viagem" */
export function savingLabelText(type: 'deposito' | 'retirada', description: string): string {
  const l = savingLabel(type, description)
  return l.extra ? `${l.main} · ${l.extra}` : l.main
}
