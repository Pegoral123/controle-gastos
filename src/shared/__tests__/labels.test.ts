import { describe, expect, it } from 'vitest'
import { expenseLabel, expenseLabelText } from '../labels'

describe('rótulo do gasto', () => {
  it('sem descrição mostra só a categoria (não duplica)', () => {
    expect(expenseLabel('Cartão', '')).toEqual({ main: 'Cartão', extra: '' })
    expect(expenseLabelText('Cartão', '   ')).toBe('Cartão')
  })
  it('descrição igual à categoria também não duplica', () => {
    expect(expenseLabelText('Luz', ' luz ')).toBe('Luz')
  })
  it('categoria primeiro, depois a descrição', () => {
    expect(expenseLabelText('Cartão', 'Fatura de novembro')).toBe('Cartão · Fatura de novembro')
  })
  it('categoria removida ou ausente', () => {
    expect(expenseLabelText(undefined, 'Mercado')).toBe('Sem categoria · Mercado')
  })
})
