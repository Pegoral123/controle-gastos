<script setup lang="ts">
// Fatura do cartão: lê o CSV do banco, separa compras do mês, parceladas e ajustes, e lança o
// total direto no gasto do cartão do mês. As linhas não são salvas, só o total.
import { computed, ref } from 'vue'
import { FileUp, Layers, Percent, ReceiptText, ShoppingBag } from 'lucide-vue-next'
import { BANK_NAMES, type Bank, type InvoiceLine } from '@shared/invoice'
import { dayMonthLabel, fullDateLabel, monthLabel } from '@shared/dates'
import { expenseLabelText } from '@shared/labels'
import { isWebPreview } from '@/api'
import { demoInvoiceCsv } from '@/api/demo'
import { useDb } from '@/stores/db'
import { useInvoice } from '@/stores/invoice'
import { money, plural } from '@/format'
import Section from '@/components/Section.vue'
import Seg from '@/components/Seg.vue'
import StatCard from '@/components/StatCard.vue'

const store = useDb()
const inv = useInvoice()
const dragging = ref(false)

async function readFile(f: File): Promise<void> {
  const buf = await f.arrayBuffer()
  let text: string
  try {
    text = new TextDecoder('utf-8', { fatal: true }).decode(buf)
  } catch {
    // arquivos salvos no Excel em português costumam vir em Windows-1252
    text = new TextDecoder('windows-1252').decode(buf)
  }
  inv.load(text, f.name)
}
function onPick(e: Event): void {
  const el = e.target as HTMLInputElement
  const f = el.files?.[0]
  if (f) void readFile(f)
  el.value = ''
}
function onDrop(e: DragEvent): void {
  dragging.value = false
  const f = e.dataTransfer?.files?.[0]
  if (f) void readFile(f)
}
function useSample(): void {
  const { text, name } = demoInvoiceCsv()
  inv.load(text, name)
}

const currency = computed(() => (inv.invoice ? store.currencyOf(inv.invoice.monthKey) : 'BRL'))
const target = computed(() => {
  const a = inv.applied
  return a ? (store.month(a.monthKey)?.expenses.find((e) => e.id === a.expenseId) ?? null) : null
})
const targetText = computed(() =>
  target.value
    ? expenseLabelText(
        store.categoryById.get(target.value.categoryId)?.name,
        target.value.description
      )
    : ''
)
const cards = computed(() => {
  const s = inv.summary
  if (!s) return []
  const c = { currency: currency.value }
  return [
    {
      label: 'Total da fatura',
      icon: ReceiptText,
      value: money(s.total, c),
      sub: inv.invoice?.dueDate ? `Vence ${fullDateLabel(inv.invoice.dueDate)}` : 'Sem vencimento'
    },
    {
      label: 'Compras do mês',
      icon: ShoppingBag,
      value: money(s.compras.cents, c),
      sub: plural(s.compras.lines.length, 'compra à vista', 'compras à vista')
    },
    {
      label: 'Parceladas',
      icon: Layers,
      value: money(s.parcelas.cents, c),
      sub: s.parcelas.remaining
        ? `Faltam ${money(s.parcelas.remaining, c)} nas próximas`
        : plural(s.parcelas.lines.length, 'parcela', 'parcelas')
    },
    {
      label: 'IOF e estornos',
      icon: Percent,
      value: money(s.ajustes.cents, c),
      sub: plural(s.ajustes.lines.length, 'lançamento', 'lançamentos')
    }
  ]
})
const banks: Array<{ value: Bank; label: string }> = [
  { value: 'nubank', label: 'Nubank' },
  { value: 'itau', label: 'Itaú' }
]
function onMonth(e: Event): void {
  const v = (e.target as HTMLInputElement).value
  if (v && v !== inv.invoice?.monthKey) inv.change({ monthKey: v })
}
function parcela(l: InvoiceLine): string {
  const i = l.installment
  if (!i) return ''
  const left = i.of - i.n
  return left ? `${i.n} de ${i.of} · faltam ${left}` : `${i.n} de ${i.of} · última`
}
</script>

<template>
  <div class="page">
    <h1 class="page-title">Fatura do cartão</h1>
    <p class="mt-2 max-w-2xl text-ink-2">
      Escolha o CSV da fatura do Nubank ou do Itaú. As compras aparecem separadas aqui e o total vai
      direto para o gasto do cartão no mês.
    </p>

    <label
      class="drop mt-6"
      :class="dragging && 'drop-on'"
      @dragover.prevent="dragging = true"
      @dragleave="dragging = false"
      @drop.prevent="onDrop"
    >
      <FileUp :size="20" :stroke-width="1.5" aria-hidden="true" />
      <span>
        <span class="font-semibold text-ink">{{
          inv.invoice ? 'Escolher outro arquivo' : 'Escolher arquivo CSV'
        }}</span>
        ou arrastar para cá
      </span>
      <input type="file" accept=".csv,text/csv" class="sr-only" @change="onPick" />
    </label>
    <p class="caption mt-2">
      O arquivo é lido só neste computador. Só o total fica salvo, no gasto do cartão.
      <button
        v-if="isWebPreview"
        class="ml-1 underline underline-offset-2 hover:text-ink"
        @click="useSample"
      >
        Testar com uma fatura de exemplo
      </button>
    </p>
    <p v-if="inv.error" class="mt-4 text-[13px]" role="alert">
      <strong>Erro:</strong> {{ inv.error }}
    </p>

    <template v-if="inv.invoice && inv.summary">
      <p class="caption mt-10">
        {{ BANK_NAMES[inv.invoice.bank] }} · {{ inv.fileName }}
        <template v-if="inv.invoice.skipped">
          · {{ plural(inv.invoice.skipped, 'linha ignorada', 'linhas ignoradas') }} (sem data ou
          valor)</template
        >
      </p>
      <dl class="stat-grid" aria-label="Resumo da fatura">
        <StatCard
          v-for="c in cards"
          :key="c.label"
          :icon="c.icon"
          :label="c.label"
          :value="c.value"
          :sub="c.sub"
        />
      </dl>

      <div class="mt-5 flex flex-wrap items-end gap-x-6 gap-y-3">
        <p v-if="target" class="min-w-0 flex-1 basis-80">
          Lançado em
          <RouterLink :to="`/mes/${inv.applied!.monthKey}`" class="font-semibold underline">{{
            monthLabel(inv.applied!.monthKey)
          }}</RouterLink>
          como <strong>{{ targetText }}</strong> ({{
            target.status === 'pago' ? 'pago' : 'a pagar'
          }}).
        </p>
        <p v-else class="min-w-0 flex-1 basis-80">
          O total não está lançado em nenhum mês.
          <button class="btn-secondary ml-2" @click="inv.apply()">Lançar no mês</button>
        </p>
        <div>
          <span class="label">Banco</span>
          <Seg
            :model-value="inv.invoice.bank"
            :options="banks"
            label="Banco da fatura"
            @update:model-value="(b) => inv.change({ bank: b })"
          />
        </div>
        <div>
          <label class="label" for="fatura-mes">Mês da fatura</label>
          <input
            id="fatura-mes"
            type="month"
            class="field h-8 w-44"
            :value="inv.invoice.monthKey"
            @change="onMonth"
          />
        </div>
      </div>
      <p v-if="inv.applied?.warning" class="caption mt-2">{{ inv.applied.warning }}</p>
      <p v-if="inv.summary.pagamentos.lines.length" class="caption mt-2">
        Pagamento da fatura anterior ({{ money(-inv.summary.pagamentos.cents) }}) não entra no
        total.
      </p>

      <div class="lists">
        <Section
          title="Compras do mês"
          :count="inv.summary.compras.lines.length"
          :total="money(inv.summary.compras.cents)"
        >
          <p v-if="!inv.summary.compras.lines.length" class="caption px-2 py-3">
            Nenhuma compra à vista.
          </p>
          <table v-else class="data-table">
            <thead class="sr-only">
              <tr>
                <th scope="col">Data</th>
                <th scope="col">Descrição</th>
                <th scope="col">Valor</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="(l, i) in inv.summary.compras.lines" :key="i">
                <td class="col-date">{{ dayMonthLabel(l.date) }}</td>
                <td class="col-desc">{{ l.description }}</td>
                <td class="num">{{ money(l.amountCents) }}</td>
              </tr>
            </tbody>
          </table>
        </Section>

        <Section
          title="Parceladas"
          :count="inv.summary.parcelas.lines.length"
          :total="money(inv.summary.parcelas.cents)"
        >
          <p v-if="!inv.summary.parcelas.lines.length" class="caption px-2 py-3">
            Nenhuma compra parcelada nesta fatura.
          </p>
          <template v-else>
            <table class="data-table">
              <thead class="sr-only">
                <tr>
                  <th scope="col">Data</th>
                  <th scope="col">Descrição</th>
                  <th scope="col">Parcela</th>
                  <th scope="col">Valor</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="(l, i) in inv.summary.parcelas.lines" :key="i">
                  <td class="col-date">{{ dayMonthLabel(l.date) }}</td>
                  <td class="col-desc">{{ l.description }}</td>
                  <td class="caption whitespace-nowrap">{{ parcela(l) }}</td>
                  <td class="num">{{ money(l.amountCents) }}</td>
                </tr>
              </tbody>
            </table>
            <p v-if="inv.summary.parcelas.remaining" class="caption px-2 pt-2">
              Ainda faltam {{ money(inv.summary.parcelas.remaining, { currency }) }} dessas compras
              nas próximas faturas.
            </p>
          </template>
        </Section>

        <Section
          v-if="inv.summary.ajustes.lines.length"
          title="IOF, taxas e estornos"
          :count="inv.summary.ajustes.lines.length"
          :total="money(inv.summary.ajustes.cents)"
        >
          <table class="data-table">
            <thead class="sr-only">
              <tr>
                <th scope="col">Data</th>
                <th scope="col">Descrição</th>
                <th scope="col">Valor</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="(l, i) in inv.summary.ajustes.lines" :key="i">
                <td class="col-date">{{ dayMonthLabel(l.date) }}</td>
                <td class="col-desc">{{ l.description }}</td>
                <td class="num">{{ money(l.amountCents) }}</td>
              </tr>
            </tbody>
          </table>
        </Section>

        <Section
          v-if="inv.summary.canceladas.lines.length"
          title="Estornadas por inteiro"
          :count="inv.summary.canceladas.lines.length"
          collapsible
          :open="false"
        >
          <p class="caption px-2 py-2">
            Cobrança e estorno do mesmo valor se anulam, então ficam fora das listas acima.
          </p>
          <table class="data-table">
            <tbody>
              <tr v-for="(l, i) in inv.summary.canceladas.lines" :key="i">
                <td class="col-date">{{ dayMonthLabel(l.date) }}</td>
                <td class="col-desc">{{ l.title }}</td>
                <td class="num">{{ money(l.amountCents) }}</td>
              </tr>
            </tbody>
          </table>
        </Section>
      </div>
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
.drop {
  display: flex;
  align-items: center;
  gap: 12px;
  max-width: 640px;
  padding: 18px 20px;
  border: 1.5px dashed var(--border);
  border-radius: 10px;
  color: var(--text-2);
  cursor: pointer;
  transition:
    border-color 0.15s,
    background-color 0.15s;
}
.drop:hover,
.drop-on,
.drop:focus-within {
  border-color: var(--accent);
  background: var(--surface);
}
.drop:focus-within {
  outline: 2px solid var(--accent);
  outline-offset: 2px;
}
.stat-grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 12px;
  margin: 8px 0 0;
}
@media (max-width: 1023px) {
  .stat-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 10px;
  }
}
.lists {
  display: flex;
  flex-direction: column;
  gap: 32px;
  max-width: 820px;
  margin-top: 36px;
}
.col-date {
  width: 56px;
  color: var(--text-3);
  font-size: var(--fs-small);
  font-variant-numeric: tabular-nums;
}
.col-desc {
  overflow-wrap: anywhere;
}
</style>
