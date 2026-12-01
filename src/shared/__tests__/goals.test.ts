// Dados FICTÍCIOS.
import { describe, expect, it } from 'vitest'
import type { Db, GoalCheck } from '../schema'
import {
  cleanupArchivedGoals,
  cleanupCompletedGoals,
  deleteGoal,
  removeGoalFromOpenMonths,
  reopenGoal,
  restoreChecks,
  restoreGoal,
  setGoalStatus,
  undoGoalStatus
} from '../goals'
import { createMonth } from '../month'
import { emptyMonth, makeDb } from './fixtures'

function check(goalId: string, partial: Partial<GoalCheck> = {}): GoalCheck {
  return { goalId, status: 'sem_avanco', note: '', ...partial }
}

/** Três metas (a, b, c) em quatro meses: jan aberto, fev fechado, mar e abr abertos. */
function setup(): Db {
  const db = makeDb()
  db.goals.push(
    { id: 'a', title: 'Meta A', order: 1, archived: false, createdAt: '2026-01-01' },
    { id: 'b', title: 'Meta B', order: 2, archived: false, createdAt: '2026-01-01' },
    { id: 'c', title: 'Meta C', order: 3, archived: false, createdAt: '2026-01-01' }
  )
  for (const key of ['2026-01', '2026-02', '2026-03', '2026-04']) {
    const m = emptyMonth()
    m.goalChecks.push(check('a'), check('b'), check('c'))
    m.closed = key === '2026-02'
    db.months[key] = m
  }
  return db
}

const ids = (db: Db, key: string): string[] => db.months[key]!.goalChecks.map((c) => c.goalId)

describe('arquivar meta', () => {
  it('tira dos meses abertos a partir do mês atual', () => {
    const db = setup()
    const res = removeGoalFromOpenMonths(db, 'b', '2026-02')
    expect(ids(db, '2026-03')).toEqual(['a', 'c'])
    expect(ids(db, '2026-04')).toEqual(['a', 'c'])
    expect(res.removed.map((r) => r.key)).toEqual(['2026-03', '2026-04'])
    expect(res.kept).toEqual([])
  })

  it('não mexe em mês fechado nem em mês anterior ao atual', () => {
    const db = setup()
    removeGoalFromOpenMonths(db, 'b', '2026-02')
    expect(ids(db, '2026-01')).toEqual(['a', 'b', 'c'])
    expect(ids(db, '2026-02')).toEqual(['a', 'b', 'c'])
  })

  it('mantém o registro com andamento ou com nota', () => {
    const db = setup()
    db.months['2026-03']!.goalChecks[1]!.status = 'avancou'
    db.months['2026-04']!.goalChecks[1]!.note = 'Comecei'
    const res = removeGoalFromOpenMonths(db, 'b', '2026-03')
    expect(ids(db, '2026-03')).toEqual(['a', 'b', 'c'])
    expect(ids(db, '2026-04')).toEqual(['a', 'b', 'c'])
    expect(res.removed).toEqual([])
    expect(res.kept).toEqual(['2026-03', '2026-04'])
  })

  it('nota só com espaços não conta como andamento', () => {
    const db = setup()
    db.months['2026-03']!.goalChecks[1]!.note = '   '
    removeGoalFromOpenMonths(db, 'b', '2026-03')
    expect(ids(db, '2026-03')).toEqual(['a', 'c'])
  })

  it('desfazer devolve os mesmos registros nas mesmas posições', () => {
    const db = setup()
    db.months['2026-04']!.goalChecks[1] = check('b', { note: '' })
    const before = JSON.parse(JSON.stringify(db)) as Db
    const a = removeGoalFromOpenMonths(db, 'a', '2026-03')
    const b = removeGoalFromOpenMonths(db, 'b', '2026-03')
    // desfaz na ordem inversa, como os avisos
    restoreChecks(db, b.removed)
    restoreChecks(db, a.removed)
    expect(db).toEqual(before)
  })

  it('restaurar não duplica o registro', () => {
    const db = setup()
    const res = removeGoalFromOpenMonths(db, 'b', '2026-03')
    restoreChecks(db, res.removed)
    restoreChecks(db, res.removed)
    expect(ids(db, '2026-03')).toEqual(['a', 'b', 'c'])
  })

  it('ao carregar, aplica a regra às metas já arquivadas (idempotente)', () => {
    const db = setup()
    db.goals[2]!.archived = true
    db.months['2026-04']!.goalChecks[2]!.status = 'pausada'
    expect(cleanupArchivedGoals(db, '2026-03')).toBe(1)
    expect(ids(db, '2026-03')).toEqual(['a', 'b'])
    expect(ids(db, '2026-04')).toEqual(['a', 'b', 'c'])
    expect(ids(db, '2026-01')).toEqual(['a', 'b', 'c'])
    expect(cleanupArchivedGoals(db, '2026-03')).toBe(0)
  })
})

describe('excluir meta', () => {
  it('apaga a meta e os registros em todos os meses, inclusive fechados', () => {
    const db = setup()
    db.months['2026-02']!.goalChecks[1]!.status = 'concluida'
    const snap = deleteGoal(db, 'b')
    expect(snap?.checks).toHaveLength(4)
    expect(db.goals.map((g) => g.id)).toEqual(['a', 'c'])
    const orphans = Object.values(db.months).flatMap((m) =>
      m.goalChecks.filter((c) => !db.goals.some((g) => g.id === c.goalId))
    )
    expect(orphans).toEqual([])
  })

  it('desfazer devolve a meta e os registros nas mesmas posições', () => {
    const db = setup()
    db.months['2026-02']!.goalChecks[1] = check('b', { status: 'avancou', note: 'Nota fictícia' })
    const before = JSON.parse(JSON.stringify(db)) as Db
    const snap = deleteGoal(db, 'b')!
    restoreGoal(db, snap)
    expect(db).toEqual(before)
  })

  it('meta inexistente não faz nada', () => {
    const db = setup()
    expect(deleteGoal(db, 'x')).toBeNull()
  })
})

describe('concluir meta ("Concluí" encerra a meta)', () => {
  it('Concluí num mês tira a meta dos meses abertos seguintes; o próprio mês e os anteriores ficam', () => {
    const db = setup()
    const r = setGoalStatus(db, '2026-01', 'b', 'concluida')
    expect(r).toMatchObject({ completed: true, reopened: false })
    expect(db.goals.find((g) => g.id === 'b')?.completedIn).toBe('2026-01')
    expect(ids(db, '2026-01')).toEqual(['a', 'b', 'c'])
    expect(ids(db, '2026-02')).toEqual(['a', 'b', 'c']) // fechado
    expect(ids(db, '2026-03')).toEqual(['a', 'c'])
    expect(ids(db, '2026-04')).toEqual(['a', 'c'])
    // mês criado depois não recebe a meta concluída
    expect(createMonth(db, '2026-05').goalChecks.map((c) => c.goalId)).toEqual(['a', 'c'])
    // mês anterior à conclusão, criado agora, ainda recebe
    expect(createMonth(db, '2025-12').goalChecks.map((c) => c.goalId)).toEqual(['a', 'b', 'c'])
  })

  it('Avançou e Parou mantêm a meta ativa', () => {
    const db = setup()
    expect(setGoalStatus(db, '2026-03', 'a', 'avancou')).toMatchObject({ completed: false })
    expect(setGoalStatus(db, '2026-03', 'a', 'pausada')).toMatchObject({ completed: false })
    expect(db.goals.find((g) => g.id === 'a')?.completedIn).toBeUndefined()
    expect(ids(db, '2026-04')).toEqual(['a', 'b', 'c'])
  })

  it('mês seguinte com andamento ou nota fica como histórico', () => {
    const db = setup()
    db.months['2026-04']!.goalChecks[1]!.note = 'já comecei'
    const r = setGoalStatus(db, '2026-03', 'b', 'concluida')
    expect(r?.kept).toEqual(['2026-04'])
    expect(ids(db, '2026-04')).toEqual(['a', 'b', 'c'])
  })

  it('trocar Concluí por outro andamento no mesmo mês reabre a meta', () => {
    const db = setup()
    setGoalStatus(db, '2026-01', 'b', 'concluida')
    const r = setGoalStatus(db, '2026-01', 'b', 'avancou')
    expect(r).toMatchObject({ reopened: true })
    expect(db.goals.find((g) => g.id === 'b')?.completedIn).toBeUndefined()
    expect(ids(db, '2026-03')).toContain('b')
    expect(ids(db, '2026-04')).toContain('b')
  })

  it('desfazer volta o andamento, a conclusão e os registros nas mesmas posições', () => {
    const db = setup()
    const r = setGoalStatus(db, '2026-01', 'b', 'concluida')!
    undoGoalStatus(db, '2026-01', 'b', r)
    expect(db.goals.find((g) => g.id === 'b')?.completedIn).toBeUndefined()
    expect(db.months['2026-01']!.goalChecks[1]?.status).toBe('sem_avanco')
    expect(ids(db, '2026-03')).toEqual(['a', 'b', 'c'])
  })

  it('reabrir pela aba Metas devolve a meta aos meses abertos depois da conclusão', () => {
    const db = setup()
    setGoalStatus(db, '2026-01', 'c', 'concluida')
    expect(reopenGoal(db, 'c')).toBe('2026-01')
    expect(db.goals.find((g) => g.id === 'c')?.completedIn).toBeUndefined()
    expect(ids(db, '2026-03')).toContain('c')
    expect(db.months['2026-01']!.goalChecks[2]?.status).toBe('concluida') // histórico fica
    expect(reopenGoal(db, 'c')).toBeNull()
  })

  it('mês fechado não muda', () => {
    const db = setup()
    expect(setGoalStatus(db, '2026-02', 'a', 'concluida')).toBeNull()
    expect(db.goals.find((g) => g.id === 'a')?.completedIn).toBeUndefined()
  })

  it('ao carregar, tira a meta concluída dos meses abertos seguintes (idempotente)', () => {
    const db = setup()
    db.goals.find((g) => g.id === 'a')!.completedIn = '2026-01'
    expect(cleanupCompletedGoals(db)).toBe(2)
    expect(ids(db, '2026-03')).toEqual(['b', 'c'])
    expect(cleanupCompletedGoals(db)).toBe(0)
  })
})
