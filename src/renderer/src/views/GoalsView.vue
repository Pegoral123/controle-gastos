<script setup lang="ts">
// Metas: tabela com o andamento dos 3 últimos meses, escrito (sem cor nem ícone).
import { computed, nextTick, ref } from 'vue'
import { PencilLine } from 'lucide-vue-next'
import {
  addMonths,
  currentMonthKey,
  fullDateLabel,
  MONTH_NAMES,
  MONTH_SHORT,
  splitKey
} from '@shared/dates'
import { useDb } from '@/stores/db'
import { goalStatusText } from '@/composables/goalStatus'

const store = useDb()
const cur = currentMonthKey()
const months = [addMonths(cur, -2), addMonths(cur, -1), cur]
const short = (k: string): string => MONTH_SHORT[splitKey(k).month - 1]!

const active = computed(() =>
  (store.db?.goals ?? [])
    .filter((g) => !g.archived && !g.completedIn)
    .sort((a, b) => a.order - b.order)
)
/** Concluídas ("Concluí" num mês), da mais recente para a mais antiga. */
const completed = computed(() =>
  (store.db?.goals ?? [])
    .filter((g) => !g.archived && g.completedIn)
    .sort((a, b) => (a.completedIn! < b.completedIn! ? 1 : -1))
)
const monthName = (k: string): string => {
  const { year, month } = splitKey(k)
  return `${MONTH_NAMES[month - 1]!.toLowerCase()} de ${year}`
}
const archived = computed(() => (store.db?.goals ?? []).filter((g) => g.archived))
const showArchived = ref(true)

function statusIn(goalId: string, k: string): string {
  const c = store.month(k)?.goalChecks.find((g) => g.goalId === goalId)
  return c ? goalStatusText(c.status) : '—'
}

// nova meta
const adding = ref(false)
const newTitle = ref('')
const newDeadline = ref('')
async function startAdd(): Promise<void> {
  adding.value = true
  await nextTick()
  document.getElementById('g-new')?.focus()
}
function add(): void {
  if (!newTitle.value.trim()) return
  store.addGoal(newTitle.value, newDeadline.value || undefined)
  newTitle.value = ''
  newDeadline.value = ''
  document.getElementById('g-new')?.focus()
}

// edição
const editingId = ref<string | null>(null)
const editTitle = ref('')
const editDeadline = ref('')
async function startEdit(id: string): Promise<void> {
  const g = store.db?.goals.find((x) => x.id === id)
  if (!g) return
  editingId.value = id
  editTitle.value = g.title
  editDeadline.value = g.deadline ?? ''
  await nextTick()
  document.getElementById(`g-edit-${id}`)?.focus()
}
function saveEdit(): void {
  const g = store.db?.goals.find((x) => x.id === editingId.value)
  if (g && editTitle.value.trim()) {
    g.title = editTitle.value.trim()
    if (editDeadline.value) g.deadline = editDeadline.value
    else delete g.deadline
  }
  editingId.value = null
}
function removeEditing(id: string): void {
  editingId.value = null
  store.removeGoal(id)
}
</script>

<template>
  <div class="page">
    <h1 class="page-title">Metas</h1>
    <p class="mt-2 text-ink-2">
      Cada meta aparece nos meses abertos para você marcar o andamento. Avançou e Parou mantêm a
      meta ativa; Concluí encerra a meta: ela vem para Concluídas e não aparece nos meses seguintes.
      Arquivar para de acompanhar a meta sem concluir, e excluir apaga a meta de todos os meses.
    </p>

    <section class="mt-10">
      <div class="flex items-center justify-between border-b border-line-strong px-2 pb-2">
        <h2 class="section-title">Metas ativas · {{ active.length }}</h2>
        <button class="btn-secondary" @click="startAdd">+ Nova meta</button>
      </div>

      <form
        v-if="adding"
        class="flex flex-wrap items-end gap-3 border-b border-line px-2 py-4"
        @submit.prevent="add"
      >
        <div class="min-w-56 flex-1">
          <label class="label" for="g-new">Meta</label>
          <input
            id="g-new"
            v-model="newTitle"
            class="field"
            maxlength="200"
            placeholder="Ex.: Tirar a carteira de moto"
          />
        </div>
        <div>
          <label class="label" for="g-new-prazo"
            >Prazo <span class="text-ink-3">(opcional)</span></label
          >
          <input id="g-new-prazo" v-model="newDeadline" type="date" class="field w-44" />
        </div>
        <button type="submit" class="btn-primary h-9" :disabled="!newTitle.trim()">
          Adicionar
        </button>
        <button type="button" class="btn-text h-9" @click="adding = false">Fechar</button>
      </form>

      <p v-if="!active.length && !adding" class="caption px-2 py-4">Nenhuma meta ativa.</p>
      <div v-else-if="active.length" class="overflow-x-auto">
        <table class="data-table">
          <thead>
            <tr>
              <th scope="col">Meta</th>
              <th scope="col">Prazo</th>
              <th v-for="k in months" :key="k" scope="col">{{ short(k) }}</th>
              <th scope="col"><span class="sr-only">Ações</span></th>
            </tr>
          </thead>
          <tbody>
            <template v-for="(g, i) in active" :key="g.id">
              <tr v-if="editingId === g.id">
                <td colspan="6">
                  <form class="flex flex-wrap items-end gap-3" @submit.prevent="saveEdit">
                    <div class="min-w-56 flex-1">
                      <label class="label" :for="`g-edit-${g.id}`">Meta</label>
                      <input
                        :id="`g-edit-${g.id}`"
                        v-model="editTitle"
                        class="field"
                        maxlength="200"
                      />
                    </div>
                    <div>
                      <label class="label" :for="`g-edit-prazo-${g.id}`">Prazo</label>
                      <input
                        :id="`g-edit-prazo-${g.id}`"
                        v-model="editDeadline"
                        type="date"
                        class="field w-44"
                      />
                    </div>
                    <div class="flex w-full items-center gap-3">
                      <button type="button" class="btn-text h-9" @click="removeEditing(g.id)">
                        Excluir
                      </button>
                      <span class="flex-1" />
                      <button
                        type="button"
                        class="btn-text h-9"
                        :disabled="i === 0"
                        @click="store.moveGoal(g.id, -1)"
                      >
                        Subir
                      </button>
                      <button
                        type="button"
                        class="btn-text h-9"
                        :disabled="i === active.length - 1"
                        @click="store.moveGoal(g.id, 1)"
                      >
                        Descer
                      </button>
                      <button type="submit" class="btn-primary h-9">Salvar</button>
                    </div>
                  </form>
                </td>
              </tr>
              <tr v-else class="show-actions goal-row">
                <td>{{ g.title }}</td>
                <td class="tnum whitespace-nowrap text-ink-2">
                  {{ g.deadline ? fullDateLabel(g.deadline) : '—' }}
                </td>
                <td v-for="k in months" :key="k" class="text-ink-2">{{ statusIn(g.id, k) }}</td>
                <td class="w-px whitespace-nowrap">
                  <span class="row-actions justify-end">
                    <button
                      class="icon-btn"
                      :aria-label="`Editar ${g.title}`"
                      @click="startEdit(g.id)"
                    >
                      <PencilLine :size="16" :stroke-width="1.5" />
                    </button>
                    <button class="btn-text h-7" @click="store.setGoalArchived(g.id, true)">
                      Arquivar
                    </button>
                  </span>
                </td>
              </tr>
            </template>
          </tbody>
        </table>
      </div>
    </section>

    <section class="mt-10">
      <h2 class="section-title border-b border-line-strong px-2 pb-2.5">
        Concluídas · {{ completed.length }}
      </h2>
      <p v-if="!completed.length" class="caption px-2 py-4">
        Nenhuma meta concluída ainda. Marque Concluí no mês em que terminar.
      </p>
      <ul v-else>
        <li
          v-for="g in completed"
          :key="g.id"
          class="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-line px-2 py-2.5"
        >
          <span class="min-w-0 flex-1">{{ g.title }}</span>
          <span class="caption">concluída em {{ monthName(g.completedIn!) }}</span>
          <span class="flex gap-2">
            <button class="btn-text h-7" @click="store.removeGoal(g.id)">Excluir</button>
            <button class="btn-text h-7" @click="store.reopenGoal(g.id)">Reabrir</button>
          </span>
        </li>
      </ul>
    </section>

    <section class="mt-8">
      <button
        v-if="archived.length"
        class="btn-text mt-3"
        :aria-expanded="showArchived"
        @click="showArchived = !showArchived"
      >
        Arquivadas ({{ archived.length }}) {{ showArchived ? '▾' : '▸' }}
      </button>
      <p v-else class="caption mt-3 px-2">Arquivadas (0)</p>
      <ul v-if="showArchived" class="mt-1">
        <li
          v-for="g in archived"
          :key="g.id"
          class="flex items-center justify-between border-b border-line px-2 py-2.5 text-ink-2"
        >
          {{ g.title }}
          <span class="flex gap-2">
            <button class="btn-text" @click="store.removeGoal(g.id)">Excluir</button>
            <button class="btn-text" @click="store.setGoalArchived(g.id, false)">Reativar</button>
          </span>
        </li>
      </ul>
    </section>
  </div>
</template>

<style scoped>
.page {
  max-width: 900px;
  padding: 28px 48px 64px;
}
@media (max-width: 759px) {
  .page {
    padding: 16px 16px 40px;
  }
}
.goal-row:hover,
.goal-row:focus-within {
  background: var(--surface);
}
</style>
