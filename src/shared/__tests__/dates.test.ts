import { describe, expect, it } from 'vitest'
import {
  addDays,
  addMonths,
  dateInMonth,
  daysBetween,
  defaultDateFor,
  lastDayOfMonth,
  monthLabel,
  monthRange,
  todayIso
} from '../dates'

describe('datas', () => {
  it('avança e volta meses atravessando o ano', () => {
    expect(addMonths('2026-12', 1)).toBe('2027-01')
    expect(addMonths('2026-01', -1)).toBe('2025-12')
    expect(addMonths('2026-03', -14)).toBe('2025-01')
  })

  it('ajusta o dia 31 ao fim do mês', () => {
    expect(dateInMonth('2026-02', 31)).toBe('2026-02-28')
    expect(dateInMonth('2028-02', 31)).toBe('2028-02-29')
    expect(dateInMonth('2026-04', 31)).toBe('2026-04-30')
    expect(lastDayOfMonth('2100-02')).toBe(28)
    expect(lastDayOfMonth('2000-02')).toBe(29)
  })

  it('usa o dia local, não UTC', () => {
    // 23h do dia 31/03 no horário local continua sendo 31/03
    expect(todayIso(new Date(2026, 2, 31, 23, 30))).toBe('2026-03-31')
  })

  it('soma dias atravessando meses', () => {
    expect(addDays('2026-02-27', 3)).toBe('2026-03-02')
    expect(daysBetween('2026-03-01', '2026-03-04')).toBe(3)
  })

  it('gera intervalos e rótulos', () => {
    expect(monthRange('2026-11', '2027-02')).toEqual(['2026-11', '2026-12', '2027-01', '2027-02'])
    expect(monthLabel('2026-03')).toBe('Março 2026')
  })

  it('data padrão: hoje no mês atual, dia 1 nos outros', () => {
    expect(defaultDateFor('2026-11', '2026-11-30')).toBe('2026-11-30')
    expect(defaultDateFor('2026-10', '2026-11-30')).toBe('2026-10-01')
  })
})
