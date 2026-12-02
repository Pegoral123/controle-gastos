import { describe, expect, it } from 'vitest'
import { expenseLabel, expenseLabelText, savingDescription, savingLabelText } from '../labels'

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

describe('savingLabel (reserva)', () => {
  it('tipo primeiro, com maiúscula; descrição depois', () => {
    expect(savingLabelText('deposito', 'Viagem de férias')).toBe('Guardei · Viagem de férias')
    expect(savingLabelText('retirada', 'Conserto do carro')).toBe('Retirei · Conserto do carro')
  })
  it('sem descrição (ou com a descrição automática antiga) mostra só o tipo', () => {
    expect(savingLabelText('deposito', '')).toBe('Guardei')
    expect(savingLabelText('deposito', 'guardei')).toBe('Guardei')
    expect(savingLabelText('deposito', 'Guardei')).toBe('Guardei')
    expect(savingLabelText('retirada', 'Retirada')).toBe('Retirei')
    expect(savingDescription(' Retirada ')).toBe('')
  })
})
