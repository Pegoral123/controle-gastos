<script setup lang="ts">
// Janela pequena do atalho global (Ctrl+Alt+G). Usa o mesmo formulário do diálogo de lançar.
// Não grava nada direto: manda o lançamento para a janela principal, que valida e salva.
import { onMounted, ref } from 'vue'
import type { QuickEntry } from '@shared/api'
import type { Category, Db } from '@shared/schema'
import { currentMonthKey, monthLabel } from '@shared/dates'
import { currencyFor } from '@shared/currency'
import { knownDescriptions, knownPayers, suggestCategory } from '@shared/entries'
import type { Currency } from '@shared/money'
import { api } from '@/api'
import { useDb } from '@/stores/db'
import { useHotkeys } from '@/composables/hotkeys'
import EntryForm from '@/components/EntryForm.vue'

const store = useDb()
const db = ref<Db | null>(null)
const categories = ref<Category[]>([])
const error = ref('')
const done = ref('')
const ready = ref(false)
const form = ref<InstanceType<typeof EntryForm> | null>(null)

const currencyOf = (key: string): Currency => (db.value ? currencyFor(db.value, key) : 'BRL')
const suggest = (d: string) => (db.value ? suggestCategory(db.value, d) : null)

onMounted(async () => {
  db.value = store.db ?? (await api.db.peek())
  categories.value = (db.value?.categories ?? []).filter((c) => !c.archived)
  ready.value = true
})

useHotkeys((e) => {
  if (e.key === 'Escape' && !e.defaultPrevented) api.quick.close()
})

async function onSubmit(entry: QuickEntry, another: boolean): Promise<void> {
  error.value = ''
  const r = await api.quick.submit(entry)
  if (!r.ok) {
    error.value = r.message
    return
  }
  done.value = `Lançado em ${monthLabel(r.monthKey)}.`
  if (another) {
    void form.value?.resetForNext()
    setTimeout(() => (done.value = ''), 2500)
  } else {
    setTimeout(() => api.quick.close(), 700)
  }
}
</script>

<template>
  <div class="flex min-h-full flex-col">
    <header class="flex h-12 items-center border-b border-line px-5">
      <h1 class="text-[15px] font-semibold">Lançamento rápido</h1>
      <span class="caption ml-auto"><kbd class="kbd">Esc</kbd> fecha</span>
    </header>
    <div class="flex-1 px-5 py-4">
      <p v-if="done" class="mb-3 text-[13px]" role="status">{{ done }}</p>
      <EntryForm
        v-if="ready"
        ref="form"
        kind="gasto"
        allow-kind-switch
        :default-month="currentMonthKey()"
        :categories="categories"
        :currency-for="currencyOf"
        :suggest="suggest"
        :descriptions="db ? knownDescriptions(db) : []"
        :payers="db ? knownPayers(db) : []"
        :allow-create-category="false"
        :error="error"
        @submit="onSubmit"
      />
    </div>
  </div>
</template>
