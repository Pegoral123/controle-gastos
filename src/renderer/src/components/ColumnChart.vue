<script setup lang="ts">
// Colunas por mês, só em cinza (uma série ou empilhadas). Cada coluna é um botão de rádio: clicar
// ou usar as setas escolhe o mês de referência (Tab entra e sai do gráfico de uma vez).
// A linha tracejada é a base de comparação e vai dos meses de base até o mês escolhido.
// Valores: na linha de leitura acima do gráfico (o mês escolhido, ou o apontado/focado), no nome
// acessível de cada coluna e na tabela que a tela oferece embaixo. Nada de número em cada barra.
import { computed, ref } from 'vue'
import { MONTH_NAMES, monthLabel, monthShortLabel, splitKey } from '@shared/dates'

export interface ColumnBar {
  key: string
  /** valores em centavos, de baixo para cima */
  parts: number[]
}
export interface ColumnReadout {
  /** valor principal, já formatado */
  value: string
  /** complemento, já formatado (" · fixas 1.900,00 · …") */
  detail: string
}

const props = withDefaults(
  defineProps<{
    bars: ColumnBar[]
    selected: string
    /** nome do grupo para leitores de tela */
    label: string
    /** classe de cada parte, de baixo para cima */
    partClasses: string[]
    /** legenda das partes; vazia para uma série só (o título da seção já diz o que é) */
    series?: Array<{ label: string; cls: string }>
    /** base de comparação: valor e primeiro mês de base */
    baseline?: { value: number; from: string } | null
    baselineLabel?: string
    describe: (key: string) => ColumnReadout
    /** janela estreita: menos rótulos no eixo */
    narrow?: boolean
  }>(),
  { series: () => [], baseline: null, baselineLabel: '', narrow: false }
)
const emit = defineEmits<{ select: [string] }>()

const n = computed(() => props.bars.length)
const totals = computed(() => props.bars.map((b) => b.parts.reduce((a, x) => a + x, 0)))
// a maior coluna (ou a linha de base) ocupa 94% da altura
const top = computed(() => Math.max(1, ...totals.value, props.baseline?.value ?? 0) / 0.94)
const pctOf = (v: number): number => (v / top.value) * 100

const selIdx = computed(() => {
  const i = props.bars.findIndex((b) => b.key === props.selected)
  return i >= 0 ? i : n.value - 1
})

const line = computed(() => {
  const b = props.baseline
  if (!b) return null
  const from = props.bars.findIndex((x) => x.key >= b.from)
  if (from < 0 || from > selIdx.value) return null
  return { col: `${from + 1} / ${selIdx.value + 2}`, y: `${pctOf(b.value)}%` }
})

// eixo: com muitas colunas, um rótulo a cada `step` (contando do fim), mais o mês escolhido
const step = computed(() => Math.max(1, Math.ceil(n.value / (props.narrow ? 6 : 12))))
function showLabel(i: number): boolean {
  if (step.value === 1 || i === selIdx.value) return true
  return (n.value - 1 - i) % step.value === 0 && Math.abs(i - selIdx.value) >= step.value
}

const pointed = ref<string | null>(null)
const readKey = computed(() => pointed.value ?? props.bars[selIdx.value]?.key ?? null)
const readout = computed(() => (readKey.value ? props.describe(readKey.value) : null))
/** "agosto de 2026", para o meio da frase */
const inText = (key: string): string => {
  const { year, month } = splitKey(key)
  return `${MONTH_NAMES[month - 1]!.toLowerCase()} de ${year}`
}
const aria = (key: string): string => {
  const d = props.describe(key)
  return `${monthLabel(key)}: ${d.value}${d.detail}`
}

// lista simples (não reativa): só serve para mover o foco com as setas
const buttons: Array<HTMLButtonElement | null> = []
function onKey(e: KeyboardEvent, i: number): void {
  let j: number
  if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') j = i - 1
  else if (e.key === 'ArrowRight' || e.key === 'ArrowUp') j = i + 1
  else if (e.key === 'Home') j = 0
  else if (e.key === 'End') j = n.value - 1
  else return
  e.preventDefault()
  const bar = props.bars[j]
  if (!bar) return
  emit('select', bar.key)
  buttons[j]?.focus()
}
</script>

<template>
  <div class="cc" :style="{ '--n': n }">
    <p class="cc-readout" aria-hidden="true">
      <template v-if="readout && readKey">
        <strong class="tnum">{{ readout.value }}</strong>
        <span class="text-ink-2"> em {{ inText(readKey) }}</span>
        <span class="text-ink-3">{{ readout.detail }}</span>
      </template>
    </p>

    <div class="cc-plot" role="radiogroup" :aria-label="label">
      <button
        v-for="(b, i) in bars"
        :key="b.key"
        :ref="(el) => (buttons[i] = el as HTMLButtonElement | null)"
        type="button"
        role="radio"
        class="cc-col"
        :style="{ gridColumn: i + 1 }"
        :aria-checked="i === selIdx"
        :aria-label="aria(b.key)"
        :tabindex="i === selIdx ? 0 : -1"
        @click="emit('select', b.key)"
        @keydown="onKey($event, i)"
        @pointerenter="pointed = b.key"
        @pointerleave="pointed = null"
        @focus="pointed = b.key"
        @blur="pointed = null"
      >
        <span
          v-if="totals[i]! > 0"
          class="cc-stack"
          :style="{ height: `max(2px, ${pctOf(totals[i]!)}%)` }"
        >
          <span
            v-for="(v, j) in b.parts"
            v-show="v > 0"
            :key="j"
            class="cc-part"
            :class="partClasses[j]"
            :style="{ flexGrow: v }"
          />
        </span>
      </button>
      <div
        v-if="line"
        class="cc-line"
        aria-hidden="true"
        :style="{ gridColumn: line.col, '--y': line.y }"
      />
    </div>

    <div class="cc-axis" aria-hidden="true">
      <span
        v-for="(b, i) in bars"
        :key="b.key"
        :class="[i === selIdx && 'is-sel', !showLabel(i) && 'invisible']"
        >{{ monthShortLabel(b.key) }}</span
      >
    </div>

    <p v-if="series.length || (line && baselineLabel)" class="cc-legend caption">
      <span v-for="s in series" :key="s.label" class="inline-flex items-center gap-1.5">
        <span class="key-rect" :class="s.cls" />{{ s.label }}
      </span>
      <span v-if="line && baselineLabel" class="inline-flex items-center gap-1.5">
        <span class="key-line" />{{ baselineLabel }}
      </span>
    </p>
  </div>
</template>

<style scoped>
.cc-readout {
  min-height: 21px;
  margin-bottom: 10px;
  padding: 0 8px;
  font-size: 14px;
}
.cc-plot,
.cc-axis {
  display: grid;
  grid-template-columns: repeat(var(--n), minmax(0, 1fr));
  column-gap: 4px;
  padding: 0 8px;
}
.cc-plot {
  grid-template-rows: minmax(0, 1fr);
  height: 168px;
  border-bottom: 1px solid var(--line-strong);
}
.cc-col {
  grid-row: 1;
  display: flex;
  flex-direction: column;
  justify-content: flex-end;
  align-items: center;
  height: 100%;
  min-width: 0;
  padding: 0;
  border: 0;
  border-radius: 4px 4px 0 0;
  background: transparent;
}
.cc-col:hover {
  background: var(--surface);
}
.cc-col[aria-checked='true'] {
  background: var(--surface-2);
}
.cc-col:focus-visible {
  outline-offset: -2px;
}
/* barra fina, canto arredondado só na ponta de cima; 2px de respiro entre as partes */
.cc-stack {
  display: flex;
  flex-direction: column-reverse;
  gap: 2px;
  width: min(24px, 62%);
  border-radius: 4px 4px 0 0;
  overflow: hidden;
}
.cc-part {
  flex: 1 1 0;
  min-height: 0;
}
.cc-line {
  grid-row: 1;
  position: relative;
  pointer-events: none;
}
.cc-line::after {
  content: '';
  position: absolute;
  left: 0;
  right: 0;
  bottom: var(--y);
  border-top: 1.5px dashed var(--text-2);
}
.cc-axis {
  margin-top: 6px;
  font-size: 11px;
  color: var(--text-3);
  text-align: center;
  white-space: nowrap;
}
.cc-axis .is-sel {
  color: var(--text);
  font-weight: 600;
}
.cc-legend {
  display: flex;
  flex-wrap: wrap;
  gap: 6px 16px;
  margin-top: 12px;
  padding: 0 8px;
}
.key-rect {
  display: inline-block;
  width: 10px;
  height: 10px;
  border-radius: 2px;
}
.key-line {
  display: inline-block;
  width: 16px;
  border-top: 1.5px dashed var(--text-2);
}
@media (max-width: 759px) {
  .cc-plot {
    height: 144px;
  }
  .cc-plot,
  .cc-axis {
    column-gap: 2px;
    padding: 0;
  }
  .cc-readout,
  .cc-legend {
    padding: 0;
  }
}
</style>
