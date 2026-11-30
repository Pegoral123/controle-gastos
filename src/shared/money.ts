export const CURRENCIES = {
  BRL: { code: 'BRL', name: 'Real', symbol: 'R$' },
  EUR: { code: 'EUR', name: 'Euro', symbol: '€' },
  USD: { code: 'USD', name: 'Dólar', symbol: 'US$' }
} as const
export type Currency = keyof typeof CURRENCIES
export const CURRENCY_CODES = Object.keys(CURRENCIES) as Currency[]

const formatters = new Map<Currency, Intl.NumberFormat>()
function formatter(currency: Currency): Intl.NumberFormat {
  let f = formatters.get(currency)
  if (!f) {
    f = new Intl.NumberFormat('pt-BR', { style: 'currency', currency })
    formatters.set(currency, f)
  }
  return f
}
const plain = new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

/** 222000 → "R$ 2.220,00" / "€ 2.220,00" / "US$ 2.220,00". Sempre no padrão brasileiro de número. */
export function formatMoney(cents: number, currency: Currency = 'BRL'): string {
  return formatter(currency)
    .format(cents / 100)
    .replace(/\s/g, ' ')
}

/** Com sinal explícito, para sobra e diferenças: "+R$ 10,00" / "−€ 10,00". */
export function formatSignedMoney(cents: number, currency: Currency = 'BRL'): string {
  if (cents === 0) return formatMoney(0, currency)
  const sign = cents > 0 ? '+' : '−'
  return sign + formatMoney(Math.abs(cents), currency)
}

/** Valor curto para eixos de gráfico: "R$ 2,2 mil". */
export function formatCompactMoney(cents: number, currency: Currency = 'BRL'): string {
  const v = cents / 100
  const symbol = CURRENCIES[currency].symbol
  if (Math.abs(v) >= 1000) {
    return `${symbol} ` + (v / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 1 }) + ' mil'
  }
  return `${symbol} ` + Math.round(v).toLocaleString('pt-BR')
}

export const formatBRL = (cents: number): string => formatMoney(cents, 'BRL')
export const formatSignedBRL = (cents: number): string => formatSignedMoney(cents, 'BRL')

/** 222000 → "2.220,00" (para preencher campos de edição). */
export function centsToInput(cents: number): string {
  return plain.format(cents / 100)
}

/**
 * Converte o que o usuário digitou para centavos. Retorna null se não for um valor válido.
 * Aceita: "2.220", "2220", "2.220,50", "11,9", "R$ 1.234,56", "1234.56".
 * Valores negativos são rejeitados: o tipo do lançamento é que diz se entra ou sai.
 */
export function parseBRL(input: string): number | null {
  let s = input
    .trim()
    .replace(/^(US\$|R\$|€)\s*/i, '')
    .replace(/\s/g, '')
  if (s === '' || s.startsWith('-')) return null
  if (!/^[\d.,]+$/.test(s)) return null

  if (s.includes(',')) {
    // vírgula é o separador decimal; pontos são milhar
    if (s.indexOf(',') !== s.lastIndexOf(',')) return null
    const [int = '', dec = ''] = s.split(',')
    if (dec.length > 2) return null
    if (int.includes('.') && !/^\d{1,3}(\.\d{3})+$/.test(int)) return null
    s = int.replace(/\./g, '') + '.' + dec
  } else if (s.includes('.')) {
    const parts = s.split('.')
    const last = parts[parts.length - 1] ?? ''
    if (parts.length === 2 && last.length > 0 && last.length <= 2) {
      // "1234.5" ou "11.90": ponto como decimal
    } else if (/^\d{1,3}(\.\d{3})+$/.test(s)) {
      s = s.replace(/\./g, '')
    } else {
      return null
    }
  }

  const value = Number(s === '.' ? 'x' : s)
  if (!Number.isFinite(value)) return null
  const cents = Math.round(value * 100)
  if (cents > 100_000_000_00) return null
  return cents
}
