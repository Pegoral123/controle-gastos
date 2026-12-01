<script setup lang="ts">
// Diálogo único de lançar e editar (gasto, entrada ou reserva).
import { computed, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import type { QuickEntry } from '@shared/api'
import { currentMonthKey, monthLabel } from '@shared/dates'
import { savingDescription } from '@shared/labels'
import { useDb } from '@/stores/db'
import { useUi } from '@/stores/ui'
import Modal from './Modal.vue'
import EntryForm, { type EntryInitial } from './EntryForm.vue'

const store = useDb()
const ui = useUi()
const route = useRoute()
const router = useRouter()
const form = ref<InstanceType<typeof EntryForm> | null>(null)
const error = ref('')

const viewKey = computed(() =>
  typeof route.params.key === 'string' ? route.params.key : currentMonthKey()
)
const defaultMonth = computed(() => ui.entryModal.month ?? viewKey.value)
const edit = computed(() => ui.entryModal.edit)

const title = computed(() => {
  const k = ui.entryModal.kind
  if (edit.value)
    return k === 'gasto' ? 'Editar gasto' : k === 'entrada' ? 'Editar entrada' : 'Editar reserva'
  return k === 'gasto' ? 'Novo gasto' : k === 'entrada' ? 'Nova entrada' : 'Movimento da reserva'
})

/** Valores atuais do lançamento sendo editado. */
const initial = computed<EntryInitial | undefined>(() => {
  const r = edit.value
  if (!r) return undefined
  const m = store.month(r.monthKey)
  if (r.kind === 'gasto') {
    const e = m?.expenses.find((x) => x.id === r.id)
    if (!e) return undefined
    return {
      amountCents: e.amountCents,
      description: e.description,
      monthKey: r.monthKey,
      note: e.note,
      categoryId: e.categoryId,
      situation: e.paidBy === 'outro' ? 'outro' : e.status === 'pago' ? 'pago' : 'apagar',
      dueDate: e.dueDate,
      paidAt: e.paidAt,
      paidByName: e.paidByName
    }
  }
  if (r.kind === 'entrada') {
    const i = m?.incomes.find((x) => x.id === r.id)
    if (!i) return undefined
    return {
      amountCents: i.amountCents,
      description: i.description,
      monthKey: r.monthKey,
      note: i.note,
      date: i.date,
      received: i.received
    }
  }
  const s = m?.savings.find((x) => x.id === r.id)
  if (!s) return undefined
  return {
    amountCents: s.amountCents,
    // descrição automática antiga ("Guardei") não volta para o campo
    description: savingDescription(s.description),
    monthKey: r.monthKey,
    date: s.date,
    savingType: s.type
  }
})

const recurringLinked = computed(() => {
  const r = edit.value
  if (!r || r.kind === 'guardei') return true
  const m = store.month(r.monthKey)
  const item =
    r.kind === 'gasto'
      ? m?.expenses.find((x) => x.id === r.id)
      : m?.incomes.find((x) => x.id === r.id)
  return !!item?.recurringId
})

function close(): void {
  ui.entryModal.open = false
  ui.entryModal.edit = undefined
  error.value = ''
}

function onSubmit(entry: QuickEntry, another: boolean): void {
  const r = edit.value ? store.updateEntry(edit.value, entry) : store.addEntry(entry)
  if (!r.ok) {
    error.value = r.message
    return
  }
  error.value = ''
  const noun = { gasto: 'Gasto', entrada: 'Entrada', guardei: 'Movimento da reserva' }[entry.kind]
  const verb = edit.value ? 'salvo' : 'lançado'
  const fem = entry.kind === 'entrada'
  const otherMonth = r.monthKey !== viewKey.value
  ui.toast({
    message: `${noun} ${fem ? verb.replace(/o$/, 'a') : verb}${otherMonth ? ` em ${monthLabel(r.monthKey)}` : ''}.`,
    action: otherMonth
      ? { label: 'Ver mês', run: () => void router.push(`/mes/${r.monthKey}`) }
      : undefined
  })
  if (another) void form.value?.resetForNext()
  else close()
}

function repeatMonthly(): void {
  const r = edit.value
  if (!r || r.kind === 'guardei') return
  const m = store.month(r.monthKey)
  const item =
    r.kind === 'gasto'
      ? m?.expenses.find((x) => x.id === r.id)
      : m?.incomes.find((x) => x.id === r.id)
  if (item) store.makeRecurring(r.monthKey, item, r.kind === 'gasto' ? 'saida' : 'entrada')
  close()
}

function remove(): void {
  const r = edit.value
  if (!r) return
  if (r.kind === 'gasto') store.removeExpense(r.monthKey, r.id)
  else if (r.kind === 'entrada') store.removeIncome(r.monthKey, r.id)
  else store.removeSaving(r.monthKey, r.id)
  close()
}

function onCreateCategory(name: string, done: (id: string | null) => void): void {
  done(store.addCategory(name))
}
</script>

<template>
  <Modal :open="ui.entryModal.open" :title="title" @close="close">
    <EntryForm
      v-if="ui.entryModal.open && (!edit || initial)"
      ref="form"
      :key="edit ? `${edit.monthKey}-${edit.id}` : 'novo'"
      :kind="ui.entryModal.kind"
      allow-kind-switch
      :default-month="defaultMonth"
      :initial="initial"
      :editing="!!edit"
      :categories="store.activeCategories"
      :currency-for="store.currencyOf"
      :suggest="store.suggest"
      :descriptions="store.descriptions"
      :payers="store.payers"
      :error="error"
      @submit="onSubmit"
      @create-category="onCreateCategory"
      @kind-change="(k) => (ui.entryModal.kind = k)"
    >
      <template v-if="edit" #extra>
        <button type="button" class="btn-text h-9" @click="remove">Excluir</button>
        <button v-if="!recurringLinked" type="button" class="btn-text h-9" @click="repeatMonthly">
          Repetir todo mês
        </button>
      </template>
    </EntryForm>
  </Modal>
</template>
