// Toda formatação de dinheiro e de texto com número passa por aqui.
import type { MonthTotals } from '@shared/calc'
import { CURRENCIES, type Currency } from '@shared/money'

const nf = new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
export const MINUS = '−'

/**
 * money(-30000) → "−300,00" · money(18200, { sign: true }) → "+182,00"
 * money(18200, { currency: 'BRL' }) → "R$ 182,00"
 * Valores em centavos.
 */
export function money(cents: number, o: { sign?: boolean; currency?: Currency } = {}): string {
  const s = cents < 0 ? MINUS : o.sign && cents > 0 ? '+' : ''
  const symbol = o.currency ? `${CURRENCIES[o.currency].symbol} ` : ''
  return `${s}${symbol}${nf.format(Math.abs(cents) / 100)}`
}

/** plural(1, 'lançamento', 'lançamentos') → "1 lançamento" */
export function plural(n: number, um: string, varios: string): string {
  return `${n} ${n === 1 ? um : varios}`
}

/** Só a palavra: pluralWord(2, 'conta', 'contas') → "contas" */
export function pluralWord(n: number, um: string, varios: string): string {
  return n === 1 ? um : varios
}

export function pct(part: number, total: number): string {
  if (total <= 0) return '0%'
  return `${Math.round((part / total) * 100)}%`
}

export interface Headline {
  verbo: string
  valor: string
  /** valor positivo fica em --accent */
  positivo: boolean
  detalhe: string
}

/**
 * Frase do topo da tela Mês. O valor grande é a sobra de agora (recebido − pago − guardado):
 * acompanha cada check de pago/recebido. O detalhe diz o que ainda falta e quanto sobra no fim.
 * `tempo`: passado, atual ou futuro em relação a hoje.
 */
export function headline(
  t: Pick<
    MonthTotals,
    'sobraPrevista' | 'sobraRealizada' | 'pendente' | 'entradasPrevistas' | 'entradasRecebidas'
  >,
  contasAPagar: number,
  currency: Currency,
  tempo: 'passado' | 'atual' | 'futuro' = 'atual'
): Headline {
  const c = { currency }
  const neg = t.sobraRealizada < 0
  const verbo = tempo === 'passado' ? (neg ? 'Faltaram' : 'Sobraram') : neg ? 'Faltam' : 'Sobram'
  const faltaReceber = t.entradasPrevistas - t.entradasRecebidas

  const falta: string[] = []
  if (faltaReceber > 0) falta.push(`receber ${money(faltaReceber, c)}`)
  if (contasAPagar > 0) {
    falta.push(
      `pagar ${contasAPagar === 1 ? '1 conta' : `${contasAPagar} contas`} (${money(t.pendente, c)})`
    )
  }

  let detalhe: string
  if (falta.length) {
    const quando =
      faltaReceber > 0 && contasAPagar > 0
        ? 'Com tudo recebido e pago'
        : faltaReceber > 0
          ? 'Recebendo tudo'
          : 'Pagando tudo'
    const fim =
      t.sobraPrevista < 0
        ? `faltam ${money(-t.sobraPrevista, c)} (negativo)`
        : `sobram ${money(t.sobraPrevista, c)}`
    detalhe = `Ainda falta ${falta.join(' e ')}. ${quando}, ${fim}.`
  } else if (neg) {
    detalhe = 'Saiu mais do que entrou (negativo).'
  } else {
    detalhe = tempo === 'atual' ? 'Tudo pago e recebido este mês.' : 'Nenhuma conta a pagar.'
  }

  return { verbo, valor: money(Math.abs(t.sobraRealizada), c), positivo: !neg, detalhe }
}
