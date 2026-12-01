// Estado dos dados + gravação automática.
// Qualquer mudança em `db` (inclusive edição inline via v-model) agenda uma gravação em 400 ms.
import { defineStore } from 'pinia'
import { computed, nextTick, ref, watch } from 'vue'
import type { LoadResult, QuickEntry, QuickResult } from '@shared/api'
import type { Category, Db, Expense, GoalStatus, Income, Month, Recurring } from '@shared/schema'
import { IsoDate } from '@shared/schema'
import {
  applyEntry,
  knownDescriptions,
  knownPayers,
  suggestCategory,
  updateEntry as updateEntryShared,
  type EntryRef
} from '@shared/entries'
import {
  addGoalToOpenMonths,
  createMonth,
  recurringFromEntry,
  syncRecurringToOpenMonths,
  type SyncResult
} from '@shared/month'
import {
  currentMonthKey,
  MONTH_NAMES,
  monthLabel,
  nowStamp,
  splitKey,
  todayIso
} from '@shared/dates'
import { newId } from '@shared/ids'
import {
  cleanupArchivedGoals,
  cleanupCompletedGoals,
  deleteGoal,
  removeGoalFromOpenMonths,
  reopenGoal as reopenGoalShared,
  restoreChecks,
  restoreGoal,
  setGoalStatus as setGoalStatusShared,
  undoGoalStatus
} from '@shared/goals'
import { CURRENCIES, type Currency } from '@shared/money'
import { currencyFor, removeCurrencyChange, setCurrencyFrom } from '@shared/currency'
import { api } from '@/api'
import { useUi } from './ui'

type LoadFailure = Extract<LoadResult, { ok: false }>

function monthWord(key: string): string {
  const { year, month } = splitKey(key)
  const name = MONTH_NAMES[month - 1]!.toLowerCase()
  return year === splitKey(currentMonthKey()).year ? name : `${name} de ${year}`
}

function joinMonths(keys: string[]): string {
  const w = keys.map(monthWord)
  return w.length > 1 ? `${w.slice(0, -1).join(', ')} e ${w[w.length - 1]}` : (w[0] ?? '')
}

/** Aviso de "Meta arquivada" dizendo de onde a meta saiu e onde ficou. */
function archivedMessage(removed: string[], kept: string[]): string {
  const parts: string[] = []
  if (removed.length) {
    // "em diante" só se nenhum mês com andamento vier depois do primeiro que saiu
    const first = removed[0]!
    const fromOn = !kept.some((k) => k > first)
    parts.push(fromOn ? `saiu de ${monthWord(first)} em diante` : `saiu de ${joinMonths(removed)}`)
  }
  if (kept.length) {
    parts.push(`continua em ${joinMonths(kept)} porque já tem andamento marcado`)
  }
  if (!parts.length) return 'Meta arquivada. O histórico continua salvo.'
  const text = parts.join(' e ')
  return `Meta arquivada. ${text[0]!.toUpperCase()}${text.slice(1)}.`
}

export const useDb = defineStore('db', () => {
  const ui = useUi()
  const status = ref<'loading' | 'ready' | 'error'>('loading')
  const db = ref<Db | null>(null)
  const loadError = ref<LoadFailure | null>(null)
  const saveState = ref<'idle' | 'pending' | 'saving' | 'saved' | 'error'>('idle')
  const saveMessage = ref('')
  const lastSavedAt = ref<Date | null>(null)

  let timer: ReturnType<typeof setTimeout> | undefined
  let dirty = false
  let suppress = false
  let chain: Promise<void> = Promise.resolve()

  function apply(r: LoadResult): void {
    if (r.ok) {
      suppress = true
      db.value = r.db
      loadError.value = null
      status.value = 'ready'
      // metas arquivadas ou concluídas: tira dos meses abertos que não devem ter (idempotente)
      const cleaned =
        cleanupArchivedGoals(db.value, currentMonthKey()) + cleanupCompletedGoals(db.value) > 0
      void nextTick(() => {
        suppress = false
        if (cleaned) {
          dirty = true
          saveState.value = 'pending'
          timer = setTimeout(() => void flush(), 400)
        }
      })
    } else {
      db.value = null
      loadError.value = r
      status.value = 'error'
    }
  }

  async function init(): Promise<void> {
    status.value = 'loading'
    apply(await api.db.load())
  }

  watch(
    db,
    () => {
      if (suppress || !db.value) return
      dirty = true
      saveState.value = 'pending'
      clearTimeout(timer)
      timer = setTimeout(() => void flush(), 400)
    },
    { deep: true }
  )

  /** Grava agora o que estiver pendente. Seguro para chamar várias vezes. */
  function flush(): Promise<void> {
    clearTimeout(timer)
    if (!dirty || !db.value) return chain
    dirty = false
    // cópia simples: objetos reativos (Proxy) não atravessam o IPC
    const snapshot = JSON.parse(JSON.stringify(db.value)) as Db
    chain = chain.then(async () => {
      saveState.value = 'saving'
      const r = await api.db.save(snapshot)
      if (r.ok) {
        if (!dirty) saveState.value = 'saved'
        lastSavedAt.value = new Date()
        saveMessage.value = ''
      } else {
        dirty = true
        saveState.value = 'error'
        saveMessage.value = r.message
        ui.toast({ message: r.message, tone: 'error', timeout: 0 })
      }
    })
    return chain
  }

  /**
   * Rede de segurança: se a janela for descarregada com alteração pendente (debounce),
   * grava de forma síncrona. O caminho normal ao fechar é o flush pedido pelo main.
   */
  function flushSync(): void {
    clearTimeout(timer)
    if (!dirty || !db.value) return
    dirty = false
    api.db.saveSync(JSON.parse(JSON.stringify(db.value)) as Db)
  }

  function retrySave(): void {
    dirty = true
    void flush()
  }

  // ---------- leitura ----------
  const categories = computed<Category[]>(() => db.value?.categories ?? [])
  const activeCategories = computed(() => categories.value.filter((c) => !c.archived))
  const categoryById = computed(() => new Map(categories.value.map((c) => [c.id, c])))
  const settings = computed(() => db.value?.settings)

  /** Moeda em que os valores do mês são lidos. */
  function currencyOf(key: string): Currency {
    return db.value ? currencyFor(db.value, key) : 'BRL'
  }

  function changeCurrency(
    fromMonth: string,
    currency: Currency
  ): { ok: boolean; message?: string } {
    const d = db.value
    if (!d) return { ok: false, message: 'Dados não carregados.' }
    const before = JSON.parse(
      JSON.stringify(d.settings.currencyChanges)
    ) as typeof d.settings.currencyChanges
    const r = setCurrencyFrom(d, fromMonth, currency)
    if (!r.ok) return r
    ui.toast({
      message: `A partir de ${monthLabel(fromMonth)}, os valores estão em ${CURRENCIES[currency].name.toLowerCase()} (${CURRENCIES[currency].symbol}).`,
      tone: 'success',
      action: {
        label: 'Desfazer',
        run: () => db.value === d && (d.settings.currencyChanges = before)
      }
    })
    return { ok: true }
  }

  function removeCurrency(fromMonth: string): void {
    const d = db.value
    if (!d) return
    const before = JSON.parse(
      JSON.stringify(d.settings.currencyChanges)
    ) as typeof d.settings.currencyChanges
    removeCurrencyChange(d, fromMonth)
    ui.toast({
      message: `Troca de moeda de ${monthLabel(fromMonth)} removida.`,
      action: {
        label: 'Desfazer',
        run: () => db.value === d && (d.settings.currencyChanges = before)
      }
    })
  }

  function month(key: string): Month | undefined {
    return db.value?.months[key]
  }

  // ---------- meses ----------
  function openMonth(key: string, fromRecurring = true): Month | undefined {
    if (!db.value) return
    if (!db.value.months[key]) db.value.months[key] = createMonth(db.value, key, { fromRecurring })
    return db.value.months[key]
  }

  function setClosed(key: string, closed: boolean): void {
    const m = month(key)
    if (!m) return
    m.closed = closed
    if (closed) {
      ui.toast({
        message: `${monthLabel(key)} fechado. Fica só leitura.`,
        tone: 'success',
        action: { label: 'Desfazer', run: () => setClosed(key, false) }
      })
    }
  }

  function touchJournal(key: string): void {
    const m = month(key)
    if (m) m.journal.updatedAt = nowStamp()
  }

  // ---------- lançamentos ----------
  function addEntry(entry: QuickEntry): QuickResult {
    if (!db.value) return { ok: false, message: 'Dados não carregados.' }
    return applyEntry(db.value, entry)
  }

  function updateEntry(ref: EntryRef, entry: QuickEntry): QuickResult {
    if (!db.value) return { ok: false, message: 'Dados não carregados.' }
    return updateEntryShared(db.value, ref, entry)
  }

  function markPaid(key: string, id: string, paid = true): void {
    const e = month(key)?.expenses.find((x) => x.id === id)
    if (!e) return
    if (paid) {
      e.status = 'pago'
      e.paidAt = todayIso()
    } else {
      e.status = 'pendente'
      delete e.paidAt
    }
  }

  function markReceived(key: string, id: string, received = true): void {
    const i = month(key)?.incomes.find((x) => x.id === id)
    if (!i) return
    i.received = received
    if (received) i.receivedAt = todayIso()
    else delete i.receivedAt
  }

  /** Corrige o dia do pagamento de um gasto já pago (selo "pago em"). */
  function setPaidAt(key: string, id: string, date: string): void {
    const e = month(key)?.expenses.find((x) => x.id === id)
    if (e && e.status === 'pago' && IsoDate.safeParse(date).success) e.paidAt = date
  }

  /** Corrige o dia do recebimento de uma entrada já recebida (selo "recebido em"). */
  function setReceivedAt(key: string, id: string, date: string): void {
    const i = month(key)?.incomes.find((x) => x.id === id)
    if (i && i.received && IsoDate.safeParse(date).success) i.receivedAt = date
  }

  const descriptions = computed(() => (db.value ? knownDescriptions(db.value) : []))
  const payers = computed(() => (db.value ? knownPayers(db.value) : []))
  function suggest(description: string) {
    return db.value ? suggestCategory(db.value, description) : null
  }

  /** Remove um item de uma lista e oferece "Desfazer" no toast. */
  function removeWithUndo<T extends { id: string }>(list: T[], id: string, label: string): void {
    const idx = list.findIndex((x) => x.id === id)
    if (idx < 0) return
    const [item] = list.splice(idx, 1)
    const owner = db.value
    ui.toast({
      message: `${label} excluído.`,
      action: {
        label: 'Desfazer',
        run: () => {
          if (item && db.value === owner) list.splice(Math.min(idx, list.length), 0, item)
        }
      }
    })
  }

  function removeExpense(key: string, id: string): void {
    const m = month(key)
    if (m) removeWithUndo(m.expenses, id, 'Gasto')
  }
  function removeIncome(key: string, id: string): void {
    const m = month(key)
    if (m) removeWithUndo(m.incomes, id, 'Entrada')
  }
  function removeSaving(key: string, id: string): void {
    const m = month(key)
    if (m) removeWithUndo(m.savings, id, 'Lançamento da reserva')
  }

  function makeRecurring(key: string, entry: Income | Expense, kind: 'entrada' | 'saida'): void {
    if (!db.value) return
    const r = recurringFromEntry(entry, kind, key)
    db.value.recurring.push(r)
    entry.recurringId = r.id
    ui.toast({
      message: `"${r.description}" virou conta fixa a partir de ${monthLabel(r.startMonth)}.`,
      tone: 'success',
      action: {
        label: 'Desfazer',
        run: () => {
          if (!db.value) return
          db.value.recurring = db.value.recurring.filter((x) => x.id !== r.id)
          if (entry.recurringId === r.id) delete entry.recurringId
        }
      }
    })
  }

  // ---------- categorias ----------
  function addCategory(name: string, kind: Category['kind'] = 'variavel'): string | null {
    if (!db.value) return null
    const clean = name.trim()
    if (!clean) return null
    const existing = db.value.categories.find((c) => c.name.toLowerCase() === clean.toLowerCase())
    if (existing) {
      existing.archived = false
      return existing.id
    }
    const id = newId()
    // o campo icon continua no JSON, mas a interface não usa emoji
    db.value.categories.push({ id, name: clean, icon: '', kind, archived: false })
    return id
  }

  // ---------- contas fixas ----------
  /** "Novembro e Dezembro 2026", "Dezembro 2026 e Janeiro 2027" */
  function monthsText(keys: string[]): string {
    const labels = keys.map((k, i) => {
      const { year, month } = splitKey(k)
      const next = keys[i + 1]
      const sameYearAsNext = next && splitKey(next).year === year
      return sameYearAsNext ? MONTH_NAMES[month - 1]! : monthLabel(k)
    })
    return labels.length <= 1
      ? (labels[0] ?? '')
      : `${labels.slice(0, -1).join(', ')} e ${labels.at(-1)}`
  }

  /**
   * Aplica uma mudança de conta fixa e leva o efeito aos meses já abertos
   * (só o que ainda está a pagar / a receber; meses fechados não mudam). Mostra o que mudou,
   * com "Desfazer".
   */
  function changeRecurring(
    description: string,
    change: (d: Db) => Recurring | SyncResult | null
  ): void {
    const d = db.value
    if (!d) return
    const beforeRecurring = JSON.parse(JSON.stringify(d.recurring)) as Recurring[]
    const beforeMonths = JSON.parse(JSON.stringify(d.months)) as Db['months']
    const out = change(d)
    const res: SyncResult = !out
      ? { added: [], updated: [], removed: [] }
      : 'added' in out
        ? out
        : syncRecurringToOpenMonths(d, out, '0000-01')
    const parts: string[] = []
    if (res.added.length) parts.push(`entrou em ${monthsText(res.added)}`)
    if (res.updated.length) parts.push(`atualizada em ${monthsText(res.updated)}`)
    if (res.removed.length) parts.push(`saiu de ${monthsText(res.removed)}`)
    const touched = [...res.added, ...res.updated, ...res.removed]
    ui.toast({
      message: parts.length ? `${description}: ${parts.join('; ')}.` : `${description}.`,
      tone: 'success',
      action: {
        label: 'Desfazer',
        run: () => {
          if (db.value !== d) return
          d.recurring = beforeRecurring
          for (const k of touched) if (beforeMonths[k]) d.months[k] = beforeMonths[k]
        }
      }
    })
  }

  function saveRecurring(r: Recurring): void {
    const isNew = !db.value?.recurring.some((x) => x.id === r.id)
    changeRecurring(`"${r.description}" ${isNew ? 'cadastrada' : 'salva'}`, (d) => {
      const i = d.recurring.findIndex((x) => x.id === r.id)
      if (i >= 0) d.recurring[i] = r
      else d.recurring.push(r)
      return d.recurring.find((x) => x.id === r.id) ?? null
    })
  }

  function toggleRecurring(id: string): void {
    const cur = db.value?.recurring.find((x) => x.id === id)
    if (!cur) return
    changeRecurring(`"${cur.description}" ${cur.active ? 'pausada' : 'reativada'}`, (d) => {
      const r = d.recurring.find((x) => x.id === id)
      if (r) r.active = !r.active
      return r ?? null
    })
  }

  function removeRecurring(id: string): void {
    const cur = db.value?.recurring.find((x) => x.id === id)
    if (!cur) return
    changeRecurring(`"${cur.description}" excluída`, (d) => {
      const r = d.recurring.find((x) => x.id === id)
      if (!r) return null
      // tira dos meses abertos o que ainda estava a pagar, depois apaga a conta
      const res = syncRecurringToOpenMonths(d, { ...r, active: false }, '0000-01')
      d.recurring = d.recurring.filter((x) => x.id !== id)
      return res
    })
  }

  // ---------- metas ----------
  function addGoal(title: string, deadline?: string): void {
    if (!db.value || !title.trim()) return
    const order = Math.max(0, ...db.value.goals.map((g) => g.order)) + 1
    const id = newId()
    db.value.goals.push({
      id,
      title: title.trim(),
      order,
      archived: false,
      createdAt: todayIso(),
      ...(deadline ? { deadline } : {})
    })
    addGoalToOpenMonths(db.value, id, currentMonthKey())
  }

  function moveGoal(id: string, dir: -1 | 1): void {
    if (!db.value) return
    const active = db.value.goals
      .filter((g) => !g.archived && !g.completedIn)
      .sort((a, b) => a.order - b.order)
    const i = active.findIndex((g) => g.id === id)
    const j = i + dir
    const a = active[i]
    const b = active[j]
    if (!a || !b) return
    ;[a.order, b.order] = [b.order, a.order]
  }

  function setGoalArchived(id: string, archived: boolean): void {
    const g = db.value?.goals.find((x) => x.id === id)
    if (!g || !db.value) return
    if (!archived) {
      g.archived = false
      delete g.completedIn // reativar volta a meta para as ativas
      g.order =
        Math.max(
          0,
          ...db.value.goals.filter((x) => !x.archived && x.id !== id).map((x) => x.order)
        ) + 1
      addGoalToOpenMonths(db.value, id, currentMonthKey())
      return
    }
    g.archived = true
    const res = removeGoalFromOpenMonths(db.value, id, currentMonthKey())
    ui.toast({
      message: archivedMessage(
        res.removed.map((r) => r.key),
        res.kept
      ),
      action: {
        label: 'Desfazer',
        run: () => {
          const d = db.value
          const goal = d?.goals.find((x) => x.id === id)
          if (!d || !goal) return
          goal.archived = false // a ordem não muda ao arquivar
          restoreChecks(d, res.removed)
          addGoalToOpenMonths(d, id, currentMonthKey()) // meses abertos depois de arquivar
        }
      }
    })
  }

  /** Andamento da meta no mês. "Concluí" encerra a meta (aviso com Desfazer). */
  function setGoalStatus(key: string, goalId: string, status: GoalStatus): void {
    const d = db.value
    if (!d) return
    const r = setGoalStatusShared(d, key, goalId, status)
    if (!r) return
    if (r.completed) {
      const removed = r.removed.map((x) => x.key)
      ui.toast({
        message: `Meta concluída: foi para Concluídas, na aba Metas, e não aparece nos próximos meses${
          removed.length ? ` (saiu de ${joinMonths(removed)})` : ''
        }.`,
        tone: 'success',
        action: {
          label: 'Desfazer',
          run: () => {
            if (db.value === d) undoGoalStatus(d, key, goalId, r)
          }
        }
      })
    } else if (r.reopened) {
      ui.toast({ message: 'Meta reaberta: volta a aparecer nos próximos meses.' })
    }
  }

  /** Reabre uma meta concluída (aba Metas). */
  function reopenGoal(id: string): void {
    const d = db.value
    if (!d) return
    const from = reopenGoalShared(d, id)
    if (from) {
      ui.toast({
        message: `Meta reaberta: volta a aparecer nos meses abertos depois de ${monthWord(from)}.`
      })
    }
  }

  function removeGoal(id: string): void {
    if (!db.value) return
    const snap = deleteGoal(db.value, id)
    if (!snap) return
    ui.toast({
      message: 'Meta excluída de todos os meses.',
      action: {
        label: 'Desfazer',
        run: () => {
          if (db.value) restoreGoal(db.value, snap)
        }
      }
    })
  }

  // ---------- restauração ----------
  function replaceWith(r: LoadResult): void {
    clearTimeout(timer)
    dirty = false
    apply(r)
  }

  const monthKeysSorted = computed(() => Object.keys(db.value?.months ?? {}).sort())

  return {
    status,
    db,
    loadError,
    saveState,
    saveMessage,
    lastSavedAt,
    init,
    flush,
    flushSync,
    retrySave,
    categories,
    activeCategories,
    categoryById,
    settings,
    currencyOf,
    changeCurrency,
    removeCurrency,
    month,
    openMonth,
    setClosed,
    touchJournal,
    addEntry,
    updateEntry,
    markPaid,
    markReceived,
    setPaidAt,
    setReceivedAt,
    descriptions,
    payers,
    suggest,
    removeExpense,
    removeIncome,
    removeSaving,
    makeRecurring,
    addCategory,
    saveRecurring,
    toggleRecurring,
    removeRecurring,
    addGoal,
    moveGoal,
    setGoalArchived,
    setGoalStatus,
    reopenGoal,
    removeGoal,
    replaceWith,
    monthKeysSorted
  }
})
