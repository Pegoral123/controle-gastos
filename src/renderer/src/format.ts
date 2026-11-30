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

/** Frase do topo da tela Mês. `tempo`: passado, atual ou futuro em relação a hoje. */
export function headline(
  t: Pick<MonthTotals, 'sobraPrevista' | 'pendente'>,
  contasAPagar: number,
  currency: Currency,
  tempo: 'passado' | 'atual' | 'futuro' = 'atual'
): Headline {
  const neg = t.sobraPrevista < 0
  const verbo = tempo === 'passado' ? (neg ? 'Faltaram' : 'Sobraram') : neg ? 'Faltam' : 'Sobram'
  const detalhe = neg
    ? `O previsto passou da renda em ${money(t.sobraPrevista)} (negativo).`
    : contasAPagar === 0
      ? tempo === 'atual'
        ? 'Tudo pago este mês.'
        : 'Nenhuma conta a pagar.'
      : `Se você pagar ${contasAPagar === 1 ? 'a conta prevista' : `as ${contasAPagar} contas previstas`}. Ainda falta pagar ${money(t.pendente, { currency })}.`
  return {
    verbo,
    valor: money(Math.abs(t.sobraPrevista), { currency }),
    positivo: !neg,
    detalhe
  }
}
