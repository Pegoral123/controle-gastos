<script setup lang="ts" generic="T extends string">
// Controle segmentado só com texto (radiogroup, setas navegam).
// `allowEmpty`: clicar na opção ativa desmarca (emite `emptyValue`).
const props = withDefaults(
  defineProps<{
    modelValue: T
    options: Array<{ value: T; label: string }>
    label: string
    disabled?: boolean
    full?: boolean
    allowEmpty?: boolean
    emptyValue?: T
  }>(),
  { full: false, allowEmpty: false }
)
const emit = defineEmits<{ 'update:modelValue': [T] }>()

function pick(v: T): void {
  if (props.allowEmpty && props.emptyValue !== undefined && v === props.modelValue) {
    emit('update:modelValue', props.emptyValue)
  } else emit('update:modelValue', v)
}

function onKey(e: KeyboardEvent, i: number): void {
  const n = props.options.length
  let j = -1
  if (e.key === 'ArrowRight' || e.key === 'ArrowDown') j = (i + 1) % n
  if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') j = (i - 1 + n) % n
  if (j < 0) return
  e.preventDefault()
  const opt = props.options[j]
  if (!opt) return
  emit('update:modelValue', opt.value)
  const parent = (e.currentTarget as HTMLElement).parentElement
  ;(parent?.children[j] as HTMLElement | undefined)?.focus()
}
const active = (v: T): boolean => props.modelValue === v
const tabTarget = (i: number): boolean =>
  props.options.some((o) => active(o.value)) ? active(props.options[i]!.value) : i === 0
</script>

<template>
  <div
    role="radiogroup"
    :aria-label="label"
    class="seg"
    :class="[full && 'seg-full', disabled && 'seg-disabled']"
  >
    <button
      v-for="(o, i) in options"
      :key="o.value"
      type="button"
      role="radio"
      :aria-checked="active(o.value)"
      :tabindex="tabTarget(i) ? 0 : -1"
      :disabled="disabled"
      @click="pick(o.value)"
      @keydown="onKey($event, i)"
    >
      {{ o.label }}
    </button>
  </div>
</template>

<style scoped>
.seg {
  display: inline-flex;
  border: 1px solid var(--border);
  border-radius: var(--radius);
  overflow: hidden;
}
.seg-full {
  display: flex;
  width: 100%;
}
.seg-full > button {
  flex: 1;
}
.seg > button {
  height: 32px;
  padding: 0 12px;
  border: 0;
  background: transparent;
  color: var(--text-2);
  font-size: 13px;
  white-space: nowrap;
}
.seg > button + button {
  border-left: 1px solid var(--border);
}
.seg > button[aria-checked='true'] {
  background: var(--surface-2);
  color: var(--text);
  font-weight: 600;
}
.seg > button:hover:not([aria-checked='true']):not(:disabled) {
  color: var(--text);
}
.seg > button:focus-visible {
  outline-offset: -2px;
}
.seg-disabled {
  opacity: 0.6;
}
</style>
