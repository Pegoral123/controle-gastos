<script setup lang="ts">
import { computed } from 'vue'
import { ChevronLeft, ChevronRight } from 'lucide-vue-next'
import { addMonths, MONTH_SHORT, monthLabel, splitKey } from '@shared/dates'

const props = defineProps<{ modelValue: string; compact?: boolean }>()
const emit = defineEmits<{ 'update:modelValue': [string] }>()
const label = computed(() => {
  if (!props.compact) return monthLabel(props.modelValue)
  const { year, month } = splitKey(props.modelValue)
  return `${MONTH_SHORT[month - 1]} ${year}`
})
</script>

<template>
  <div class="flex items-center gap-1">
    <button
      class="icon-btn"
      aria-label="Mês anterior (Alt+←)"
      title="Mês anterior (Alt+←)"
      @click="emit('update:modelValue', addMonths(modelValue, -1))"
    >
      <ChevronLeft :size="16" :stroke-width="1.5" />
    </button>
    <span
      class="min-w-[8.5rem] text-center text-[15px] font-semibold"
      :class="compact && 'min-w-[4.5rem]'"
      aria-live="polite"
    >
      {{ label }}
    </span>
    <button
      class="icon-btn"
      aria-label="Próximo mês (Alt+→)"
      title="Próximo mês (Alt+→)"
      @click="emit('update:modelValue', addMonths(modelValue, 1))"
    >
      <ChevronRight :size="16" :stroke-width="1.5" />
    </button>
  </div>
</template>
