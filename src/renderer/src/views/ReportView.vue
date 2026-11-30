<script setup lang="ts">
// Relatório do mês: frase, números (mês × anterior), metas e "como foi o mês".
import { computed, nextTick } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { PencilLine, Trash2 } from 'lucide-vue-next'
import { monthHasData, monthTotals } from '@shared/calc'
import { addMonths, currentMonthKey, MONTH_NAMES, MONTH_SHORT, splitKey } from '@shared/dates'
import { isSectionEmpty } from '@shared/month'
import { monthReportText } from '@shared/report'
import { newId } from '@shared/ids'
import { CURRENCIES } from '@shared/money'
import type { GoalStatus } from '@shared/schema'
import { useDb } from '@/stores/db'
import { useUi } from '@/stores/ui'
import { useNarrow } from '@/composables/narrow'
import { GOAL_STATUS, goalStatusText } from '@/composables/goalStatus'
import { money, pct } from '@/format'
import MonthSwitcher from '@/components/MonthSwitcher.vue'
import Seg from '@/components/Seg.vue'

const route = useRoute()
const router = useRouter()
const store = useDb()
const ui = useUi()
const narrow = useNarrow()

const key = computed(() => String(route.params.key ?? currentMonthKey()))
const month = computed(() => store.month(key.value))
const readonly = computed(() => !!month.value?.closed)
const name = (k: string): string => MONTH_NAMES[splitKey(k).month - 1]!.toLowerCase()
const short = (k: string): string => MONTH_SHORT[splitKey(k).month - 1]!
const currency = computed(() => store.currencyOf(key.value))

const t = computed(() => (month.value ? monthTotals(month.value) : null))

const updated = computed(() => {
  const u = month.value?.journal.updatedAt
  if (u) return `atualizado em ${u.slice(8, 10)}/${u.slice(5, 7)} às ${u.slice(11, 16)}`
  const s = store.lastSavedAt
  return s
    ? `salvo às ${s.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}`
    : ''
})

const sentence = computed(() => {
  const x = t.value
  if (!x) return ''
  const c = currency.value
  const sobra = x.sobraPrevista
  const passado = key.value < currentMonthKey()
  const partes = [
    `Entrou ${money(x.entradasPrevistas, { currency: c })}`,
    `${x.saidasPrevistas ? `saíram ${money(x.saidasPrevistas, { currency: c })}` : 'nada saiu'}`
  ]
  const reserva =
    x.guardado > 0
      ? ` e ${money(x.guardado, { currency: c })} foram para a reserva`
      : x.guardado < 0
        ? ` e ${money(-x.guardado, { currency: c })} saíram da reserva`
        : ''
  const fim =
    sobra >= 0
      ? `${passado ? 'Sobraram' : 'Sobram'} ${money(sobra, { currency: c })}${x.entradasPrevistas ? `, ${pct(sobra, x.entradasPrevistas)} da renda` : ''}.`
      : `${passado ? 'Faltaram' : 'Faltam'} ${money(-sobra, { currency: c })}: o previsto passou da renda.`
  return { inicio: `${partes.join(', ')}${reserva}.`, fim }
})

// números: mês × anterior
const prevKey = computed(() => addMonths(key.value, -1))
const prev = computed(() => {
  const m = store.month(prevKey.value)
  if (!m || !monthHasData(m) || store.currencyOf(prevKey.value) !== currency.value) return null
  return monthTotals(m)
})
const prevNote = computed(() => {
  if (prev.value) return ''
  const m = store.month(prevKey.value)
  const n = MONTH_NAMES[splitKey(prevKey.value).month - 1]
  if (m && monthHasData(m) && store.currencyOf(prevKey.value) !== currency.value) {
    return `${n} está em outra moeda (${CURRENCIES[store.currencyOf(prevKey.value)].name.toLowerCase()}): sem comparação.`
  }
  return `${n} sem dados: a comparação começa no próximo mês.`
})
const rows = computed(() => {
  const x = t.value
  if (!x) return []
  const p = prev.value
  const r = (label: string, cur: number, before: number | undefined, strong = false) => ({
    label,
    cur: money(cur),
    before: before === undefined ? '—' : money(before),
    diff: before === undefined ? '—' : money(cur - before, { sign: true }),
    strong
  })
  return [
    r('Entradas', x.entradasPrevistas, p?.entradasPrevistas),
    r('Saídas', x.saidasPrevistas, p?.saidasPrevistas),
    r('Reserva', x.guardado, p?.guardado),
    r('Sobra', x.sobraPrevista, p?.sobraPrevista, true)
  ]
})

// metas
const goals = computed(() => {
  const all = new Map((store.db?.goals ?? []).map((g) => [g.id, g]))
  return [...(month.value?.goalChecks ?? [])]
    .map((c) => ({ c, g: all.get(c.goalId) }))
    .filter((x) => x.g)
    .sort((a, b) => a.g!.order - b.g!.order)
})
function setStatus(goalId: string, s: GoalStatus): void {
  const c = month.value?.goalChecks.find((x) => x.goalId === goalId)
  if (c) c.status = s
}
function setNote(goalId: string, v: string): void {
  const c = month.value?.goalChecks.find((x) => x.goalId === goalId)
  if (c) c.note = v.trim()
}

// seções de texto
const sections = computed(() =>
  (month.value?.journal.sections ?? []).filter((s) => !readonly.value || !isSectionEmpty(s))
)
function setText(id: string, v: string): void {
  const s = month.value?.journal.sections.find((x) => x.id === id)
  if (!s) return
  s.text = v
  store.touchJournal(key.value)
}
async function rename(id: string): Promise<void> {
  const el = document.getElementById(`sec-title-${id}`) as HTMLInputElement | null
  await nextTick()
  el?.focus()
  el?.select()
}
function setTitle(id: string, v: string): void {
  const s = month.value?.journal.sections.find((x) => x.id === id)
  if (s && v.trim()) s.title = v.trim()
}
function addSection(): void {
  const m = month.value
  if (!m) return
  const id = newId()
  m.journal.sections.push({ id, title: 'Nova seção', text: '' })
  store.touchJournal(key.value)
  void nextTick(() => rename(id))
}
function removeSection(id: string): void {
  const m = month.value
  if (!m) return
  const idx = m.journal.sections.findIndex((s) => s.id === id)
  const [removed] = m.journal.sections.splice(idx, 1)
  if (!removed) return
  ui.toast({
    message: `Seção "${removed.title}" removida.`,
    action: { label: 'Desfazer', run: () => m.journal.sections.splice(idx, 0, removed) }
  })
}

async function copyText(): Promise<void> {
  if (!store.db) return
  try {
    await navigator.clipboard.writeText(monthReportText(store.db, key.value))
    ui.toast({ message: 'Texto do relatório copiado.' })
  } catch {
    ui.toast({ message: 'Não consegui copiar. Tente de novo.', tone: 'error' })
  }
}
</script>

<template>
  <div class="page">
    <header class="mb-8 flex flex-wrap items-center gap-2">
      <MonthSwitcher
        v-if="!narrow"
        :model-value="key"
        @update:model-value="(k) => router.push(`/relatorio/${k}`)"
      />
      <div class="ml-auto flex gap-2">
        <button class="btn-secondary" :disabled="!month" @click="copyText">Copiar texto</button>
        <template v-if="month">
          <button v-if="readonly" class="btn-secondary" @click="store.setClosed(key, false)">
            Reabrir mês
          </button>
          <button v-else class="btn-primary" @click="store.setClosed(key, true)">Fechar mês</button>
        </template>
      </div>
    </header>

    <h1 class="page-title">Relatório de {{ name(key) }}</h1>
    <p class="caption mt-1">
      {{ readonly ? 'Fechado' : 'Aberto' }}<template v-if="updated"> · {{ updated }}</template>
    </p>

    <template v-if="!month">
      <p class="mt-6 text-ink-2">Este mês ainda não foi aberto.</p>
      <RouterLink :to="`/mes/${key}`" class="btn-secondary mt-4">Ir para o mês</RouterLink>
    </template>

    <template v-else>
      <p v-if="sentence" class="mt-5 text-[17px] leading-relaxed">
        {{ sentence.inicio }} <strong>{{ sentence.fim }}</strong>
      </p>

      <section class="mt-10">
        <h2 class="section-title border-b border-line-strong px-2 pb-2.5">Números</h2>
        <table class="data-table">
          <thead>
            <tr>
              <th scope="col"><span class="sr-only">Item</span></th>
              <th scope="col" class="num">{{ short(key) }} ({{ CURRENCIES[currency].symbol }})</th>
              <th scope="col" class="num">{{ short(prevKey) }}</th>
              <th scope="col" class="num">Diferença</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="r in rows" :key="r.label" :class="r.strong && 'font-semibold'">
              <th
                scope="row"
                class="!border-b !border-line !py-2.5 !text-[14px] !font-normal !text-ink"
                :class="r.strong && '!font-semibold'"
              >
                {{ r.label }}
              </th>
              <td class="num">{{ r.cur }}</td>
              <td class="num">{{ r.before }}</td>
              <td class="num">{{ r.diff }}</td>
            </tr>
          </tbody>
        </table>
        <p v-if="prevNote" class="caption mt-2 px-2">{{ prevNote }}</p>
      </section>

      <section v-if="goals.length" class="mt-10">
        <h2 class="section-title border-b border-line-strong px-2 pb-2.5">Metas</h2>
        <div v-for="{ c, g } in goals" :key="c.goalId" class="border-b border-line px-2 py-4">
          <div class="flex flex-wrap items-center gap-3">
            <span class="flex-1"
              >{{ g!.title }}<span v-if="g!.archived" class="caption ml-2">arquivada</span></span
            >
            <span v-if="readonly" class="text-ink-2">{{ goalStatusText(c.status) }}</span>
            <Seg
              v-else
              :model-value="c.status"
              :label="`Andamento de ${g!.title}`"
              allow-empty
              empty-value="sem_avanco"
              :options="GOAL_STATUS.map((s) => ({ value: s.value, label: s.label }))"
              @update:model-value="(v) => setStatus(c.goalId, v)"
            />
          </div>
          <label class="caption mt-3 block" :for="`gnote-${c.goalId}`">Nota sobre a meta</label>
          <input
            :id="`gnote-${c.goalId}`"
            :value="c.note"
            class="underline-input"
            placeholder="O que mudou este mês?"
            maxlength="1000"
            :disabled="readonly"
            @change="(e) => setNote(c.goalId, (e.target as HTMLInputElement).value)"
          />
        </div>
      </section>
      <p v-else class="caption mt-10 px-2">
        Nenhuma meta neste mês.
        <RouterLink to="/metas" class="underline underline-offset-2">Cadastrar metas</RouterLink>
      </p>

      <section v-for="s in sections" :key="s.id" class="mt-10">
        <div class="flex items-center gap-1 border-b border-line-strong px-2 pb-1">
          <label class="sr-only" :for="`sec-title-${s.id}`">Título da seção</label>
          <input
            :id="`sec-title-${s.id}`"
            :value="s.title"
            class="section-title-input"
            maxlength="120"
            :disabled="readonly"
            @change="(e) => setTitle(s.id, (e.target as HTMLInputElement).value)"
          />
          <template v-if="!readonly">
            <button
              class="icon-btn"
              :aria-label="`Renomear a seção ${s.title}`"
              @click="rename(s.id)"
            >
              <PencilLine :size="16" :stroke-width="1.5" />
            </button>
            <button
              class="icon-btn"
              :aria-label="`Excluir a seção ${s.title}`"
              @click="removeSection(s.id)"
            >
              <Trash2 :size="16" :stroke-width="1.5" />
            </button>
          </template>
        </div>
        <label class="sr-only" :for="`sec-${s.id}`">{{ s.title }}</label>
        <textarea
          :id="`sec-${s.id}`"
          :value="s.text"
          class="autosize journal"
          :placeholder="readonly ? 'Nada escrito.' : 'Escreva como quiser…'"
          :disabled="readonly"
          spellcheck="true"
          @input="(e) => setText(s.id, (e.target as HTMLTextAreaElement).value)"
        />
      </section>
      <button v-if="!readonly" class="btn-text mt-3" @click="addSection">+ Nova seção</button>
    </template>
  </div>
</template>

<style scoped>
.page {
  max-width: 760px;
  margin: 0 auto;
  padding: 28px 48px 64px;
}
@media (max-width: 759px) {
  .page {
    padding: 16px 16px 40px;
  }
}
.underline-input {
  width: 100%;
  height: 32px;
  border: 0;
  border-bottom: 1px solid var(--line-strong);
  background: transparent;
  color: var(--text);
}
.underline-input::placeholder {
  color: var(--text-3);
}
.underline-input:focus {
  outline: none;
  border-bottom-color: var(--accent);
}
.section-title-input {
  flex: 1;
  height: 32px;
  border: 0;
  background: transparent;
  font-size: var(--fs-small);
  font-weight: 600;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: var(--text-2);
}
.section-title-input:focus {
  outline: 2px solid var(--accent);
  outline-offset: 0;
}
.journal {
  display: block;
  width: 100%;
  margin-top: 12px;
  padding: 12px 14px;
  border: 1px solid var(--line-strong);
  border-radius: var(--radius);
  background: var(--surface);
  color: var(--text);
  resize: vertical;
  line-height: 1.6;
}
.journal:focus {
  outline: 2px solid var(--accent);
  outline-offset: -1px;
}
.journal::placeholder {
  color: var(--text-3);
}
</style>
