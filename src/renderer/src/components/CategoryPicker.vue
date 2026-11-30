<script setup lang="ts">
// Seleção de categoria (sem emoji), com "+ Nova categoria…" sem sair do formulário.
import { computed, nextTick, ref } from 'vue'
import type { Category } from '@shared/schema'

const props = withDefaults(
  defineProps<{
    modelValue: string
    categories: Category[]
    allowCreate?: boolean
    id?: string
    invalid?: boolean
    disabled?: boolean
    describedby?: string
  }>(),
  { allowCreate: true }
)
const emit = defineEmits<{
  'update:modelValue': [string]
  create: [name: string, done: (id: string | null) => void]
}>()

const NEW = '__nova__'
const creating = ref(false)
const newName = ref('')
const nameInput = ref<HTMLInputElement | null>(null)
const visible = computed(() =>
  props.categories.filter((c) => !c.archived || c.id === props.modelValue)
)

async function onChange(e: Event): Promise<void> {
  const v = (e.target as HTMLSelectElement).value
  if (v === NEW) {
    ;(e.target as HTMLSelectElement).value = props.modelValue
    creating.value = true
    await nextTick()
    nameInput.value?.focus()
    return
  }
  emit('update:modelValue', v)
}
function create(): void {
  if (!newName.value.trim()) return
  emit('create', newName.value, (id) => {
    if (id) emit('update:modelValue', id)
    creating.value = false
    newName.value = ''
  })
}
</script>

<template>
  <div>
    <select
      :id="id"
      :value="modelValue"
      class="field"
      :aria-invalid="invalid"
      :aria-describedby="describedby"
      :disabled="disabled"
      @change="onChange"
    >
      <option v-if="!modelValue" value="" disabled>Escolha…</option>
      <option v-for="c in visible" :key="c.id" :value="c.id">{{ c.name }}</option>
      <option v-if="allowCreate" :value="NEW">+ Nova categoria…</option>
    </select>
    <div v-if="creating" class="mt-2 flex gap-2" @keydown.esc.stop="creating = false">
      <label class="sr-only" for="cp-new">Nome da nova categoria</label>
      <input
        id="cp-new"
        ref="nameInput"
        v-model="newName"
        class="field"
        placeholder="Nome da categoria"
        maxlength="60"
        @keydown.enter.prevent="create"
      />
      <button type="button" class="btn-secondary h-9" @click="create">Criar</button>
      <button type="button" class="btn-text h-9" @click="creating = false">Cancelar</button>
    </div>
  </div>
</template>
