// Dados FICTÍCIOS.
import { describe, expect, it } from 'vitest'
import type { Db, GoalCheck } from '../schema'
import {
  cleanupArchivedGoals,
  deleteGoal,
  removeGoalFromOpenMonths,
  restoreChecks,
  restoreGoal
} from '../goals'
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
