<script setup lang="ts">
// Formulário de lançar/editar. É o mesmo no diálogo do Mês, na edição e na janela rápida.
// Ordem: Valor → Descrição → Categoria + data → Situação. O mês do lançamento é escolhido
// à parte (padrão: o mês aberto); nenhuma data muda o mês.
import { computed, nextTick, ref, watch } from 'vue'
import type { QuickEntry } from '@shared/api'
import type { Category } from '@shared/schema'
import { IsoDate, MonthKey } from '@shared/schema'
import { defaultDateFor, monthLabel, todayIso } from '@shared/dates'
import type { Currency } from '@shared/money'
import MoneyInput from './MoneyInput.vue'
import CategoryPicker from './CategoryPicker.vue'
import Seg from './Seg.vue'

type Kind = QuickEntry['kind']
type Situation = 'apagar' | 'pago' | 'outro'

/** Valores iniciais (edição). */
export interface EntryInitial {
  amountCents: number
  description: string
  monthKey: string
  note?: string
  // gasto
  categoryId?: string
  situation?: Situation
  dueDate?: string
  paidAt?: string
  paidByName?: string
  // entrada / reserva
  date?: string
  received?: boolean
  savingType?: 'deposito' | 'retirada'
}

const props = withDefaults(
  defineProps<{
    kind: Kind
    allowKindSwitch?: boolean
    defaultMonth: string
    initial?: EntryInitial
    categories: Category[]
    currencyFor?: (key: string) => Currency
    suggest?: (description: string) => { categoryId: string; times: number; total: number } | null
    descriptions?: string[]
    payers?: string[]
    allowCreateCategory?: boolean
    error?: string
    editing?: boolean
  }>(),
  { allowKindSwitch: false, allowCreateCategory: true, descriptions: () => [], payers: () => [] }
)
const emit = defineEmits<{
  submit: [entry: QuickEntry, another: boolean]
  createCategory: [name: string, done: (id: string | null) => void]
  /** o tipo mudou pelas abas Gasto / Entrada / Reserva */
  kindChange: [kind: Kind]
}>()

const today = todayIso()
const uid = Math.random().toString(36).slice(2, 7)
const kind = ref<Kind>(props.kind)
const monthKey = ref(props.initial?.monthKey ?? props.defaultMonth)
const changingMonth = ref(false)
const amount = ref<number | null>(props.initial?.amountCents ?? null)
const description = ref(props.initial?.description ?? '')
const categoryId = ref(props.initial?.categoryId ?? '')
const categoryTouched = ref(!!props.initial)
const situation = ref<Situation>(props.initial?.situation ?? 'apagar')
const dueDate = ref(props.initial?.dueDate ?? '')
const paidAt = ref(props.initial?.paidAt ?? today)
const payerName = ref(props.initial?.paidByName ?? props.payers[0] ?? '')
const date = ref(props.initial?.date ?? defaultDateFor(monthKey.value))
const received = ref<'sim' | 'nao'>(props.initial?.received === false ? 'nao' : 'sim')
const savingType = ref<'deposito' | 'retirada'>(props.initial?.savingType ?? 'deposito')
const note = ref(props.initial?.note ?? '')
const noteOpen = ref(!!props.initial?.note)
const tried = ref(false)
const amountWrap = ref<HTMLElement | null>(null)

watch(
  () => props.kind,
  (k) => (kind.value = k)
)
watch(kind, (k) => emit('kindChange', k))

const currency = computed<Currency>(() =>
  props.currencyFor && MonthKey.safeParse(monthKey.value).success
    ? props.currencyFor(monthKey.value)
    : 'BRL'
)

// categoria sugerida pela descrição (a usada nas últimas vezes)
const suggestion = computed(() =>
  kind.value === 'gasto' && props.suggest ? props.suggest(description.value) : null
)
const suggestedName = computed(
  () => props.categories.find((c) => c.id === suggestion.value?.categoryId)?.name
)
watch(suggestion, (s) => {
  if (s && !categoryTouched.value) categoryId.value = s.categoryId
})

const errors = computed(() => ({
  amount: amount.value == null || amount.value <= 0 ? 'o valor precisa ser maior que zero.' : '',
  category: kind.value === 'gasto' && !categoryId.value ? 'escolha a categoria.' : '',
  month: MonthKey.safeParse(monthKey.value).success ? '' : 'escolha o mês.',
  date:
    kind.value !== 'gasto'
      ? IsoDate.safeParse(date.value).success
        ? ''
        : 'informe a data.'
      : situation.value !== 'apagar' && !IsoDate.safeParse(paidAt.value).success
        ? 'informe quando foi pago.'
        : situation.value === 'apagar' && dueDate.value && !IsoDate.safeParse(dueDate.value).success
          ? 'data de vencimento inválida.'
          : ''
}))
const valid = computed(() => Object.values(errors.value).every((e) => !e))

const titles: Record<Kind, string> = { gasto: 'Gasto', entrada: 'Entrada', guardei: 'Reserva' }

function build(): QuickEntry | null {
  if (!valid.value || amount.value == null) return null
  const base = {
    monthKey: monthKey.value,
    description: description.value,
    amountCents: amount.value,
    ...(noteOpen.value || props.editing ? { note: note.value } : {})
  }
  if (kind.value === 'gasto') {
    const paid = situation.value !== 'apagar'
    return {
      kind: 'gasto',
      ...base,
      date: today,
      ...(dueDate.value ? { dueDate: dueDate.value } : {}),
      categoryId: categoryId.value,
      paid,
      ...(paid ? { paidAt: paidAt.value } : {}),
      paidBy: situation.value === 'outro' ? 'outro' : 'eu',
      ...(situation.value === 'outro' ? { paidByName: payerName.value || 'Outra pessoa' } : {})
    }
  }
  if (kind.value === 'entrada') {
    return { kind: 'entrada', ...base, date: date.value, received: received.value === 'sim' }
  }
  return { kind: 'guardei', ...base, date: date.value, type: savingType.value }
}

async function submit(another: boolean): Promise<void> {
  tried.value = true
  const entry = build()
  if (!entry) {
    await nextTick()
    document.querySelector<HTMLElement>('.entry-form [aria-invalid=true]')?.focus()
    return
  }
  emit('submit', entry, another)
}

/** Limpa valor, descrição e datas (mantém tipo, mês e situação) para lançar o próximo. */
async function resetForNext(): Promise<void> {
  amount.value = null
  description.value = ''
  categoryId.value = ''
  categoryTouched.value = false
  dueDate.value = ''
  note.value = ''
  noteOpen.value = false
  tried.value = false
  await nextTick()
  amountWrap.value?.querySelector('input')?.focus()
}
defineExpose({ resetForNext })

function onKey(e: KeyboardEvent): void {
  if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
    e.preventDefault()
    if (!props.editing) void submit(true)
  }
}
</script>

<template>
  <form
    class="entry-form flex flex-col gap-5"
    novalidate
    @submit.prevent="submit(false)"
    @keydown="onKey"
  >
    <Seg
      v-if="allowKindSwitch && !editing"
      v-model="kind"
      full
      label="Tipo de lançamento"
      :options="[
        { value: 'gasto', label: 'Gasto' },
        { value: 'entrada', label: 'Entrada' },
        { value: 'guardei', label: 'Reserva' }
      ]"
    />

    <div ref="amountWrap">
      <label class="label" :for="`ef-valor-${uid}`">Valor</label>
      <MoneyInput
        :id="`ef-valor-${uid}`"
        v-model="amount"
        big
        autofocus
        :currency="currency"
        :invalid="tried && !!errors.amount"
        :aria-describedby="tried && errors.amount ? `ef-valor-err-${uid}` : undefined"
      />
      <p v-if="tried && errors.amount" :id="`ef-valor-err-${uid}`" class="mt-1.5 text-[13px]">
        <strong>Erro:</strong> {{ errors.amount }}
      </p>
    </div>

    <div>
      <label class="label" :for="`ef-desc-${uid}`"
        >Descrição <span class="text-ink-3">(opcional)</span></label
      >
      <input
        :id="`ef-desc-${uid}`"
        v-model="description"
        class="field"
        maxlength="120"
        autocomplete="off"
        :list="kind === 'gasto' ? `ef-desc-list-${uid}` : undefined"
        :aria-describedby="kind === 'gasto' ? `ef-desc-hint-${uid}` : undefined"
        :placeholder="
          kind === 'entrada'
            ? 'Ex.: Salário, aluguel recebido'
            : kind === 'guardei'
              ? 'Ex.: Reserva de emergência'
              : 'Ex.: Mercado'
        "
      />
      <datalist :id="`ef-desc-list-${uid}`">
        <option v-for="d in descriptions" :key="d" :value="d" />
      </datalist>
      <p v-if="kind === 'gasto'" :id="`ef-desc-hint-${uid}`" class="caption mt-1.5">
        <template v-if="suggestion && suggestedName">
          Categoria sugerida: {{ suggestedName }}, usada
          {{
            suggestion.times === suggestion.total
              ? `nas últimas ${suggestion.times === 1 ? 'vez' : `${suggestion.times} vezes`}`
              : `em ${suggestion.times} das últimas ${suggestion.total} vezes`
          }}.
        </template>
        <template v-else
          >Ao digitar algo que você já lançou, a categoria usada da última vez é sugerida.</template
        >
      </p>
    </div>

    <!-- GASTO -->
    <template v-if="kind === 'gasto'">
      <div class="grid grid-cols-2 gap-3 max-[460px]:grid-cols-1">
        <div>
          <label class="label" :for="`ef-cat-${uid}`">Categoria</label>
          <CategoryPicker
            :id="`ef-cat-${uid}`"
            :model-value="categoryId"
            :categories="categories"
            :allow-create="allowCreateCategory"
            :invalid="tried && !!errors.category"
            :describedby="tried && errors.category ? `ef-cat-err-${uid}` : undefined"
            @update:model-value="(v) => ((categoryId = v), (categoryTouched = true))"
            @create="(n, d) => emit('createCategory', n, d)"
          />
          <p v-if="tried && errors.category" :id="`ef-cat-err-${uid}`" class="mt-1.5 text-[13px]">
            <strong>Erro:</strong> {{ errors.category }}
          </p>
        </div>
        <div v-if="situation === 'apagar'">
          <label class="label" :for="`ef-venc-${uid}`"
            >Vence em <span class="text-ink-3">(opcional)</span></label
          >
          <input
            :id="`ef-venc-${uid}`"
            v-model="dueDate"
            type="date"
            class="field"
            :aria-invalid="tried && !!errors.date"
          />
        </div>
        <div v-else>
          <label class="label" :for="`ef-pago-${uid}`">Pago em</label>
          <input
            :id="`ef-pago-${uid}`"
            v-model="paidAt"
            type="date"
            class="field"
            :aria-invalid="tried && !!errors.date"
          />
        </div>
      </div>
      <p v-if="tried && errors.date" class="-mt-3 text-[13px]">
        <strong>Erro:</strong> {{ errors.date }}
      </p>

      <div>
        <span class="label">Situação</span>
        <Seg
          v-model="situation"
          full
          label="Situação do gasto"
          :options="[
            { value: 'apagar', label: 'A pagar' },
            { value: 'pago', label: 'Pago' },
            { value: 'outro', label: 'Pago por outra pessoa' }
          ]"
        />
      </div>
      <div v-if="situation === 'outro'">
        <label class="label" :for="`ef-quem-${uid}`">Quem pagou</label>
        <input
          :id="`ef-quem-${uid}`"
          v-model="payerName"
          class="field"
          maxlength="60"
          :list="`ef-quem-list-${uid}`"
          placeholder="Nome"
        />
        <datalist :id="`ef-quem-list-${uid}`">
          <option v-for="p in payers" :key="p" :value="p" />
        </datalist>
        <p class="caption mt-1.5">Aparece no mês, mas não entra nas suas saídas.</p>
      </div>
    </template>

    <!-- ENTRADA -->
    <template v-else-if="kind === 'entrada'">
      <div class="grid grid-cols-2 gap-3 max-[460px]:grid-cols-1">
        <div>
          <label class="label" :for="`ef-data-${uid}`">Data</label>
          <input
            :id="`ef-data-${uid}`"
            v-model="date"
            type="date"
            class="field"
            :aria-invalid="tried && !!errors.date"
          />
        </div>
        <div>
          <span class="label">Situação</span>
          <Seg
            v-model="received"
            full
            label="Situação da entrada"
            :options="[
              { value: 'nao', label: 'A receber' },
              { value: 'sim', label: 'Recebido' }
            ]"
          />
        </div>
      </div>
    </template>

    <!-- RESERVA -->
    <template v-else>
      <div class="grid grid-cols-2 gap-3 max-[460px]:grid-cols-1">
        <div>
          <label class="label" :for="`ef-data-${uid}`">Data</label>
          <input
            :id="`ef-data-${uid}`"
            v-model="date"
            type="date"
            class="field"
            :aria-invalid="tried && !!errors.date"
          />
        </div>
        <div>
          <span class="label">Movimento</span>
          <Seg
            v-model="savingType"
            full
            label="Movimento da reserva"
            :options="[
              { value: 'deposito', label: 'Guardei' },
              { value: 'retirada', label: 'Retirei' }
            ]"
          />
        </div>
      </div>
    </template>

    <div v-if="noteOpen">
      <label class="label" :for="`ef-nota-${uid}`">Observação</label>
      <input :id="`ef-nota-${uid}`" v-model="note" class="field" maxlength="500" />
    </div>

    <div class="caption flex flex-wrap items-center gap-x-3 gap-y-1">
      <span>
        {{ titles[kind] }} de
        <strong class="font-semibold text-ink-2">{{
          MonthKey.safeParse(monthKey).success ? monthLabel(monthKey) : '—'
        }}</strong>
      </span>
      <button
        v-if="!changingMonth"
        type="button"
        class="underline underline-offset-2 hover:text-ink"
        @click="changingMonth = true"
      >
        Trocar mês
      </button>
      <span v-else class="flex items-center gap-2">
        <label class="sr-only" :for="`ef-mes-${uid}`">Mês do lançamento</label>
        <input
          :id="`ef-mes-${uid}`"
          v-model="monthKey"
          type="month"
          class="field h-8 w-48"
          :aria-invalid="tried && !!errors.month"
        />
      </span>
      <button
        v-if="!noteOpen"
        type="button"
        class="underline underline-offset-2 hover:text-ink"
        @click="noteOpen = true"
      >
        Adicionar observação
      </button>
    </div>

    <p v-if="error" class="text-[13px]" role="alert"><strong>Erro:</strong> {{ error }}</p>

    <div class="flex flex-wrap items-center gap-2">
      <slot name="extra" />
      <button v-if="!editing" type="button" class="btn-secondary h-9" @click="submit(true)">
        Salvar e lançar outro
      </button>
      <button type="submit" class="btn-primary ml-auto h-9 min-w-24">Salvar</button>
    </div>
    <p class="caption -mt-2">
      <kbd class="kbd">Enter</kbd> salva
      <template v-if="!editing">
        · <kbd class="kbd">Ctrl</kbd> + <kbd class="kbd">Enter</kbd> salva e continua</template
      >
      · <kbd class="kbd">Esc</kbd> fecha
    </p>
  </form>
</template>
