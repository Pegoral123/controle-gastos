<script setup lang="ts">
// Mês: uma frase com a resposta, os quadros de resumo, depois as listas com check de 1 clique
// (saídas e entradas) e o contexto (metas e para onde foi).
import { computed, reactive } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import {
  ArrowDown,
  ArrowUp,
  Landmark,
  PencilLine,
  Trash2,
  TrendingDown,
  TrendingUp
} from 'lucide-vue-next'
import { monthHasData, monthTotals, savedAccumulated, totalsByCategory } from '@shared/calc'
import {
  currentMonthKey,
  dayMonthLabel,
  daysBetween,
  MONTH_NAMES,
  monthLabel,
  splitKey,
  todayIso
} from '@shared/dates'
import { previewMonth } from '@shared/month'
import { CURRENCIES } from '@shared/money'
import type { Expense, GoalStatus, Income, Saving } from '@shared/schema'
import {
  expenseLabel,
  expenseLabelText,
  savingLabel,
  savingLabelText,
  type ExpenseLabel
} from '@shared/labels'
import { useDb } from '@/stores/db'
import { useUi } from '@/stores/ui'
import { useNarrow } from '@/composables/narrow'
import { GOAL_STATUS } from '@/composables/goalStatus'
import { headline, money, pct, plural, pluralWord } from '@/format'
import MonthSwitcher from '@/components/MonthSwitcher.vue'
import Section from '@/components/Section.vue'
import CheckButton from '@/components/CheckButton.vue'
import DateBadge from '@/components/DateBadge.vue'
import Seg from '@/components/Seg.vue'
import StatCard from '@/components/StatCard.vue'

const route = useRoute()
const router = useRouter()
const store = useDb()
const ui = useUi()
const narrow = useNarrow()

const key = computed(() => String(route.params.key ?? currentMonthKey()))
const month = computed(() => store.month(key.value))
const readonly = computed(() => !!month.value?.closed)
const today = todayIso()
const nowKey = currentMonthKey()
const tempo = computed(() =>
  key.value < nowKey ? 'passado' : key.value > nowKey ? 'futuro' : 'atual'
)
const monthName = computed(() => MONTH_NAMES[splitKey(key.value).month - 1]!)
const currency = computed(() => store.currencyOf(key.value))
const showCurrency = computed(() => (store.settings?.currencyChanges.length ?? 0) > 0)

function go(k: string): void {
  void router.push(`/mes/${k}`)
}
function lancar(kind: 'gasto' | 'entrada' | 'guardei' = 'gasto'): void {
  ui.openEntry(kind, key.value)
}

// ---------- números ----------
const totals = computed(() => (month.value ? monthTotals(month.value) : null))
const hasData = computed(() => (month.value ? monthHasData(month.value) : false))
const budget = computed(() => store.settings?.monthlyBudgetCents)

const byDue = (a: Expense, b: Expense): number => {
  const x = a.dueDate ?? a.date
  const y = b.dueDate ?? b.date
  return x < y ? -1 : x > y ? 1 : 0
}
const byDate = <T extends { date: string }>(a: T, b: T): number =>
  a.date < b.date ? -1 : a.date > b.date ? 1 : 0

/** Minhas saídas por vencimento. Marcar como pago leva a linha de "Saídas" para "Pagos". */
const saidas = computed(() =>
  (month.value?.expenses ?? []).filter((e) => e.paidBy === 'eu').sort(byDue)
)
const aPagar = computed(() => saidas.value.filter((e) => e.status === 'pendente'))
const pagos = computed(() =>
  saidas.value
    .filter((e) => e.status === 'pago')
    .sort((a, b) => ((a.paidAt ?? a.date) < (b.paidAt ?? b.date) ? -1 : 1))
)
const porOutros = computed(() =>
  (month.value?.expenses ?? []).filter((e) => e.paidBy === 'outro').sort(byDue)
)
const entradas = computed(() => [...(month.value?.incomes ?? [])].sort(byDate))
const reserva = computed(() => [...(month.value?.savings ?? [])].sort(byDate))

const LIMIT = 5

const sum = (xs: Array<{ amountCents: number }>): number =>
  xs.reduce((a, x) => a + x.amountCents, 0)

const hl = computed(() =>
  totals.value ? headline(totals.value, aPagar.value.length, currency.value, tempo.value) : null
)
const headlineTail = computed(() =>
  tempo.value === 'atual' ? 'este mês' : `em ${monthName.value.toLowerCase()}`
)

// quadros: o valor é o que já aconteceu; a legenda diz o que falta
const cards = computed(() => {
  const t = totals.value
  const m = month.value
  if (!t || !m || !store.db) return []
  const c = { currency: currency.value }
  const faltaReceber = t.entradasPrevistas - t.entradasRecebidas
  const negativa = t.sobraRealizada < 0
  return [
    {
      label: 'Entradas',
      icon: ArrowDown,
      value: money(t.entradasRecebidas, c),
      sub: !m.incomes.length
        ? 'Nenhuma entrada'
        : faltaReceber > 0
          ? `Falta receber ${money(faltaReceber, c)}`
          : 'Tudo recebido'
    },
    {
      label: 'Saídas',
      icon: ArrowUp,
      value: money(t.saidasPagas, c),
      sub: !saidas.value.length
        ? 'Nenhuma saída'
        : t.pendente > 0
          ? `Falta pagar ${money(t.pendente, c)}`
          : 'Tudo pago'
    },
    {
      label: 'Guardado',
      icon: Landmark,
      value: money(t.guardado, c),
      sub: `Total na reserva: ${money(savedAccumulated(store.db, key.value), c)}`
    },
    {
      label: 'Sobra',
      icon: negativa ? TrendingDown : TrendingUp,
      value: money(t.sobraRealizada, c),
      sub:
        (negativa ? 'Negativa · ' : '') +
        (t.sobraPrevista === t.sobraRealizada
          ? 'Prevista = realizada'
          : `Prevista: ${money(t.sobraPrevista, c)}`)
    }
  ]
})

// barra de proporção da renda
const bar = computed(() => {
  const t = totals.value
  if (!t || (t.entradasPrevistas === 0 && t.saidasPrevistas === 0 && t.guardado <= 0)) return null
  const renda = t.entradasPrevistas
  const guard = Math.max(0, t.guardado)
  const over = t.saidasPrevistas + guard > renda
  if (over) {
    return { over, out: 100, save: 0, free: 0, outPct: renda ? pct(t.saidasPrevistas, renda) : '—' }
  }
  const out = (t.saidasPrevistas / renda) * 100
  const save = (guard / renda) * 100
  return {
    over,
    out,
    save,
    free: Math.max(0, 100 - out - save),
    outPct: pct(t.saidasPrevistas, renda),
    savePct: pct(guard, renda),
    freePct: pct(Math.max(0, t.sobraPrevista), renda)
  }
})

// para onde foi: 5 maiores + "outras"
const categories = computed(() => {
  const list = month.value ? totalsByCategory(month.value) : []
  const total = list.reduce((a, x) => a + x.cents, 0)
  const top = list.slice(0, LIMIT).map((x) => ({
    ...x,
    name: store.categoryById.get(x.categoryId)?.name ?? 'Sem categoria',
    share: total ? x.cents / total : 0
  }))
  const rest = list.slice(LIMIT)
  return { top, rest: rest.length, restCents: rest.reduce((a, x) => a + x.cents, 0), total }
})

// metas do mês
const goals = computed(() => {
  const all = new Map((store.db?.goals ?? []).map((g) => [g.id, g]))
  return [...(month.value?.goalChecks ?? [])]
    .map((c) => ({ check: c, goal: all.get(c.goalId) }))
    .filter((x) => x.goal)
    .sort((a, b) => (a.goal!.order ?? 0) - (b.goal!.order ?? 0))
})
/** "Concluí" encerra a meta (some dos próximos meses); Avançou e Parou mantêm ativa. */
function setGoal(goalId: string, status: GoalStatus): void {
  store.setGoalStatus(key.value, goalId, status)
}

// ---------- linhas ----------
/** Categoria primeiro; a descrição só aparece se existir e for diferente da categoria. */
function label(e: Expense): ExpenseLabel {
  return expenseLabel(store.categoryById.get(e.categoryId)?.name, e.description)
}
function labelText(e: Expense): string {
  return expenseLabelText(store.categoryById.get(e.categoryId)?.name, e.description)
}
function dueNote(e: Expense): string {
  if (!e.dueDate) return ''
  const d = daysBetween(today, e.dueDate)
  if (d < 0) return d === -1 ? 'atrasada 1 dia' : `atrasada ${-d} dias`
  if (d === 0) return 'vence hoje'
  if (d === 1) return 'vence amanhã'
  return ''
}
function edit(kind: 'gasto' | 'entrada' | 'guardei', id: string): void {
  ui.editEntry({ monthKey: key.value, kind, id })
}
const saidaGroups = computed(() => [
  { id: 'apagar', title: 'Saídas', items: aPagar.value, total: totals.value?.pendente ?? 0 },
  { id: 'pagos', title: 'Pagos', items: pagos.value, total: sum(pagos.value) }
])

// check de 1 clique: grava hoje como dia do pagamento/recebimento (o selo verde mostra e edita)
const justMarked = reactive(new Set<string>())
function togglePaid(e: Expense): void {
  const paid = e.status !== 'pago'
  store.markPaid(key.value, e.id, paid)
  if (paid) justMarked.add(e.id)
  else justMarked.delete(e.id)
}
function toggleReceived(i: Income): void {
  store.markReceived(key.value, i.id, !i.received)
  if (i.received) justMarked.add(i.id)
  else justMarked.delete(i.id)
}
const removeExpense = (e: Expense): void => store.removeExpense(key.value, e.id)
const removeIncome = (i: Income): void => store.removeIncome(key.value, i.id)
const removeSaving = (s: Saving): void => store.removeSaving(key.value, s.id)

// ---------- mês ainda não aberto / em branco ----------
const preview = computed(() =>
  store.db ? previewMonth(store.db, key.value) : { incomes: [], expenses: [] }
)
const hasRecurring = computed(() => (store.db?.recurring.length ?? 0) > 0)
const stepRendaDone = computed(
  () =>
    (store.db?.recurring.some((r) => r.type === 'entrada') ?? false) ||
    (month.value?.incomes.length ?? 0) > 0
)
const stepFixasDone = computed(() => store.db?.recurring.some((r) => r.type === 'saida') ?? false)
</script>

<template>
  <div class="page">
    <!-- topo -->
    <header v-if="!narrow" class="mb-7 flex flex-wrap items-center gap-3">
      <MonthSwitcher :model-value="key" @update:model-value="go" />
      <span v-if="readonly" class="caption">Fechado</span>
      <span v-if="showCurrency" class="caption"
        >Valores em {{ CURRENCIES[currency].name.toLowerCase() }} ({{
          CURRENCIES[currency].symbol
        }})</span
      >
      <button v-if="key !== nowKey" class="btn-text" @click="go(nowKey)">
        Ir para o mês atual
      </button>
      <div class="ml-auto flex items-center gap-2">
        <button v-if="readonly" class="btn-secondary" @click="store.setClosed(key, false)">
          Reabrir mês
        </button>
        <button
          v-else
          class="btn-primary"
          title="Lançar gasto, entrada ou reserva (N)"
          @click="lancar()"
        >
          Lançar <kbd class="ml-1 text-[11px] font-normal opacity-70">N</kbd>
        </button>
      </div>
    </header>
    <p v-else-if="readonly || showCurrency" class="caption mb-4">
      <template v-if="readonly">Fechado</template>
      <template v-if="readonly && showCurrency"> · </template>
      <template v-if="showCurrency"
        >Valores em {{ CURRENCIES[currency].name.toLowerCase() }}</template
      >
    </p>

    <!-- mês não aberto, com contas fixas para gerar -->
    <section v-if="!month && hasRecurring" class="max-w-xl">
      <h1 class="page-title">{{ monthName }} ainda não foi aberto</h1>
      <p class="mt-3 text-ink-2">
        <template v-if="preview.incomes.length + preview.expenses.length">
          Abrir com as contas fixas cria
          {{ plural(preview.incomes.length, 'entrada', 'entradas') }} e
          {{ plural(preview.expenses.length, 'conta a pagar', 'contas a pagar') }}. Os valores podem
          ser ajustados depois.
        </template>
        <template v-else>Nenhuma conta fixa vale para este mês.</template>
      </p>
      <div class="mt-6 flex flex-wrap gap-2">
        <button
          v-if="preview.incomes.length + preview.expenses.length"
          class="btn-primary h-9"
          @click="store.openMonth(key, true)"
        >
          Abrir com as contas fixas
        </button>
        <button class="btn-secondary h-9" @click="store.openMonth(key, false)">Abrir vazio</button>
      </div>
    </section>

    <!-- em branco (primeiro uso ou mês sem nenhum lançamento) -->
    <section v-else-if="!hasData" class="max-w-xl">
      <h1 class="page-title">{{ monthName }} ainda está em branco</h1>
      <p class="mt-3 text-ink-2">Três passos e o painel começa a responder quanto sobra.</p>
      <ol class="mt-6">
        <li class="step">
          <span class="step-n">1</span>
          <span class="flex-1">Cadastre sua renda</span>
          <span v-if="stepRendaDone" class="caption">Feito</span>
          <RouterLink v-else to="/contas-fixas?nova=entrada" class="btn-secondary"
            >Cadastrar</RouterLink
          >
        </li>
        <li class="step">
          <span class="step-n">2</span>
          <span class="flex-1">Contas que se repetem</span>
          <span v-if="stepFixasDone" class="caption">Feito</span>
          <RouterLink v-else to="/contas-fixas?nova=saida" class="btn-secondary"
            >Cadastrar</RouterLink
          >
        </li>
        <li class="step">
          <span class="step-n">3</span>
          <span class="flex-1">Primeiro gasto</span>
          <button class="btn-primary" :disabled="readonly" @click="lancar()">Lançar</button>
        </li>
      </ol>
      <p v-if="!month && hasRecurring === false" class="caption mt-6">
        Metas e "Para onde foi" só aparecem quando tiverem dados.
      </p>
    </section>

    <!-- painel -->
    <template v-else-if="totals && hl">
      <h1 class="headline">
        {{ hl.verbo }} <span class="tnum" :class="hl.positivo && 'accent'">{{ hl.valor }}</span>{{
          narrow ? '' : ` ${headlineTail}`
        }}
      </h1>
      <p class="headline-detail">{{ hl.detalhe }}</p>

      <dl class="stat-grid" aria-label="Resumo do mês">
        <StatCard
          v-for="c in cards"
          :key="c.label"
          :icon="c.icon"
          :label="c.label"
          :value="c.value"
          :sub="c.sub"
        />
      </dl>
      <p v-if="budget" class="caption mt-2">
        Orçamento: usado {{ money(totals.saidasPrevistas, { currency }) }} de
        {{ money(budget, { currency })
        }}<template v-if="totals.saidasPrevistas > budget">
          · passou {{ money(totals.saidasPrevistas - budget) }}</template
        >.
      </p>

      <div v-if="bar" class="mt-5">
        <div
          class="bar"
          :class="bar.over && 'bar-over'"
          role="img"
          :aria-label="
            bar.over
              ? 'As saídas e a reserva passaram da renda'
              : `Saídas ${bar.outPct}, reserva ${bar.savePct}, livre ${bar.freePct} da renda`
          "
        >
          <span class="bar-out" :style="{ width: `${bar.out}%` }" />
          <span v-if="bar.save" class="bar-save" :style="{ width: `${bar.save}%` }" />
          <span v-if="bar.free" class="bar-free" :style="{ width: `${bar.free}%` }" />
        </div>
        <div class="caption mt-1.5 flex justify-between gap-4">
          <span v-if="bar.over">
            As saídas e a reserva passaram da renda<template v-if="bar.outPct !== '—'">
              (saídas: {{ bar.outPct }} da renda)</template
            >.
          </span>
          <template v-else>
            <span>Saídas {{ bar.outPct }}</span>
            <span>Reserva {{ bar.savePct }} · Livre {{ bar.freePct }}</span>
          </template>
        </div>
      </div>

      <div class="columns">
        <!-- esquerda: saídas e entradas, com check de 1 clique -->
        <div class="flex min-w-0 flex-col gap-8">
          <template v-for="grp in saidaGroups" :key="grp.id">
            <Section
              v-if="grp.id === 'apagar' || grp.items.length"
              :title="grp.title"
              :count="grp.items.length"
              :total="money(grp.total)"
            >
              <p v-if="!grp.items.length" class="caption px-2 py-3">
                <template v-if="saidas.length">Tudo pago.</template>
                <template v-else>
                  Nenhuma saída.
                  <button v-if="!readonly" class="underline underline-offset-2" @click="lancar()">
                    Lançar gasto
                  </button>
                </template>
              </p>
              <ul v-else>
                <li
                  v-for="e in grp.items"
                  :key="e.id"
                  class="list-row check-row"
                  :class="e.status === 'pago' && 'is-done'"
                >
                  <CheckButton
                    :checked="e.status === 'pago'"
                    :disabled="readonly"
                    :label="
                      e.status === 'pago'
                        ? `Desmarcar ${labelText(e)} como pago`
                        : `Marcar ${labelText(e)} como pago`
                    "
                    @toggle="togglePaid(e)"
                  />
                  <span class="row-date" :title="e.dueDate ? 'Vencimento' : 'Lançado em'">{{
                    dayMonthLabel(e.dueDate ?? e.date)
                  }}</span>
                  <component
                    :is="readonly ? 'span' : 'button'"
                    :type="readonly ? undefined : 'button'"
                    class="row-main"
                    :title="readonly ? undefined : 'Editar'"
                    @click="readonly || edit('gasto', e.id)"
                  >
                    <span class="truncate"
                      >{{ label(e).main
                      }}<span v-if="label(e).extra" class="text-ink-2">
                        · {{ label(e).extra }}</span
                      ></span
                    >
                    <span v-if="e.status === 'pendente' && dueNote(e)" class="due-note">
                      · {{ dueNote(e) }}</span
                    >
                  </component>
                  <span>
                    <DateBadge
                      v-if="e.status === 'pago'"
                      :date="e.paidAt"
                      word="pago"
                      :subject="labelText(e)"
                      :editable="!readonly"
                      :pop="justMarked.has(e.id)"
                      @update="(d) => store.setPaidAt(key, e.id, d)"
                    />
                  </span>
                  <span v-if="!readonly" class="row-actions">
                    <button
                      class="icon-btn"
                      :aria-label="`Editar ${labelText(e)}`"
                      @click="edit('gasto', e.id)"
                    >
                      <PencilLine :size="16" :stroke-width="1.5" />
                    </button>
                    <button
                      class="icon-btn"
                      :aria-label="`Excluir ${labelText(e)}`"
                      @click="removeExpense(e)"
                    >
                      <Trash2 :size="16" :stroke-width="1.5" />
                    </button>
                  </span>
                  <span v-else />
                  <span class="num">{{ money(e.amountCents) }}</span>
                </li>
              </ul>
            </Section>
          </template>

          <Section
            title="Entradas"
            :count="entradas.length"
            :total="money(totals.entradasPrevistas)"
            :collapsible="narrow"
          >
            <p v-if="!entradas.length" class="caption px-2 py-3">
              Nenhuma entrada.
              <button
                v-if="!readonly"
                class="underline underline-offset-2"
                @click="lancar('entrada')"
              >
                Lançar entrada
              </button>
            </p>
            <ul v-else>
              <li
                v-for="i in entradas"
                :key="i.id"
                class="list-row check-row"
                :class="i.received && 'is-done'"
              >
                <CheckButton
                  :checked="i.received"
                  :disabled="readonly"
                  :label="
                    i.received
                      ? `Desmarcar ${i.description} como recebido`
                      : `Marcar ${i.description} como recebido`
                  "
                  @toggle="toggleReceived(i)"
                />
                <span class="row-date">{{ dayMonthLabel(i.date) }}</span>
                <component
                  :is="readonly ? 'span' : 'button'"
                  :type="readonly ? undefined : 'button'"
                  class="row-main"
                  :title="readonly ? undefined : 'Editar'"
                  @click="readonly || edit('entrada', i.id)"
                >
                  <span class="truncate">{{ i.description }}</span>
                </component>
                <span>
                  <DateBadge
                    v-if="i.received"
                    :date="i.receivedAt"
                    word="recebido"
                    :subject="i.description"
                    :editable="!readonly"
                    :pop="justMarked.has(i.id)"
                    @update="(d) => store.setReceivedAt(key, i.id, d)"
                  />
                </span>
                <span v-if="!readonly" class="row-actions">
                  <button
                    class="icon-btn"
                    :aria-label="`Editar ${i.description}`"
                    @click="edit('entrada', i.id)"
                  >
                    <PencilLine :size="16" :stroke-width="1.5" />
                  </button>
                  <button
                    class="icon-btn"
                    :aria-label="`Excluir ${i.description}`"
                    @click="removeIncome(i)"
                  >
                    <Trash2 :size="16" :stroke-width="1.5" />
                  </button>
                </span>
                <span v-else />
                <span class="num">{{ money(i.amountCents, { sign: true }) }}</span>
              </li>
            </ul>
            <button
              v-if="entradas.length && !readonly"
              class="btn-text mt-1"
              @click="lancar('entrada')"
            >
              + Entrada
            </button>
          </Section>

          <Section
            v-if="reserva.length"
            title="Reserva"
            :count="reserva.length"
            :total="money(totals.guardado, { sign: true })"
            :collapsible="narrow"
          >
            <ul>
              <li v-for="s in reserva" :key="s.id" class="list-row check-row">
                <span aria-hidden="true" />
                <span class="row-date">{{ dayMonthLabel(s.date) }}</span>
                <component
                  :is="readonly ? 'span' : 'button'"
                  :type="readonly ? undefined : 'button'"
                  class="row-main"
                  :title="readonly ? undefined : 'Editar'"
                  @click="readonly || edit('guardei', s.id)"
                >
                  <span class="truncate"
                    >{{ savingLabel(s.type, s.description).main
                    }}<span v-if="savingLabel(s.type, s.description).extra" class="text-ink-2">
                      · {{ savingLabel(s.type, s.description).extra }}</span
                    ></span
                  >
                </component>
                <span />
                <span v-if="!readonly" class="row-actions">
                  <button
                    class="icon-btn"
                    :aria-label="`Editar ${savingLabelText(s.type, s.description)}`"
                    @click="edit('guardei', s.id)"
                  >
                    <PencilLine :size="16" :stroke-width="1.5" />
                  </button>
                  <button
                    class="icon-btn"
                    :aria-label="`Excluir ${savingLabelText(s.type, s.description)}`"
                    @click="removeSaving(s)"
                  >
                    <Trash2 :size="16" :stroke-width="1.5" />
                  </button>
                </span>
                <span v-else />
                <span class="num">{{
                  money(s.type === 'deposito' ? s.amountCents : -s.amountCents, { sign: true })
                }}</span>
              </li>
            </ul>
            <button v-if="!readonly" class="btn-text mt-1" @click="lancar('guardei')">
              + Reserva
            </button>
          </Section>
          <p v-else-if="!readonly" class="caption -mt-4 px-2">
            Nada guardado.
            <button class="underline underline-offset-2" @click="lancar('guardei')">
              Lançar na reserva
            </button>
          </p>

          <Section
            v-if="porOutros.length"
            title="Pago por outras pessoas"
            :count="porOutros.length"
            :total="money(sum(porOutros))"
            collapsible
          >
            <p class="caption px-2 py-2">Aparece aqui, mas não entra nas suas saídas.</p>
            <ul>
              <li v-for="e in porOutros" :key="e.id" class="list-row check-row">
                <span aria-hidden="true" />
                <span class="row-date">{{ e.dueDate ? dayMonthLabel(e.dueDate) : '—' }}</span>
                <component
                  :is="readonly ? 'span' : 'button'"
                  :type="readonly ? undefined : 'button'"
                  class="row-main"
                  :title="readonly ? undefined : 'Editar'"
                  @click="readonly || edit('gasto', e.id)"
                >
                  <span class="truncate"
                    >{{ label(e).main
                    }}<span v-if="label(e).extra" class="text-ink-2"> · {{ label(e).extra }}</span
                    ><span class="text-ink-3">
                      · pago por {{ e.paidByName || 'outra pessoa' }}</span
                    ></span
                  >
                </component>
                <span />
                <span v-if="!readonly" class="row-actions">
                  <button
                    class="icon-btn"
                    :aria-label="`Editar ${labelText(e)}`"
                    @click="edit('gasto', e.id)"
                  >
                    <PencilLine :size="16" :stroke-width="1.5" />
                  </button>
                  <button
                    class="icon-btn"
                    :aria-label="`Excluir ${labelText(e)}`"
                    @click="removeExpense(e)"
                  >
                    <Trash2 :size="16" :stroke-width="1.5" />
                  </button>
                </span>
                <span v-else />
                <span class="num">{{ money(e.amountCents) }}</span>
              </li>
            </ul>
          </Section>
        </div>

        <!-- direita: contexto -->
        <div class="flex min-w-0 flex-col gap-8">
          <Section
            v-if="goals.length"
            :title="`Metas de ${monthName.toLowerCase()}`"
            :count="narrow ? goals.length : undefined"
            :collapsible="narrow"
          >
            <template v-if="!narrow" #aside>
              <RouterLink to="/metas" class="btn-secondary h-7 px-2">+ Meta</RouterLink>
            </template>
            <ul>
              <li
                v-for="g in goals"
                :key="g.check.goalId"
                class="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-line px-2 py-3"
              >
                <div class="min-w-40 flex-1">
                  <div class="break-words">
                    {{ g.goal!.title
                    }}<span v-if="g.goal!.archived" class="caption ml-2">arquivada</span>
                  </div>
                  <div class="caption">
                    {{
                      g.goal!.deadline
                        ? `prazo ${dayMonthLabel(g.goal!.deadline)}/${g.goal!.deadline.slice(0, 4)}`
                        : 'sem prazo'
                    }}
                  </div>
                </div>
                <Seg
                  :model-value="g.check.status"
                  :options="GOAL_STATUS"
                  :label="`Andamento de ${g.goal!.title}`"
                  :disabled="readonly"
                  allow-empty
                  empty-value="sem_avanco"
                  @update:model-value="(v) => setGoal(g.check.goalId, v)"
                />
              </li>
            </ul>
          </Section>

          <Section
            v-if="categories.top.length"
            title="Para onde foi"
            :collapsible="narrow"
            :summary="
              categories.top[0]
                ? `${categories.top[0].name} ${pct(categories.top[0].cents, categories.total)}`
                : ''
            "
          >
            <ul class="pt-2">
              <li v-for="c in categories.top" :key="c.categoryId" class="px-2 py-2">
                <div class="flex items-baseline gap-2">
                  <span class="min-w-0 flex-1 truncate">{{ c.name }}</span>
                  <span class="num">{{ money(c.cents) }}</span>
                  <span class="num caption w-9">{{ pct(c.cents, categories.total) }}</span>
                </div>
                <div class="mt-1.5 h-1 rounded-full bg-line" aria-hidden="true">
                  <div
                    class="h-1 rounded-full bg-bar-out"
                    :style="{ width: `max(${c.share * 100}%, 2px)` }"
                  />
                </div>
              </li>
            </ul>
            <p v-if="categories.rest" class="caption px-2 pt-1">
              Outras {{ plural(categories.rest, 'categoria', 'categorias') }} ·
              {{ money(categories.restCents) }}
            </p>
          </Section>
        </div>
      </div>

      <p class="caption mt-10">
        {{
          plural(
            month!.expenses.length + month!.incomes.length + month!.savings.length,
            'lançamento',
            'lançamentos'
          )
        }}
        em {{ monthLabel(key) }} ·
        <RouterLink :to="`/relatorio/${key}`" class="underline underline-offset-2"
          >ver relatório do mês</RouterLink
        >
        <template v-if="aPagar.length">
          · {{ aPagar.length }} {{ pluralWord(aPagar.length, 'conta', 'contas') }} a pagar</template
        >
      </p>
    </template>
  </div>
</template>

<style scoped>
.page {
  padding: 28px 48px 48px;
}
@media (max-width: 759px) {
  .page {
    padding: 16px 16px 40px;
  }
}
.headline {
  font-size: var(--fs-display);
  font-weight: 700;
  letter-spacing: -0.02em;
  line-height: 1.1;
}
@media (max-width: 759px) {
  .headline {
    font-size: 30px;
  }
}
.headline-detail {
  margin-top: 8px;
  font-size: 15px;
  color: var(--text-2);
}
.bar {
  display: flex;
  height: 8px;
  border-radius: 999px;
  overflow: hidden;
  background: var(--line);
  gap: 2px;
}
.bar > span {
  display: block;
  height: 100%;
}
.bar-out {
  background: var(--bar-out);
}
.bar-save {
  background: var(--bar-save);
}
.bar-free {
  background: var(--accent);
}
.bar-over {
  outline: 1px dashed var(--text-2);
  outline-offset: 2px;
}
.columns {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 40px;
  margin-top: 36px;
}
@media (min-width: 1120px) {
  .columns {
    grid-template-columns: minmax(0, 1.6fr) minmax(300px, 1fr);
    gap: 48px;
  }
}
.row-date {
  color: var(--text-3);
  font-size: var(--fs-small);
  font-variant-numeric: tabular-nums;
}
.stat-grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 12px;
  margin: 24px 0 0;
}
@media (max-width: 1023px) {
  .stat-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 10px;
  }
}
/* linha com check: [check] [data] [descrição] [selo] [ações] [valor] */
.check-row {
  grid-template-columns: 24px 44px minmax(0, 1fr) auto auto auto;
  gap: 10px;
  min-height: 44px;
}
@media (max-width: 759px) {
  .check-row {
    grid-template-columns: 24px 38px minmax(0, 1fr) auto auto auto;
    gap: 8px;
  }
}
.row-main {
  display: flex;
  align-items: baseline;
  min-width: 0;
  padding: 6px 0;
  border: 0;
  background: transparent;
  color: inherit;
  text-align: left;
}
button.row-main:hover > .truncate {
  text-decoration: underline;
  text-decoration-color: var(--text-3);
  text-underline-offset: 3px;
}
.is-done .row-main {
  color: var(--text-2);
}
.due-note {
  flex-shrink: 0;
  white-space: pre;
  font-weight: 600;
  color: var(--text-2);
}
.step {
  display: flex;
  align-items: center;
  gap: 16px;
  min-height: 56px;
  border-bottom: 1px solid var(--line);
}
.step-n {
  width: 16px;
  color: var(--text-3);
  font-variant-numeric: tabular-nums;
}
</style>
