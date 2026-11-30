import { describe, expect, it } from 'vitest'
import { centsToInput, formatBRL, formatSignedBRL, parseBRL } from '../money'

describe('parseBRL', () => {
  it.each([
    ['2.220', 222000],
    ['2220', 222000],
    ['2.220,50', 222050],
    ['11,9', 1190],
    ['11,90', 1190],
    ['R$ 1.234,56', 123456],
    ['1234.56', 123456],
    ['11.9', 1190],
    ['1.234.567,89', 123456789],
    ['0,05', 5],
    [' 95 ', 9500]
  ])('"%s" → %i centavos', (input, cents) => {
    expect(parseBRL(input)).toBe(cents)
  })

  it.each(['', 'abc', '-10', '1,2,3', '12,345', '1.23.4', '2.22.0', '1.2345', ',', '.'])(
    'rejeita "%s"',
    (input) => {
      expect(parseBRL(input)).toBeNull()
    }
  )

  it('nunca usa float para guardar: 0,1 + 0,2 continua exato', () => {
    expect((parseBRL('0,1') ?? 0) + (parseBRL('0,2') ?? 0)).toBe(30)
  })
})

describe('formatação', () => {
  it('formata em reais', () => {
    expect(formatBRL(222000)).toBe('R$ 2.220,00')
    expect(formatBRL(5)).toBe('R$ 0,05')
  })
  it('mostra o sinal explícito', () => {
    expect(formatSignedBRL(-44000)).toBe('−R$ 440,00')
    expect(formatSignedBRL(16800)).toBe('+R$ 168,00')
    expect(formatSignedBRL(0)).toBe('R$ 0,00')
  })
  it('valor para campo de edição volta ao mesmo número', () => {
    expect(parseBRL(centsToInput(123456))).toBe(123456)
  })
})
