<script setup lang="ts">
// Círculo de marcar (pago / recebido) com 1 clique. A área de clique é maior que o círculo.
import { Check } from 'lucide-vue-next'

defineProps<{ checked: boolean; label: string; disabled?: boolean }>()
const emit = defineEmits<{ toggle: [] }>()
</script>

<template>
  <button
    type="button"
    class="check"
    role="checkbox"
    :aria-checked="checked"
    :aria-label="label"
    :title="label"
    :disabled="disabled"
    @click.stop="emit('toggle')"
  >
    <span class="check-dot">
      <Check v-if="checked" :size="13" :stroke-width="3" aria-hidden="true" />
    </span>
  </button>
</template>

<style scoped>
.check {
  display: grid;
  place-items: center;
  width: 28px;
  height: 28px;
  margin-left: -4px;
  border: 0;
  border-radius: 999px;
  background: transparent;
  color: var(--on-accent);
}
.check-dot {
  display: grid;
  place-items: center;
  width: 20px;
  height: 20px;
  border: 1.5px solid var(--border);
  border-radius: 999px;
  transition:
    background-color 0.15s,
    border-color 0.15s,
    transform 0.15s;
}
.check:hover:not(:disabled) .check-dot {
  border-color: var(--accent);
}
.check[aria-checked='true'] .check-dot {
  background: var(--accent);
  border-color: var(--accent);
}
.check:active:not(:disabled) .check-dot {
  transform: scale(0.88);
}
.check:disabled {
  cursor: default;
}
.check:disabled .check-dot {
  opacity: 0.6;
}
</style>
