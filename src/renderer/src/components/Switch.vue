<script setup lang="ts">
// Interruptor com o estado escrito ao lado ("Ligado/Desligado" ou rótulos próprios).
withDefaults(
  defineProps<{
    modelValue: boolean
    label: string
    on?: string
    off?: string
    disabled?: boolean
  }>(),
  { on: 'Ligado', off: 'Desligado' }
)
const emit = defineEmits<{ 'update:modelValue': [boolean] }>()
</script>

<template>
  <button
    type="button"
    role="switch"
    class="switch"
    :aria-checked="modelValue"
    :aria-label="label"
    :disabled="disabled"
    @click="emit('update:modelValue', !modelValue)"
  >
    <span class="switch-text">{{ modelValue ? on : off }}</span>
    <span class="switch-track"><span class="switch-thumb" /></span>
  </button>
</template>

<style scoped>
.switch {
  display: inline-flex;
  align-items: center;
  gap: 10px;
  border: 0;
  background: transparent;
  padding: 4px 0;
  border-radius: var(--radius);
  color: var(--text-2);
  font-size: 13px;
}
.switch:disabled {
  opacity: 0.5;
  cursor: default;
}
.switch-text {
  min-width: 64px;
  text-align: right;
}
.switch-track {
  position: relative;
  width: 32px;
  height: 18px;
  border-radius: 999px;
  background: var(--border);
  transition: background 120ms;
}
.switch-thumb {
  position: absolute;
  top: 2px;
  left: 2px;
  width: 14px;
  height: 14px;
  border-radius: 999px;
  background: var(--text);
  transition: transform 120ms;
}
.switch[aria-checked='true'] .switch-track {
  background: var(--accent);
}
.switch[aria-checked='true'] .switch-thumb {
  transform: translateX(14px);
  background: var(--on-accent);
}
</style>
