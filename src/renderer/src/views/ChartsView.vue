<script setup lang="ts">
// Gráficos: comparação de gastos. Primeiro a frase com a resposta; depois "por categoria"
// (mês × base), "gastos por mês" (fixas e variáveis) e uma categoria mês a mês.
// Uma base só na tela inteira ("Comparar com"), para a frase, a lista e os gráficos baterem.
// Só cinza: a cor de destaque não entra em gráfico. Cada gráfico tem a tabela equivalente.
import { computed, nextTick, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { totalsByCategory } from '@shared/calc'
import {
  categorySeries,
  chartWindow,
  compareCategories,
  monthSpend,
  monthsWithData,
  resolveReference,
  type BaselineMode
} from '@shared/charts'
import {
  currentMonthKey,
  MONTH_NAMES,
  MONTH_SHORT,
  monthLabel,
  monthShortLabel,
  splitKey
} from '@shared/dates'
import { CURRENCIES, type Currency } from '@shared/money'
import { useDb } from '@/stores/db'
import { useNarrow } from '@/composables/narrow'
import { money } from '@/format'
import Seg from '@/components/Seg.vue'
import ColumnChart, { type ColumnReadout } from '@/components/ColumnChart.vue'
import CategoryCompare from '@/components/CategoryCompare.vue'

const route = useRoute()
const router = useRouter()
const store = useDb()
const narrow = useNarrow()

// ---------- mês de referência ----------
const wanted = computed(() =>
  typeof route.params.key === 'string' ? route.params.key : currentMonthKey()
)
const keys = computed(() => (store.db ? monthsWithData(store.db) : []))
const keysDesc = computed(() => [...keys.value].reverse())
const refKey = computed(() => (store.db ? resolveReference(store.db, wanted.value) : null))
const currency = computed<Currency>(() => store.currencyOf(refKey.value ?? wanted.value))
const currencies = computed(() => [...new Set(keys.value.map((k) => store.currencyOf(k)))])
const tempo = computed(() => {
  const k = refKey.value ?? ''
  const now = currentMonthKey()
  return k < now ? 'passado' : k > now ? 'futuro' : 'atual'
})

function pickMonth(k: string): void {
  if (k && k !== refKey.value) void router.replace(`/graficos/${k}`)
}

// ---------- filtros ----------
const mode = ref<BaselineMode>('media3')
const modeOptions: Array<{ value: BaselineMode; label: string }> = [
  { value: 'media3', label: 'Média de 3 meses' },
  { value: 'anterior', label: 'Mês anterior' }
]
type Period = '6' | '12' | 'tudo'
const period = ref<Period>(narrow.value ? '6' : '12')
const periodOptions: Array<{ value: Period; label: string }> = [
  { value: '6', label: '6 meses' },
  { value: '12', label: '12 meses' },
  { value: 'tudo', label: 'Tudo' }
]
const limit = computed(() => (period.value === 'tudo' ? null : Number(period.value)))

// mês escolhido antes do período mostrado: passa para "Tudo", para ele aparecer nos gráficos
watch(
  refKey,
  (k) => {
    const n = limit.value
    if (!k || !n) return
    const same = keys.value.filter((x) => store.currencyOf(x) === store.currencyOf(k))
    if (same.indexOf(k) < same.length - n) period.value = 'tudo'
  },
  { immediate: true }
)

const win = computed(() =>
  store.db && refKey.value ? chartWindow(store.db, refKey.value, limit.value) : []
)
const cmp = computed(() =>
  store.db && refKey.value ? compareCategories(store.db, refKey.value, mode.value) : null
)
const hasBase = computed(() => !!cmp.value?.baseKeys.length)

// ---------- textos ----------
const catName = (id: string): string => store.categoryById.get(id)?.name ?? 'Sem categoria'
const fullName = (k: string): string => MONTH_NAMES[splitKey(k).month - 1]!.toLowerCase()
const shortName = (k: string): string => MONTH_SHORT[splitKey(k).month - 1]!.toLowerCase()
const joinPt = (xs: string[]): string =>
  xs.length <= 1 ? (xs[0] ?? '') : `${xs.slice(0, -1).join(', ')} e ${xs.at(-1)}`
/** valor com símbolo; o espaço depois do símbolo não quebra linha ("R$" nunca fica sozinho) */
const cash = (cents: number, sign = false): string =>
  money(cents, { currency: currency.value, sign }).replace(' ', ' ')

const baseKeys = computed(() => cmp.value?.baseKeys ?? [])
/** "em outubro" / "a média de agosto, setembro e outubro" */
const baseRef = computed(() =>
  baseKeys.value.length === 1
    ? `em ${fullName(baseKeys.value[0]!)}`
    : `a média de ${joinPt(baseKeys.value.map(fullName))}`
)
/** legenda curta: "outubro" / "média de ago, set e out" */
const baseLegend = computed(() =>
  baseKeys.value.length === 1
    ? fullName(baseKeys.value[0]!)
    : `média de ${joinPt(baseKeys.value.map(shortName))}`
)
const baseHeader = computed(() =>
  baseKeys.value.length === 1 ? monthShortLabel(baseKeys.value[0]!) : 'Média'
)

const headline = computed(() => {
  const c = cmp.value
  const k = refKey.value
  if (!c || !k) return null
  const start = `Em ${fullName(k)}, seus gastos ${tempo.value === 'passado' ? 'somaram' : 'somam'}`
  let tail = '.'
  if (c.baseKeys.length) {
    if (c.totalDelta === null) {
      tail = `. Não houve gastos em ${joinPt(c.baseKeys.map(fullName))} para comparar.`
    } else {
      const p = Math.round(Math.abs(c.totalDelta) * 100)
      const base = `${baseRef.value} (${cash(c.baselineTotal)})`
      tail =
        p === 0
          ? `, praticamente o mesmo que ${base}.`
          : `, ${p}% a ${c.totalDelta > 0 ? 'mais' : 'menos'} que ${base}.`
    }
  }
  return { start, total: cash(c.currentTotal), tail }
})

const movers = computed(() => {
  const c = cmp.value
  if (!c?.baseKeys.length) return ''
  const out: string[] = []
  if (c.up) out.push(`O que mais subiu: ${catName(c.up.categoryId)}, ${cash(c.up.diff, true)}.`)
  if (c.down) {
    out.push(`O que mais caiu: ${catName(c.down.categoryId)}, ${cash(c.down.diff, true)}.`)
  }
  return out.join(' ')
})

const notes = computed(() => {
  const k = refKey.value
  if (!k) return []
  const out: string[] = []
  if (k !== wanted.value) {
    out.push(`${monthLabel(wanted.value)} não tem lançamentos; mostrando ${monthLabel(k)}.`)
  }
  if (tempo.value === 'atual') {
    out.push(`${MONTH_NAMES[splitKey(k).month - 1]} ainda está em andamento: o total pode mudar.`)
  } else if (tempo.value === 'futuro') {
    out.push('Mês futuro: só entram os gastos já lançados.')
  }
  if (!hasBase.value) {
    const otherBefore = keys.value.some((x) => x < k && store.currencyOf(x) !== currency.value)
    out.push(
      otherBefore
        ? 'Os meses anteriores estão em outra moeda: sem comparação, porque o app não converte valores.'
        : 'Ainda não há mês anterior com lançamentos para comparar.'
    )
  }
  return out
})

// ---------- por categoria ----------
const compareRows = computed(() =>
  (cmp.value?.rows ?? []).map((r) => ({ ...r, id: r.categoryId, name: catName(r.categoryId) }))
)
const compareTotal = computed(() => {
  const c = cmp.value
  return {
    current: c?.currentTotal ?? 0,
    baseline: c?.baselineTotal ?? 0,
    diff: (c?.currentTotal ?? 0) - (c?.baselineTotal ?? 0),
    delta: c?.totalDelta ?? null
  }
})

// ---------- gastos por mês ----------
const spend = computed(() => (store.db ? win.value.map((k) => monthSpend(store.db!, k)) : []))
const spendBars = computed(() =>
  spend.value.map((s) => ({ key: s.key, parts: [s.fixas, s.variaveis] }))
)
const PART_CLASSES = ['bg-bar-out', 'bg-bar-save']
const spendSeries = [
  { label: 'Fixas', cls: 'bg-bar-out' },
  { label: 'Variáveis', cls: 'bg-bar-save' }
]
const spendBaseline = computed(() =>
  hasBase.value ? { value: cmp.value!.baselineTotal, from: baseKeys.value[0]! } : null
)
function describeSpend(k: string): ColumnReadout {
  const s = spend.value.find((x) => x.key === k)
  if (!s) return { value: '', detail: '' }
  return {
    value: cash(s.total),
    detail: ` · fixas ${money(s.fixas)} · variáveis ${money(s.variaveis)}`
  }
}

// ---------- uma categoria mês a mês ----------
const picked = ref<string | null>(null)
const catOptions = computed(() => {
  const totals = new Map<string, number>()
  for (const k of win.value) {
    for (const t of totalsByCategory(store.month(k)!)) {
      totals.set(t.categoryId, (totals.get(t.categoryId) ?? 0) + t.cents)
    }
  }
  return [...totals.entries()]
    .sort((a, b) => b[1] - a[1])
    .map(([id]) => ({ id, name: catName(id) }))
})
const catId = computed(() => {
  const ids = catOptions.value.map((o) => o.id)
  if (picked.value && ids.includes(picked.value)) return picked.value
  // padrão: a categoria que mais mudou em relação à base (para cima ou para baixo);
  // sem base, a maior do mês
  const moved = [...(cmp.value?.rows ?? [])]
    .filter((r) => r.diff !== 0 && ids.includes(r.categoryId))
    .sort((a, b) => Math.abs(b.diff) - Math.abs(a.diff))[0]
  if (hasBase.value && moved) return moved.categoryId
  return (
    cmp.value?.rows.find((r) => r.current > 0 && ids.includes(r.categoryId))?.categoryId ??
    ids[0] ??
    null
  )
})
const catData = computed(() =>
  store.db && catId.value ? categorySeries(store.db, win.value, catId.value) : []
)
const catBars = computed(() => catData.value.map((x) => ({ key: x.key, parts: [x.value] })))
const catBaseline = computed(() => {
  if (!hasBase.value || !catId.value) return null
  const row = cmp.value!.rows.find((r) => r.categoryId === catId.value)
  return { value: row?.baseline ?? 0, from: baseKeys.value[0]! }
})
function describeCat(k: string): ColumnReadout {
  const v = catData.value.find((x) => x.key === k)?.value ?? 0
  return { value: cash(v), detail: v === 0 ? ' · nada nessa categoria' : '' }
}

const catSection = ref<HTMLElement | null>(null)
const catSelect = ref<HTMLSelectElement | null>(null)
async function showCategory(id: string): Promise<void> {
  picked.value = id
  await nextTick()
  catSection.value?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  catSelect.value?.focus({ preventScroll: true })
}

const enoughForMonthly = computed(() => win.value.length >= 2)
</script>

<template>
  <div class="page">
    <h1 class="page-title">Gráficos</h1>

    <p v-if="!refKey" class="mt-6 text-ink-2">
      Ainda não há meses com lançamentos. Assim que houver, a comparação aparece aqui.
    </p>

    <template v-else>
      <!-- filtros: valem para a tela toda -->
      <div class="mt-6 flex flex-wrap items-end gap-x-6 gap-y-4">
        <div>
          <label class="label" for="g-mes">Mês</label>
          <select
            id="g-mes"
            class="field h-8 w-48"
            :value="refKey"
            @change="pickMonth(($event.target as HTMLSelectElement).value)"
          >
            <template v-if="currencies.length > 1">
              <optgroup
                v-for="c in currencies"
                :key="c"
                :label="`${CURRENCIES[c].name} (${CURRENCIES[c].symbol})`"
              >
                <option
                  v-for="k in keysDesc.filter((x) => store.currencyOf(x) === c)"
                  :key="k"
                  :value="k"
                >
                  {{ monthLabel(k) }}
                </option>
              </optgroup>
            </template>
            <template v-else>
              <option v-for="k in keysDesc" :key="k" :value="k">{{ monthLabel(k) }}</option>
            </template>
          </select>
        </div>
        <div>
          <span class="label">Comparar com</span>
          <Seg v-model="mode" label="Comparar com" :options="modeOptions" />
        </div>
        <div>
          <span class="label">Período dos gráficos</span>
          <Seg v-model="period" label="Período dos gráficos mês a mês" :options="periodOptions" />
        </div>
      </div>

      <!-- a resposta -->
      <div class="mt-8">
        <p v-if="headline" class="text-[17px] leading-relaxed">
          {{ headline.start }} <strong class="whitespace-nowrap">{{ headline.total }}</strong>{{
            headline.tail
          }}
        </p>
        <p v-if="movers" class="mt-1 text-ink-2">{{ movers }}</p>
        <p v-for="n in notes" :key="n" class="caption mt-1">{{ n }}</p>
      </div>

      <section class="mt-10">
        <h2 class="section-title border-b border-line-strong px-2 pb-2.5">Por categoria</h2>
        <CategoryCompare
          v-if="compareRows.length"
          :rows="compareRows"
          :total="compareTotal"
          :has-base="hasBase"
          :current-label="monthShortLabel(refKey)"
          :base-label="baseHeader"
          :base-legend="baseLegend"
          :base-word="baseKeys.length === 1 ? fullName(baseKeys[0]!) : 'média'"
          :symbol="CURRENCIES[currency].symbol"
          :can-show="enoughForMonthly && catOptions.length > 0"
          @show="showCategory"
        />
        <p v-else class="caption px-2 pt-3">
          Nenhum gasto seu em {{ fullName(refKey) }}. Só entradas e reserva foram lançadas.
        </p>
      </section>

      <template v-if="enoughForMonthly">
        <section class="mt-12">
          <h2 class="section-title border-b border-line-strong px-2 pb-2.5">Gastos por mês</h2>
          <div class="pt-4">
            <ColumnChart
              :bars="spendBars"
              :selected="refKey"
              label="Gastos por mês. Escolha um mês para comparar."
              :part-classes="PART_CLASSES"
              :series="spendSeries"
              :baseline="spendBaseline"
              :baseline-label="hasBase ? `Base: ${baseLegend}` : ''"
              :describe="describeSpend"
              :narrow="narrow"
              @select="pickMonth"
            />
          </div>
          <details class="chart-table">
            <summary class="btn-text">Ver em tabela</summary>
            <div class="overflow-x-auto">
              <table class="data-table">
                <thead>
                  <tr>
                    <th scope="col">Mês</th>
                    <th scope="col" class="num">Fixas ({{ CURRENCIES[currency].symbol }})</th>
                    <th scope="col" class="num">Variáveis</th>
                    <th scope="col" class="num">Total</th>
                  </tr>
                </thead>
                <tbody>
                  <tr
                    v-for="s in [...spend].reverse()"
                    :key="s.key"
                    :class="s.key === refKey && 'font-semibold'"
                  >
                    <td>{{ monthLabel(s.key) }}</td>
                    <td class="num">{{ money(s.fixas) }}</td>
                    <td class="num">{{ money(s.variaveis) }}</td>
                    <td class="num">{{ money(s.total) }}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </details>
        </section>

        <section v-if="catId" ref="catSection" class="mt-12 scroll-mt-4">
          <div
            class="flex flex-wrap items-end justify-between gap-3 border-b border-line-strong px-2 pb-2.5"
          >
            <h2 class="section-title">Uma categoria mês a mês</h2>
            <div class="flex items-center gap-2">
              <label class="caption" for="g-cat">Categoria</label>
              <select
                id="g-cat"
                ref="catSelect"
                class="field h-8 w-44"
                :value="catId"
                @change="picked = ($event.target as HTMLSelectElement).value"
              >
                <option v-for="o in catOptions" :key="o.id" :value="o.id">{{ o.name }}</option>
              </select>
            </div>
          </div>
          <div class="pt-4">
            <ColumnChart
              :bars="catBars"
              :selected="refKey"
              :label="`${catName(catId)} por mês. Escolha um mês para comparar.`"
              :part-classes="['bg-bar-out']"
              :baseline="catBaseline"
              :baseline-label="hasBase ? `Base: ${baseLegend}` : ''"
              :describe="describeCat"
              :narrow="narrow"
              @select="pickMonth"
            />
          </div>
          <details class="chart-table">
            <summary class="btn-text">Ver em tabela</summary>
            <div class="overflow-x-auto">
              <table class="data-table">
                <thead>
                  <tr>
                    <th scope="col">Mês</th>
                    <th scope="col" class="num">
                      {{ catName(catId) }} ({{ CURRENCIES[currency].symbol }})
                    </th>
                  </tr>
                </thead>
                <tbody>
                  <tr
                    v-for="x in [...catData].reverse()"
                    :key="x.key"
                    :class="x.key === refKey && 'font-semibold'"
                  >
                    <td>{{ monthLabel(x.key) }}</td>
                    <td class="num">{{ money(x.value) }}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </details>
        </section>
      </template>
      <p v-else class="caption mt-10 px-2">
        Os gráficos mês a mês aparecem a partir de 2 meses com lançamentos<template
          v-if="currencies.length > 1"
        >
          em {{ CURRENCIES[currency].name.toLowerCase() }}</template
        >.
      </p>

      <p class="caption mt-12 px-2">
        Gastos = o que você paga, pago ou a pagar. O que outra pessoa pagou fica de fora. Fixas e
        variáveis seguem o tipo de cada categoria em Configurações. Só entram meses com
        lançamentos<template v-if="currencies.length > 1"
          >, e só os meses em {{ CURRENCIES[currency].name.toLowerCase() }}, porque moedas
          diferentes não são somadas</template
        >. Clique num mês do gráfico (ou use as setas) para compará-lo.
      </p>
    </template>
  </div>
</template>

<style scoped>
.page {
  max-width: 920px;
  padding: 28px 48px 64px;
}
@media (max-width: 759px) {
  .page {
    padding: 16px 16px 40px;
  }
}
.chart-table {
  margin-top: 8px;
}
.chart-table > summary {
  display: inline-flex;
  list-style: none;
}
.chart-table > summary::-webkit-details-marker {
  display: none;
}
.chart-table > summary::after {
  content: '▸';
  font-size: 10px;
  margin-left: 2px;
}
.chart-table[open] > summary::after {
  content: '▾';
}
</style>
