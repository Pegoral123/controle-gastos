<script setup lang="ts">
// Histórico: a tabela vem primeiro. O gráfico (sobra por mês) só aparece com 2+ meses com dados,
// e só mostra meses com dados: nada de meses futuros ou vazios desenhados como zero.
import { computed, ref } from 'vue'
import { useRouter } from 'vue-router'
import { monthHasData, monthTotals } from '@shared/calc'
import { monthLabel, monthShortLabel } from '@shared/dates'
import { CURRENCIES, type Currency } from '@shared/money'
import { useDb } from '@/stores/db'
import { money, plural } from '@/format'
import Seg from '@/components/Seg.vue'

const store = useDb()
const router = useRouter()

// meses com dados (pelo menos um lançamento)
const withData = computed(() =>
  store.monthKeysSorted.filter((k) => {
    const m = store.month(k)
    return m ? monthHasData(m) : false
  })
)

// moedas não se somam: uma por vez
const used = computed(() => {
  const out: Array<{ currency: Currency; first: string; last: string }> = []
  for (const k of withData.value) {
    const c = store.currencyOf(k)
    const hit = out.find((x) => x.currency === c)
    if (hit) hit.last = k
    else out.push({ currency: c, first: k, last: k })
  }
  return out
})
const picked = ref<Currency | null>(null)
const currency = computed<Currency>(() => {
  if (picked.value && used.value.some((u) => u.currency === picked.value)) return picked.value
  return withData.value.length ? store.currencyOf(withData.value.at(-1)!) : 'BRL'
})
const currencyOptions = computed(() =>
  used.value.map((u) => ({
    value: u.currency,
    label: `${CURRENCIES[u.currency].symbol} ${monthShortLabel(u.first)}${u.first === u.last ? '' : `–${monthShortLabel(u.last)}`}`
  }))
)

const rows = computed(() =>
  withData.value
    .filter((k) => store.currencyOf(k) === currency.value)
    .map((k) => ({ key: k, t: monthTotals(store.month(k)!), closed: !!store.month(k)?.closed }))
)
const recentFirst = computed(() => [...rows.value].reverse())
const totals = computed(() => {
  const sum = (f: (r: (typeof rows.value)[number]) => number): number =>
    rows.value.reduce((a, r) => a + f(r), 0)
  return {
    entrou: sum((r) => r.t.entradasPrevistas),
    saiu: sum((r) => r.t.saidasPrevistas),
    guardou: sum((r) => r.t.guardado),
    sobrou: sum((r) => r.t.sobraPrevista)
  }
})
const media = computed(() =>
  rows.value.length ? Math.round(totals.value.sobrou / rows.value.length) : 0
)

// gráfico: sobra por mês (até 12 meses mais recentes com dados)
const chart = computed(() => {
  const list = rows.value.slice(-12)
  const max = Math.max(1, ...list.map((r) => Math.abs(r.t.sobraPrevista)))
  const hasNeg = list.some((r) => r.t.sobraPrevista < 0)
  return {
    hasNeg,
    bars: list.map((r) => ({
      key: r.key,
      value: r.t.sobraPrevista,
      // até 85% da altura: sobra espaço para o valor escrito acima da barra
      h: (Math.abs(r.t.sobraPrevista) / max) * 85
    }))
  }
})
</script>

<template>
  <div class="page">
    <div class="flex flex-wrap items-center gap-3">
      <h1 class="page-title">Histórico</h1>
      <Seg
        v-if="used.length > 1"
        class="ml-auto"
        :model-value="currency"
        label="Moeda"
        :options="currencyOptions"
        @update:model-value="(v) => (picked = v)"
      />
    </div>

    <p v-if="!rows.length" class="mt-6 text-ink-2">
      Ainda não há meses com lançamentos. Assim que houver, a tabela aparece aqui.
    </p>

    <template v-else>
      <p class="mt-4 text-[17px]">
        Sobra média: <strong class="tnum">{{ money(media, { currency }) }}</strong><template
          v-if="media < 0"
        >
          (negativa)</template
        >
        <span class="text-ink-2">
          · média de {{ plural(rows.length, 'mês', 'meses') }} com dados</span
        >
      </p>
      <p v-if="used.length > 1" class="caption mt-1">
        Mostrando os meses em {{ CURRENCIES[currency].name.toLowerCase() }}. Moedas diferentes não
        são somadas, porque o app não converte valores.
      </p>

      <div class="mt-8 overflow-x-auto">
        <table class="data-table">
          <thead>
            <tr>
              <th scope="col">Mês</th>
              <th scope="col" class="num">Entrou ({{ CURRENCIES[currency].symbol }})</th>
              <th scope="col" class="num">Saiu</th>
              <th scope="col" class="num">Guardou</th>
              <th scope="col" class="num">Sobrou</th>
            </tr>
          </thead>
          <tbody>
            <tr
              v-for="r in recentFirst"
              :key="r.key"
              class="hist-row"
              tabindex="0"
              @click="router.push(`/mes/${r.key}`)"
              @keydown.enter="router.push(`/mes/${r.key}`)"
            >
              <td>
                {{ monthLabel(r.key) }}<span v-if="r.closed" class="caption"> · fechado</span>
              </td>
              <td class="num">{{ money(r.t.entradasPrevistas) }}</td>
              <td class="num">{{ money(r.t.saidasPrevistas) }}</td>
              <td class="num">{{ money(r.t.guardado) }}</td>
              <td class="num font-semibold">
                {{ money(r.t.sobraPrevista)
                }}<span v-if="r.t.sobraPrevista < 0" class="caption font-normal"> (negativo)</span>
              </td>
            </tr>
          </tbody>
          <tfoot>
            <tr>
              <td>Total · {{ plural(rows.length, 'mês', 'meses') }}</td>
              <td class="num">{{ money(totals.entrou) }}</td>
              <td class="num">{{ money(totals.saiu) }}</td>
              <td class="num">{{ money(totals.guardou) }}</td>
              <td class="num">{{ money(totals.sobrou) }}</td>
            </tr>
          </tfoot>
        </table>
      </div>

      <section v-if="rows.length >= 2" class="mt-12">
        <h2 class="section-title border-b border-line-strong px-2 pb-2.5">Sobra por mês</h2>
        <div
          class="chart"
          role="img"
          :aria-label="`Sobra por mês: ${chart.bars.map((b) => `${monthShortLabel(b.key)} ${money(b.value)}`).join(', ')}`"
        >
          <div v-for="b in chart.bars" :key="b.key" class="chart-col">
            <div class="chart-pos">
              <span v-if="b.value >= 0" class="chart-val">{{ money(b.value) }}</span>
              <span v-if="b.value > 0" class="chart-bar" :style="{ height: `${b.h}%` }" />
            </div>
            <div v-if="chart.hasNeg" class="chart-neg">
              <span v-if="b.value < 0" class="chart-bar" :style="{ height: `${b.h}%` }" />
              <span v-if="b.value < 0" class="chart-val">{{ money(b.value) }}</span>
            </div>
            <span class="caption mt-2 text-center">{{ monthShortLabel(b.key) }}</span>
          </div>
        </div>
        <p class="caption mt-2 px-2">
          Só meses com lançamentos. Valores negativos ficam abaixo da linha.
        </p>
      </section>
    </template>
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
.hist-row {
  cursor: pointer;
}
.hist-row:hover,
.hist-row:focus-visible {
  background: var(--surface);
}
.chart {
  display: flex;
  gap: 8px;
  align-items: stretch;
  margin-top: 16px;
  padding: 0 8px;
}
.chart-col {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
}
.chart-pos {
  height: 140px;
  display: flex;
  flex-direction: column;
  justify-content: flex-end;
  align-items: center;
  border-bottom: 1px solid var(--line-strong);
}
.chart-neg {
  height: 70px;
  display: flex;
  flex-direction: column;
  justify-content: flex-start;
  align-items: center;
}
.chart-bar {
  display: block;
  width: min(36px, 70%);
  background: var(--bar-out);
  border-radius: 3px 3px 0 0;
}
.chart-neg .chart-bar {
  border-radius: 0 0 3px 3px;
  max-height: 100%;
}
.chart-val {
  margin: 4px 0;
  font-size: 11px;
  color: var(--text-2);
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}
</style>
