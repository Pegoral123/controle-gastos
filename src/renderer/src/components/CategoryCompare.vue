<script setup lang="ts">
// Cada categoria: o mês (barra cinza) contra a base (traço vertical), com os números ao lado.
// É gráfico e tabela ao mesmo tempo: todo valor está escrito, a barra só ajuda a ver a escala.
// Janela larga: uma linha por categoria. Estreita: nome e valor, barra, e base/diferença embaixo.
import { computed, ref } from 'vue'
import { money } from '@/format'

export interface CompareRow {
  id: string
  name: string
  current: number
  baseline: number
  diff: number
  delta: number | null
}

const props = withDefaults(
  defineProps<{
    rows: CompareRow[]
    total: Omit<CompareRow, 'id' | 'name'>
    hasBase: boolean
    /** "Nov/26" */
    currentLabel: string
    /** cabeçalho da coluna da base: "Média" ou "Out/26" */
    baseLabel: string
    /** legenda do traço: "média de ago, set e out" ou "outubro" */
    baseLegend: string
    /** rótulo do valor da base na janela estreita: "média" ou "outubro" */
    baseWord: string
    symbol: string
    /** o nome vira botão que mostra a categoria mês a mês */
    canShow?: boolean
    limit?: number
  }>(),
  { canShow: false, limit: 8 }
)
const emit = defineEmits<{ show: [string] }>()

const all = ref(false)
const shown = computed(() => (all.value ? props.rows : props.rows.slice(0, props.limit)))
const max = computed(() => Math.max(1, ...props.rows.map((r) => Math.max(r.current, r.baseline))))
const w = (v: number): number => (v / max.value) * 100

/** sem base (zero), não há porcentagem: a coluna da base já mostra 0,00 */
function pctText(r: Pick<CompareRow, 'delta'>): string {
  if (r.delta === null) return ''
  const p = Math.round(Math.abs(r.delta) * 100)
  if (p === 0) return '0%'
  return `${r.delta > 0 ? '+' : '−'}${p}%`
}
</script>

<template>
  <div>
    <p class="caption flex flex-wrap gap-x-4 gap-y-1 px-2 pt-3">
      <span class="inline-flex items-center gap-1.5"
        ><span class="key-bar" />{{ currentLabel }}</span
      >
      <span v-if="hasBase" class="inline-flex items-center gap-1.5">
        <span class="key-tick" />{{ baseLegend }}
      </span>
    </p>

    <div class="cmp-row cmp-head caption" :class="!hasBase && 'no-base'" aria-hidden="true">
      <span class="a-name">Categoria</span>
      <span class="a-cur num">{{ currentLabel }} ({{ symbol }})</span>
      <template v-if="hasBase">
        <span class="a-base num">{{ baseLabel }}</span>
        <span class="a-diff num">Diferença</span>
      </template>
    </div>

    <ul>
      <li v-for="r in shown" :key="r.id" class="cmp-row" :class="!hasBase && 'no-base'">
        <!-- o botão corta o próprio nome com reticências; o span não corta, para não esconder o foco -->
        <span class="a-name min-w-0" :class="!canShow && 'truncate'">
          <button
            v-if="canShow"
            type="button"
            class="cat-link"
            :title="`Ver ${r.name} mês a mês`"
            @click="emit('show', r.id)"
          >
            {{ r.name }}<span class="sr-only">: ver mês a mês</span>
          </button>
          <template v-else>{{ r.name }}</template>
        </span>
        <span class="a-track track" aria-hidden="true">
          <span
            v-if="r.current > 0"
            class="fill"
            :style="{ width: `max(2px, ${w(r.current)}%)` }"
          />
          <span
            v-if="hasBase && r.baseline > 0"
            class="tick"
            :style="{ left: `calc(${w(r.baseline)}% - 1px)` }"
          />
        </span>
        <span class="a-cur num font-semibold">
          <span class="sr-only">{{ currentLabel }}: </span>{{ money(r.current) }}
        </span>
        <template v-if="hasBase">
          <span class="a-base num text-ink-2">
            <span class="base-prefix">{{ baseWord }}&nbsp;</span>{{ money(r.baseline) }}
          </span>
          <span class="a-diff num">
            <span class="sr-only">diferença: </span>{{ money(r.diff, { sign: true }) }}
            <span class="pct">{{ pctText(r) }}</span>
          </span>
        </template>
      </li>
    </ul>

    <div class="cmp-row cmp-total" :class="!hasBase && 'no-base'">
      <span class="a-name">Total</span>
      <span class="a-cur num">
        <span class="sr-only">{{ currentLabel }}: </span>{{ money(total.current) }}
      </span>
      <template v-if="hasBase">
        <span class="a-base num text-ink-2 font-normal">
          <span class="base-prefix">{{ baseWord }}&nbsp;</span>{{ money(total.baseline) }}
        </span>
        <span class="a-diff num">
          <span class="sr-only">diferença: </span>{{ money(total.diff, { sign: true }) }}
          <span class="pct">{{ pctText(total) }}</span>
        </span>
      </template>
    </div>

    <button
      v-if="rows.length > limit"
      type="button"
      class="btn-text mt-2"
      :aria-expanded="all"
      @click="all = !all"
    >
      {{ all ? 'Mostrar menos' : `Ver todas as ${rows.length} categorias` }}
    </button>
  </div>
</template>

<style scoped>
.cmp-row {
  display: grid;
  grid-template-columns: minmax(0, 10rem) minmax(0, 1fr) 6.5rem 6.5rem 9.5rem;
  grid-template-areas: 'name track cur base diff';
  column-gap: 16px;
  align-items: center;
  min-height: 42px;
  padding: 0 8px;
  border-bottom: 1px solid var(--line);
}
.cmp-row.no-base {
  grid-template-columns: minmax(0, 10rem) minmax(0, 1fr) 6.5rem;
  grid-template-areas: 'name track cur';
}
.cmp-head {
  min-height: 0;
  padding-top: 12px;
  padding-bottom: 8px;
  border-bottom-color: var(--line-strong);
}
.cmp-total {
  font-weight: 600;
  border-bottom: 0;
  border-top: 1px solid var(--line-strong);
  margin-top: -1px;
}
.a-name {
  grid-area: name;
}
.a-track {
  grid-area: track;
}
.a-cur {
  grid-area: cur;
}
.a-base {
  grid-area: base;
}
.a-diff {
  grid-area: diff;
}

.cat-link {
  max-width: 100%;
  overflow: hidden;
  text-overflow: ellipsis;
  padding: 0;
  border: 0;
  background: transparent;
  text-align: left;
  white-space: nowrap;
}
.cat-link:hover {
  text-decoration: underline;
  text-underline-offset: 3px;
}

/* trilho com a barra do mês e o traço da base */
.track {
  position: relative;
  height: 16px;
}
.track::before {
  content: '';
  position: absolute;
  left: 0;
  right: 0;
  top: 5px;
  height: 6px;
  border-radius: 999px;
  background: var(--line);
}
.fill {
  position: absolute;
  left: 0;
  top: 5px;
  height: 6px;
  border-radius: 0 3px 3px 0;
  background: var(--bar-out);
}
.tick {
  position: absolute;
  top: 0;
  width: 2px;
  height: 16px;
  border-radius: 1px;
  background: var(--text);
  box-shadow: 0 0 0 1px var(--bg);
}
.key-bar {
  display: inline-block;
  width: 14px;
  height: 6px;
  border-radius: 3px;
  background: var(--bar-out);
}
.key-tick {
  display: inline-block;
  width: 2px;
  height: 12px;
  border-radius: 1px;
  background: var(--text);
}
.pct {
  display: inline-block;
  min-width: 2.9rem;
  color: var(--text-3);
  font-size: var(--fs-small);
  font-weight: 400;
}
/* "média" escrito só na janela estreita; na larga o cabeçalho da coluna já diz */
.base-prefix {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip-path: inset(50%);
  white-space: nowrap;
}

@media (max-width: 759px) {
  .cmp-head {
    display: none;
  }
  .cmp-row,
  .cmp-row.no-base {
    grid-template-columns: minmax(0, 1fr) auto;
    grid-template-areas:
      'name cur'
      'track track'
      'base diff';
    row-gap: 4px;
    padding-top: 10px;
    padding-bottom: 10px;
  }
  .cmp-row.no-base {
    grid-template-areas:
      'name cur'
      'track track';
  }
  .cmp-total,
  .cmp-total.no-base {
    grid-template-areas:
      'name cur'
      'base diff';
  }
  .cmp-total.no-base {
    grid-template-areas: 'name cur';
  }
  .a-base {
    justify-self: start;
    font-size: var(--fs-small);
  }
  .a-diff {
    font-size: var(--fs-small);
  }
  .base-prefix {
    position: static;
    width: auto;
    height: auto;
    overflow: visible;
    clip-path: none;
  }
}
</style>
