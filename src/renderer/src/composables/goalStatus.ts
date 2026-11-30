import type { GoalStatus } from '@shared/schema'

/** Andamento da meta, sempre escrito (sem cor nem ícone). "sem_avanco" é o estado vazio. */
export const GOAL_STATUS: Array<{ value: GoalStatus; label: string; short: string }> = [
  { value: 'avancou', label: 'Avançou', short: 'avançou' },
  { value: 'pausada', label: 'Parou', short: 'parou' },
  { value: 'concluida', label: 'Concluí', short: 'concluí' }
]

export function goalStatusText(s: GoalStatus | undefined): string {
  if (!s || s === 'sem_avanco') return '—'
  return GOAL_STATUS.find((x) => x.value === s)?.short ?? '—'
}
