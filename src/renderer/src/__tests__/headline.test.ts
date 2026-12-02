// Dados FICTÍCIOS.
import { describe, expect, it } from 'vitest'
import { headline } from '../format'

const base = {
  entradasPrevistas: 235000,
  entradasRecebidas: 235000,
  pendente: 174718,
  sobraPrevista: 20282,
  sobraRealizada: 195000
}

describe('headline do Mês', () => {
  it('o valor grande é a sobra de agora, não a prevista', () => {
    const h = headline(base, 7, 'BRL', 'passado')
    expect(h.verbo).toBe('Sobraram')
    expect(h.valor).toBe('R$ 1.950,00')
    expect(h.detalhe).toBe(
      'Ainda falta pagar 7 contas (R$ 1.747,18). Pagando tudo, sobram R$ 202,82.'
    )
  })

  it('marcar e desmarcar como pago muda o valor', () => {
    // pagou uma conta de 300,00
    const depois = headline(
      { ...base, pendente: 144718, sobraRealizada: 165000 },
      6,
      'BRL',
      'atual'
    )
    expect(depois.valor).toBe('R$ 1.650,00')
    // desmarcou: volta
    expect(headline(base, 7, 'BRL', 'atual').valor).toBe('R$ 1.950,00')
  })

  it('tudo pago e recebido: valor = prevista', () => {
    const h = headline({ ...base, pendente: 0, sobraRealizada: 20282 }, 0, 'BRL', 'atual')
    expect(h.valor).toBe('R$ 202,82')
    expect(h.detalhe).toBe('Tudo pago e recebido este mês.')
  })

  it('falta receber e pagar; no fim fica negativo', () => {
    const h = headline(
      {
        entradasPrevistas: 100000,
        entradasRecebidas: 0,
        pendente: 30000,
        sobraPrevista: -10000,
        sobraRealizada: -80000
      },
      1,
      'BRL',
      'atual'
    )
    expect(h.verbo).toBe('Faltam')
    expect(h.valor).toBe('R$ 800,00')
    expect(h.positivo).toBe(false)
    expect(h.detalhe).toBe(
      'Ainda falta receber R$ 1.000,00 e pagar 1 conta (R$ 300,00). Com tudo recebido e pago, faltam R$ 100,00 (negativo).'
    )
  })
})
