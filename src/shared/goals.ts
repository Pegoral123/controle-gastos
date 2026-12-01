// Metas: concluir (sai dos meses abertos seguintes), arquivar (sai dos meses abertos a partir do
// atual), excluir (sai de todos os meses) e desfazer, devolvendo os registros nas mesmas posições.
import type { Db, Goal, GoalCheck, GoalStatus } from './schema'
import { addMonths } from './dates'
import { addGoalToOpenMonths } from './month'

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

/** O que mudou ao marcar o andamento de uma meta num mês (para o aviso e o "Desfazer"). */
export interface GoalStatusChange {
  /** "Concluí": a meta foi encerrada neste mês */
  completed: boolean
  /** deixou de estar concluída: volta para os meses abertos seguintes */
  reopened: boolean
  /** registros tirados dos meses abertos seguintes (sem andamento nem nota) */
  removed: RemovedCheck[]
  /** meses abertos seguintes em que o registro ficou por ter andamento */
  kept: string[]
  previous: { status: GoalStatus; completedIn?: string }
}

/**
 * Marca o andamento da meta no mês `key`. "Concluí" encerra a meta: ela fica com
 * `completedIn = key`, sai dos meses abertos seguintes (onde não tem andamento nem nota) e não
 * entra nos meses criados depois. Trocar "Concluí" por outro andamento no mesmo mês reabre a meta.
 * Avançou e Parou mantêm a meta ativa. Mês fechado não muda.
 */
export function setGoalStatus(
  db: Db,
  key: string,
  goalId: string,
  status: GoalStatus
): GoalStatusChange | null {
  const m = db.months[key]
  const check = m?.goalChecks.find((c) => c.goalId === goalId)
  const goal = db.goals.find((g) => g.id === goalId)
  if (!m || m.closed || !check || !goal) return null
  const previous = {
    status: check.status,
    ...(goal.completedIn ? { completedIn: goal.completedIn } : {})
  }
  const out: GoalStatusChange = {
    completed: false,
    reopened: false,
    removed: [],
    kept: [],
    previous
  }
  check.status = status
  if (status === 'concluida' && goal.completedIn !== key) {
    goal.completedIn = key
    const res = removeGoalFromOpenMonths(db, goalId, addMonths(key, 1))
    out.removed = res.removed
    out.kept = res.kept
    out.completed = true
  } else if (status !== 'concluida' && goal.completedIn === key) {
    delete goal.completedIn
    if (!goal.archived) addGoalToOpenMonths(db, goalId, addMonths(key, 1))
    out.reopened = true
  }
  return out
}

/** Desfaz `setGoalStatus` (andamento, conclusão e registros tirados). */
export function undoGoalStatus(
  db: Db,
  key: string,
  goalId: string,
  change: GoalStatusChange
): void {
  const check = db.months[key]?.goalChecks.find((c) => c.goalId === goalId)
  const goal = db.goals.find((g) => g.id === goalId)
  if (check) check.status = change.previous.status
  if (goal) {
    if (change.previous.completedIn) goal.completedIn = change.previous.completedIn
    else delete goal.completedIn
  }
  restoreChecks(db, change.removed)
  if (change.reopened && goal?.completedIn) {
    removeGoalFromOpenMonths(db, goalId, addMonths(goal.completedIn, 1))
  }
}

/** Reabre uma meta concluída (aba Metas): volta para os meses abertos depois da conclusão. */
export function reopenGoal(db: Db, goalId: string): string | null {
  const goal = db.goals.find((g) => g.id === goalId)
  if (!goal?.completedIn) return null
  const from = goal.completedIn
  delete goal.completedIn
  if (!goal.archived) addGoalToOpenMonths(db, goalId, addMonths(from, 1))
  return from
}

/** Aplica a regra de conclusão às metas já concluídas (ao carregar os dados). Idempotente. */
export function cleanupCompletedGoals(db: Db): number {
  let n = 0
  for (const g of db.goals) {
    if (g.completedIn)
      n += removeGoalFromOpenMonths(db, g.id, addMonths(g.completedIn, 1)).removed.length
  }
  return n
}
