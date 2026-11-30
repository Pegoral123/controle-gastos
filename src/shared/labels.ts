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
