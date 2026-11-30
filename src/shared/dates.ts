// Datas como texto (YYYY-MM-DD e YYYY-MM). Nada de `new Date('YYYY-MM-DD')`, que é lido
// como UTC e no Brasil cai no dia anterior. Toda conta de data passa por aqui.

export const MONTH_NAMES = [
  'Janeiro',
  'Fevereiro',
  'Março',
  'Abril',
  'Maio',
  'Junho',
  'Julho',
  'Agosto',
  'Setembro',
  'Outubro',
  'Novembro',
  'Dezembro'
] as const

export const MONTH_SHORT = MONTH_NAMES.map((m) => m.slice(0, 3))

const pad = (n: number): string => String(n).padStart(2, '0')

/** "Hoje" no fuso local da máquina. */
export function todayIso(now: Date = new Date()): string {
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`
}

/** Data e hora local legível, para registrar quando algo foi editado. */
export function nowStamp(now: Date = new Date()): string {
  return `${todayIso(now)}T${pad(now.getHours())}:${pad(now.getMinutes())}`
}

export function monthKeyOf(iso: string): string {
  return iso.slice(0, 7)
}

export function currentMonthKey(now: Date = new Date()): string {
  return monthKeyOf(todayIso(now))
}

export function splitKey(key: string): { year: number; month: number } {
  const [y, m] = key.split('-')
  return { year: Number(y), month: Number(m) }
}

export function makeKey(year: number, month: number): string {
  return `${year}-${pad(month)}`
}

export function addMonths(key: string, n: number): string {
  const { year, month } = splitKey(key)
  const idx = year * 12 + (month - 1) + n
  return makeKey(Math.floor(idx / 12), (idx % 12) + 1)
}

/** Lista de meses de `from` até `to`, inclusive, em ordem. */
export function monthRange(from: string, to: string): string[] {
  const out: string[] = []
  for (let k = from; k <= to; k = addMonths(k, 1)) out.push(k)
  return out
}

export function lastDayOfMonth(key: string): number {
  const { year, month } = splitKey(key)
  const leap = (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0
  return [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][month - 1] ?? 31
}

/** Dia 31 em fevereiro vira o último dia do mês. */
export function dateInMonth(key: string, day: number): string {
  const d = Math.min(Math.max(1, Math.trunc(day)), lastDayOfMonth(key))
  return `${key}-${pad(d)}`
}

function toDayNumber(iso: string): number {
  const [y, m, d] = iso.split('-').map(Number)
  return Date.UTC(y ?? 1970, (m ?? 1) - 1, d ?? 1) / 86_400_000
}

export function addDays(iso: string, n: number): string {
  const dt = new Date((toDayNumber(iso) + n) * 86_400_000)
  return `${dt.getUTCFullYear()}-${pad(dt.getUTCMonth() + 1)}-${pad(dt.getUTCDate())}`
}

export function daysBetween(fromIso: string, toIso: string): number {
  return Math.round(toDayNumber(toIso) - toDayNumber(fromIso))
}

/** "2026-03" → "Março 2026" */
export function monthLabel(key: string): string {
  const { year, month } = splitKey(key)
  return `${MONTH_NAMES[month - 1]} ${year}`
}

/** "2026-03" → "Mar/26" */
export function monthShortLabel(key: string): string {
  const { year, month } = splitKey(key)
  return `${MONTH_SHORT[month - 1]}/${String(year).slice(2)}`
}

/** "2026-03-05" → "05/03" */
export function dayMonthLabel(iso: string): string {
  return `${iso.slice(8, 10)}/${iso.slice(5, 7)}`
}

/** "2026-03-05" → "05/03/2026" */
export function fullDateLabel(iso: string): string {
  return `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`
}

/** Data padrão para um lançamento novo no mês exibido: hoje, se for o mês atual; senão o dia 1. */
export function defaultDateFor(key: string, today: string = todayIso()): string {
  return monthKeyOf(today) === key ? today : `${key}-01`
}
