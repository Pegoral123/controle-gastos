<script setup lang="ts">
// Contas fixas: tudo o que se repete. Viram "a pagar" / "a receber" em cada mês e, ao mudar,
// atualizam os meses já abertos (o que já foi pago e os meses fechados não mudam).
import { computed, onMounted, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { PencilLine, Trash2 } from 'lucide-vue-next'
import type { Recurring } from '@shared/schema'
import { RecurringSchema } from '@shared/schema'
import { currentMonthKey, MONTH_NAMES, monthLabel, monthShortLabel } from '@shared/dates'
import { CURRENCIES } from '@shared/money'
import { recurringAppliesTo } from '@shared/month'
import { newId } from '@shared/ids'
import { useDb } from '@/stores/db'
import { money } from '@/format'
import Modal from '@/components/Modal.vue'
import MoneyInput from '@/components/MoneyInput.vue'
import CategoryPicker from '@/components/CategoryPicker.vue'
import Seg from '@/components/Seg.vue'
import Switch from '@/components/Switch.vue'
import Section from '@/components/Section.vue'

const store = useDb()
const route = useRoute()
const router = useRouter()
const now = currentMonthKey()
const currency = computed(() => store.currencyOf(now))
const futureChange = computed(() =>
  (store.settings?.currencyChanges ?? []).find((c) => c.fromMonth > now)
)

const list = computed(() => store.db?.recurring ?? [])
const entradas = computed(() => list.value.filter((r) => r.type === 'entrada'))
const saidas = computed(() => list.value.filter((r) => r.type === 'saida'))
const monthly = (xs: Recurring[]): number =>
  xs.filter((r) => recurringAppliesTo(r, now)).reduce((a, r) => a + r.amountCents, 0)
const totalIn = computed(() => monthly(entradas.value))
const totalOut = computed(() => monthly(saidas.value))

function when(r: Recurring): string {
  const day = r.dueDay ? `dia ${r.dueDay}${r.dueNextMonth ? ' do mês seguinte' : ''}` : 'sem dia'
  return r.frequency === 'anual' ? `${MONTH_NAMES[(r.month ?? 1) - 1]}, ${day}` : day
}
/** Categoria só aparece quando é diferente do nome (ex.: "Luz" / "Luz" não repete). */
function categoryLabel(r: Recurring): string {
  if (r.type !== 'saida') return ''
  const n = store.categoryById.get(r.categoryId ?? '')?.name ?? ''
  return n.toLowerCase() === r.description.trim().toLowerCase() ? '' : n
}
function validity(r: Recurring): string {
  if (r.startMonth > now) return `começa em ${monthShortLabel(r.startMonth)}`
  if (r.endMonth) return `até ${monthShortLabel(r.endMonth)}`
  return ''
}

// ---------- formulário ----------
const editing = ref<Recurring | null>(null)
const isNew = ref(false)
const tried = ref(false)
const formError = ref('')

function openNew(type: 'entrada' | 'saida'): void {
  editing.value = {
    id: newId(),
    description: '',
    type,
    amountCents: 0,
    frequency: 'mensal',
    dueDay: type === 'entrada' ? 5 : 10,
    startMonth: now,
    active: true
  }
  isNew.value = true
  tried.value = false
  formError.value = ''
}
function openEdit(r: Recurring): void {
  editing.value = JSON.parse(JSON.stringify(r))
  isNew.value = false
  tried.value = false
  formError.value = ''
}
function save(): void {
  tried.value = true
  const r = editing.value
  if (!r) return
  if (r.type === 'entrada') {
    delete r.categoryId
    delete r.dueNextMonth
  }
  if (!r.dueNextMonth) delete r.dueNextMonth
  if (r.frequency === 'mensal') delete r.month
  if (!r.endMonth) delete r.endMonth
  if (!r.description.trim()) {
    formError.value = 'dê um nome para a conta.'
    return
  }
  if (!r.amountCents) {
    formError.value = 'o valor precisa ser maior que zero.'
    return
  }
  const parsed = RecurringSchema.safeParse(r)
  if (!parsed.success) {
    formError.value = (parsed.error.issues[0]?.message ?? 'confira os campos.').toLowerCase()
    return
  }
  store.saveRecurring(parsed.data)
  editing.value = null
}

onMounted(() => {
  const nova = route.query.nova
  if (nova === 'entrada' || nova === 'saida') {
    openNew(nova)
    void router.replace({ query: {} })
  }
})
</script>

<template>
  <div class="page">
    <div class="flex flex-wrap items-start gap-3">
      <h1 class="page-title">Contas fixas</h1>
      <div class="ml-auto flex gap-2">
        <button class="btn-secondary" @click="openNew('entrada')">+ Entrada fixa</button>
        <button class="btn-primary" @click="openNew('saida')">+ Conta fixa</button>
      </div>
    </div>

    <p class="mt-4 text-[17px]">
      <template v-if="saidas.length || entradas.length">
        Suas fixas somam <strong class="tnum">{{ money(totalOut, { currency }) }}</strong>.
        <template v-if="entradas.length">
          Livres depois delas:
          <strong class="tnum">{{ money(totalIn - totalOut, { currency }) }}</strong><template
            v-if="totalIn - totalOut < 0"
          >
            (negativo)</template
          >.
        </template>
      </template>
      <template v-else>Nenhuma conta fixa ainda.</template>
    </p>
    <p class="mt-2 text-ink-2">
      Viram "a pagar" e "a receber" em cada mês. Cadastrar ou mudar uma conta aqui também atualiza
      os meses já abertos; o que já foi pago e os meses fechados não mudam.
    </p>
    <p v-if="(store.settings?.currencyChanges.length ?? 0) > 0" class="caption mt-2">
      Os valores entram em cada mês na moeda daquele mês, sem conversão.
      <template v-if="futureChange">
        A partir de {{ monthLabel(futureChange.fromMonth) }} a moeda passa a ser
        {{ CURRENCIES[futureChange.currency].name.toLowerCase() }}: confira os valores.
      </template>
    </p>

    <div class="mt-10 flex flex-col gap-10">
      <Section
        v-for="grp in [
          { title: 'Entradas fixas', type: 'entrada' as const, items: entradas, total: totalIn },
          { title: 'Contas fixas', type: 'saida' as const, items: saidas, total: totalOut }
        ]"
        :key="grp.type"
        :title="grp.title"
        :count="grp.items.length"
        :total="grp.items.length ? money(grp.total) : undefined"
      >
        <p v-if="!grp.items.length" class="caption px-2 py-3">
          {{
            grp.type === 'entrada'
              ? 'Ex.: salário, aluguel que você recebe.'
              : 'Ex.: luz, gás, internet, academia, fatura do cartão.'
          }}
          <button class="underline underline-offset-2" @click="openNew(grp.type)">Cadastrar</button>
        </p>
        <ul v-else>
          <li
            v-for="r in grp.items"
            :key="r.id"
            class="show-actions fixed-row"
            :class="!r.active && 'text-ink-3'"
          >
            <span class="truncate">
              {{ r.description }}
              <span v-if="validity(r)" class="text-ink-3"> · {{ validity(r) }}</span>
            </span>
            <span class="caption tnum"
              >{{ r.frequency === 'anual' ? 'anual · ' : '' }}{{ when(r) }}</span
            >
            <span class="truncate text-ink-2">{{ categoryLabel(r) }}</span>
            <span class="row-actions">
              <button class="icon-btn" :aria-label="`Editar ${r.description}`" @click="openEdit(r)">
                <PencilLine :size="16" :stroke-width="1.5" />
              </button>
              <button
                class="icon-btn"
                :aria-label="`Excluir ${r.description}`"
                @click="store.removeRecurring(r.id)"
              >
                <Trash2 :size="16" :stroke-width="1.5" />
              </button>
            </span>
            <span class="num">{{ money(r.amountCents) }}</span>
            <Switch
              :model-value="r.active"
              :label="`${r.description}: ${r.active ? 'ativa' : 'pausada'}`"
              on="Ativa"
              off="Pausada"
              @update:model-value="store.toggleRecurring(r.id)"
            />
          </li>
        </ul>
      </Section>
    </div>

    <Modal
      :open="!!editing"
      :title="
        isNew
          ? editing?.type === 'entrada'
            ? 'Nova entrada fixa'
            : 'Nova conta fixa'
          : 'Editar conta fixa'
      "
      @close="editing = null"
    >
      <form v-if="editing" class="flex flex-col gap-5" novalidate @submit.prevent="save">
        <div class="grid grid-cols-2 gap-3 max-[460px]:grid-cols-1">
          <div>
            <label class="label" for="rf-desc">Nome</label>
            <input
              id="rf-desc"
              v-model="editing.description"
              class="field"
              maxlength="120"
              :aria-invalid="tried && !editing.description.trim()"
              :placeholder="editing.type === 'entrada' ? 'Ex.: Salário' : 'Ex.: Luz'"
              autofocus
            />
          </div>
          <div>
            <label class="label" for="rf-valor">Valor</label>
            <MoneyInput
              id="rf-valor"
              :currency="store.currencyOf(editing.startMonth || now)"
              :model-value="editing.amountCents || null"
              :invalid="tried && !editing.amountCents"
              @update:model-value="(v) => editing && (editing.amountCents = v ?? 0)"
            />
          </div>
        </div>
        <div v-if="editing.type === 'saida'">
          <label class="label" for="rf-cat">Categoria</label>
          <CategoryPicker
            id="rf-cat"
            :model-value="editing.categoryId ?? ''"
            :categories="store.activeCategories"
            :invalid="tried && !editing.categoryId"
            @update:model-value="(v) => editing && (editing.categoryId = v)"
            @create="(n, done) => done(store.addCategory(n, 'fixa'))"
          />
        </div>
        <div class="grid grid-cols-2 gap-3 max-[460px]:grid-cols-1">
          <div>
            <span class="label">Frequência</span>
            <Seg
              v-model="editing.frequency"
              full
              label="Frequência"
              :options="[
                { value: 'mensal', label: 'Mensal' },
                { value: 'anual', label: 'Anual' }
              ]"
            />
          </div>
          <div>
            <label class="label" for="rf-dia">{{
              editing.type === 'saida' ? 'Dia do vencimento' : 'Dia em que cai'
            }}</label>
            <input
              id="rf-dia"
              type="number"
              min="1"
              max="31"
              class="field tnum"
              :value="editing.dueDay ?? ''"
              @input="
                (e) =>
                  editing &&
                  (editing.dueDay = Math.min(
                    31,
                    Math.max(1, Number((e.target as HTMLInputElement).value) || 1)
                  ))
              "
            />
          </div>
        </div>
        <label v-if="editing.type === 'saida'" class="flex items-start gap-2.5">
          <input
            type="checkbox"
            class="mt-1 size-4 accent-[var(--accent)]"
            :checked="!!editing.dueNextMonth"
            @change="
              (e) => editing && (editing.dueNextMonth = (e.target as HTMLInputElement).checked)
            "
          />
          <span>
            Vence no mês seguinte
            <span class="caption block"
              >Ex.: a fatura do cartão de novembro vence dia 8 de dezembro, mas é gasto de
              novembro.</span
            >
          </span>
        </label>
        <div v-if="editing.frequency === 'anual'">
          <label class="label" for="rf-mes">Mês em que cai</label>
          <select
            id="rf-mes"
            class="field"
            :value="editing.month ?? ''"
            :aria-invalid="tried && !editing.month"
            @change="
              (e) => editing && (editing.month = Number((e.target as HTMLSelectElement).value))
            "
          >
            <option value="" disabled>Escolha o mês…</option>
            <option v-for="(m, i) in MONTH_NAMES" :key="m" :value="i + 1">{{ m }}</option>
          </select>
        </div>
        <div class="grid grid-cols-2 gap-3 max-[460px]:grid-cols-1">
          <div>
            <label class="label" for="rf-ini">Começa em</label>
            <input id="rf-ini" v-model="editing.startMonth" type="month" class="field" />
          </div>
          <div>
            <label class="label" for="rf-fim"
              >Termina em <span class="text-ink-3">(opcional)</span></label
            >
            <input
              id="rf-fim"
              v-model="editing.endMonth"
              type="month"
              class="field"
              :min="editing.startMonth"
            />
          </div>
        </div>
        <p v-if="formError" class="text-[13px]" role="alert">
          <strong>Erro:</strong> {{ formError }}
        </p>
        <div class="flex justify-end gap-2">
          <button type="button" class="btn-text h-9" @click="editing = null">Cancelar</button>
          <button type="submit" class="btn-primary h-9">
            {{ isNew ? 'Adicionar' : 'Salvar' }}
          </button>
        </div>
      </form>
    </Modal>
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
.fixed-row {
  display: grid;
  grid-template-columns: minmax(0, 1.4fr) auto minmax(0, 1fr) auto auto auto;
  gap: 12px;
  align-items: center;
  min-height: 44px;
  padding: 0 8px;
  border-bottom: 1px solid var(--line);
}
.fixed-row:hover,
.fixed-row:focus-within {
  background: var(--surface);
}
@media (max-width: 759px) {
  .fixed-row {
    grid-template-columns: minmax(0, 1fr) auto auto auto;
    padding: 8px;
  }
  .fixed-row > :nth-child(2),
  .fixed-row > :nth-child(3) {
    display: none;
  }
}
</style>
