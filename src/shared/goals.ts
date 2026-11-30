// Metas: arquivar (sai dos meses abertos a partir do atual), excluir (sai de todos os meses)
// e desfazer as duas coisas devolvendo os registros nas mesmas posições.
import type { Db, Goal, GoalCheck } from './schema'

/** Um registro de meta tirado de um mês, com a posição que ocupava. */
export interface RemovedCheck {
  key: string
  index: number
  check: GoalCheck
}

/** O registro já tem andamento marcado ou nota? Então é histórico e não sai ao arquivar. */
export function hasProgress(c: GoalCheck): boolean {
  return c.status !== 'sem_avanco' || c.note.trim() !== ''
}

export interface ArchiveCleanup {
  /** O que saiu, para o "Desfazer". */
  removed: RemovedCheck[]
  /** Meses abertos (a partir de `fromKey`) em que o registro ficou por ter andamento. */
  kept: string[]
}

/**
 * Tira a meta dos meses abertos (não fechados) a partir de `fromKey`, exceto onde o registro
 * tem andamento ou nota. Meses anteriores a `fromKey` e meses fechados não mudam.
 * Idempotente: rodar de novo não tira mais nada.
 */
export function removeGoalFromOpenMonths(db: Db, goalId: string, fromKey: string): ArchiveCleanup {
  const out: ArchiveCleanup = { removed: [], kept: [] }
  for (const key of Object.keys(db.months).sort()) {
    const m = db.months[key]!
    if (key < fromKey || m.closed) continue
    const index = m.goalChecks.findIndex((c) => c.goalId === goalId)
    const check = m.goalChecks[index]
    if (!check) continue
    if (hasProgress(check)) {
      out.kept.push(key)
    } else {
      m.goalChecks.splice(index, 1)
      out.removed.push({ key, index, check })
    }
  }
  return out
}

/** Devolve registros tirados, nas mesmas posições. Mês que já tem o registro não muda. */
export function restoreChecks(db: Db, removed: RemovedCheck[]): void {
  // por posição crescente, para cada inserção encontrar o mês como estava
  const sorted = [...removed].sort((a, b) => a.index - b.index)
  for (const { key, index, check } of sorted) {
    const m = db.months[key]
    if (!m || m.goalChecks.some((c) => c.goalId === check.goalId)) continue
    m.goalChecks.splice(Math.min(index, m.goalChecks.length), 0, { ...check })
  }
}

/** Aplica a regra de arquivar às metas que já estão arquivadas (ao carregar os dados). */
export function cleanupArchivedGoals(db: Db, fromKey: string): number {
  let n = 0
  for (const g of db.goals) {
    if (g.archived) n += removeGoalFromOpenMonths(db, g.id, fromKey).removed.length
  }
  return n
}

/** Tudo o que uma meta excluída ocupava, para o "Desfazer". */
export interface GoalSnapshot {
  goal: Goal
  index: number
  checks: RemovedCheck[]
}

/** Apaga a meta e os registros dela em todos os meses, inclusive os fechados. */
export function deleteGoal(db: Db, goalId: string): GoalSnapshot | null {
  const index = db.goals.findIndex((g) => g.id === goalId)
  const goal = db.goals[index]
  if (!goal) return null
  const checks: RemovedCheck[] = []
  for (const key of Object.keys(db.months).sort()) {
    const m = db.months[key]!
    for (let i = m.goalChecks.length - 1; i >= 0; i--) {
      if (m.goalChecks[i]!.goalId === goalId) {
        checks.push({ key, index: i, check: m.goalChecks[i]! })
        m.goalChecks.splice(i, 1)
      }
    }
  }
  db.goals.splice(index, 1)
  return { goal, index, checks }
}

/** Devolve a meta excluída e todos os registros dela, nas mesmas posições. */
export function restoreGoal(db: Db, snap: GoalSnapshot): void {
  if (db.goals.some((g) => g.id === snap.goal.id)) return
  db.goals.splice(Math.min(snap.index, db.goals.length), 0, { ...snap.goal })
  restoreChecks(db, snap.checks)
}
