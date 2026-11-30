<script setup lang="ts">
// Campo de valor. Guarda centavos (inteiro). Aceita "2.220", "2.220,50", "11,9".
// `big`: o campo grande do diálogo de lançar (sublinhado, 28px).
// `lazy`: só confirma ao sair do campo ou com Enter.
import { computed, ref, watch } from 'vue'
import { centsToInput, CURRENCIES, parseBRL, type Currency } from '@shared/money'

const props = withDefaults(
  defineProps<{
    modelValue: number | null
    big?: boolean
    lazy?: boolean
    placeholder?: string
    id?: string
    ariaLabel?: string
    ariaDescribedby?: string
    disabled?: boolean
    autofocus?: boolean
    invalid?: boolean
    currency?: Currency
  }>(),
  { big: false, lazy: false, placeholder: '0,00', currency: 'BRL' }
)
const emit = defineEmits<{ 'update:modelValue': [number | null] }>()

const text = ref(props.modelValue != null ? centsToInput(props.modelValue) : '')
const focused = ref(false)
const invalid = computed(
  () => props.invalid || (text.value.trim() !== '' && parseBRL(text.value) === null)
)

watch(
  () => props.modelValue,
  (v) => {
    if (focused.value) return
    text.value = v != null ? centsToInput(v) : ''
  }
)

function onInput(e: Event): void {
  text.value = (e.target as HTMLInputElement).value
  if (!props.lazy) emit('update:modelValue', parseBRL(text.value))
}
function commit(): void {
  const v = parseBRL(text.value)
  if (props.lazy) {
    if (v !== props.modelValue) emit('update:modelValue', v)
    if (v === null && text.value.trim() !== '') {
      text.value = props.modelValue != null ? centsToInput(props.modelValue) : ''
    }
  }
  if (v !== null) text.value = centsToInput(v)
}
function onBlur(): void {
  focused.value = false
  commit()
}
function onKey(e: KeyboardEvent): void {
  if (e.key === 'Enter' && props.lazy) {
    commit()
    ;(e.target as HTMLInputElement).blur()
  }
}
</script>

<template>
  <div class="money" :class="big && 'money-big'">
    <span class="money-symbol" aria-hidden="true">{{ CURRENCIES[currency].symbol }}</span>
    <input
      :id="id"
      :value="text"
      type="text"
      inputmode="decimal"
      autocomplete="off"
      :placeholder="placeholder"
      :aria-label="ariaLabel"
      :aria-invalid="invalid"
      :aria-describedby="ariaDescribedby"
      :disabled="disabled"
      :autofocus="autofocus"
      class="tnum"
      @focus="focused = true"
      @input="onInput"
      @blur="onBlur"
      @keydown="onKey"
    />
  </div>
</template>

<style scoped>
.money {
  display: flex;
  align-items: center;
  gap: 8px;
  height: 36px;
  padding: 0 12px;
  border: 1px solid var(--border);
  border-radius: var(--radius);
  background: var(--surface);
}
.money:focus-within {
  outline: 2px solid var(--accent);
  outline-offset: -1px;
}
.money-symbol {
  color: var(--text-3);
}
.money input {
  flex: 1;
  min-width: 0;
  border: 0;
  background: transparent;
  outline: none;
  text-align: right;
}
.money input::placeholder {
  color: var(--text-3);
}
.money-big {
  height: 52px;
  padding: 0;
  border: 0;
  border-bottom: 2px solid var(--border);
  border-radius: 0;
  background: transparent;
}
.money-big:focus-within {
  outline: none;
  border-bottom-color: var(--accent);
}
.money-big .money-symbol {
  font-size: 20px;
}
.money-big input {
  font-size: 28px;
  font-weight: 700;
  text-align: left;
}
</style>
