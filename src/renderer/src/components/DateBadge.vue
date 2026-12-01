<script setup lang="ts">
// Selo verde com o dia do pagamento / recebimento ("pago 01/12"). Clicar troca a data.
import { computed, nextTick, ref } from 'vue'
import { Check } from 'lucide-vue-next'
import { dayMonthLabel, fullDateLabel } from '@shared/dates'
import { IsoDate } from '@shared/schema'

const props = defineProps<{
  date?: string
  /** "pago" ou "recebido" */
  word: string
  /** o que foi pago, para o leitor de tela */
  subject: string
  editable?: boolean
  /** anima ao aparecer (só quando acabou de ser marcado) */
  pop?: boolean
}>()
const emit = defineEmits<{ update: [date: string] }>()

const editing = ref(false)
const input = ref<HTMLInputElement | null>(null)
const valid = computed(() => !!props.date && IsoDate.safeParse(props.date).success)
const day = computed(() => (valid.value ? dayMonthLabel(props.date!) : ''))
const spoken = computed(() =>
  valid.value ? `${props.word} em ${fullDateLabel(props.date!)}` : props.word
)

async function start(): Promise<void> {
  editing.value = true
  await nextTick()
  input.value?.focus()
}
function commit(e: Event): void {
  const v = (e.target as HTMLInputElement).value
  if (IsoDate.safeParse(v).success && v !== props.date) emit('update', v)
}
</script>

<template>
  <input
    v-if="editing"
    ref="input"
    type="date"
    class="field badge-input"
    :value="date"
    :aria-label="`Dia em que ${subject} foi ${word}`"
    @change="commit"
    @blur="editing = false"
    @keydown.enter.prevent="editing = false"
    @keydown.esc.stop.prevent="editing = false"
  />
  <button
    v-else-if="editable"
    type="button"
    class="date-badge"
    :class="pop && 'badge-pop'"
    :aria-label="`${subject}: ${spoken}. Trocar a data`"
    title="Trocar a data"
    @click.stop="start"
  >
    <Check :size="12" :stroke-width="2.75" aria-hidden="true" /><span
      :class="day && 'badge-word'"
      >{{ word }}</span
    >{{ day }}
  </button>
  <span v-else class="date-badge" :aria-label="`${subject}: ${spoken}`">
    <Check :size="12" :stroke-width="2.75" aria-hidden="true" /><span
      :class="day && 'badge-word'"
      >{{ word }}</span
    >{{ day }}
  </span>
</template>

<style scoped>
.date-badge {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  height: 22px;
  padding: 0 8px 0 6px;
  border: 0;
  border-radius: 6px;
  background: var(--ok-bg);
  color: var(--ok-text);
  font-size: 12px;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}
button.date-badge:hover {
  box-shadow: inset 0 0 0 1px var(--ok-text);
}
/* na janela estreita o selo mostra só o dia, para sobrar espaço para a descrição */
@media (max-width: 759px) {
  .badge-word {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
  }
}
.badge-input {
  height: 28px;
  width: 140px;
  padding: 0 8px;
  font-size: 12px;
}
.badge-pop {
  animation: badge-pop 0.4s ease-out;
}
@keyframes badge-pop {
  0% {
    transform: scale(0.6);
    opacity: 0;
  }
  60% {
    transform: scale(1.08);
    opacity: 1;
  }
  100% {
    transform: scale(1);
  }
}
</style>
