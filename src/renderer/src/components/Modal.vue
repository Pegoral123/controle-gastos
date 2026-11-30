<script setup lang="ts">
// Diálogo nativo (<dialog>): prende o foco, Esc fecha, devolve o foco ao fechar.
// Em janela estreita ocupa a tela inteira, com "← Voltar".
import { nextTick, ref, watch } from 'vue'
import { X } from 'lucide-vue-next'
import { useNarrow } from '@/composables/narrow'

const props = withDefaults(defineProps<{ open: boolean; title: string; width?: number }>(), {
  width: 480
})
const emit = defineEmits<{ close: [] }>()
const el = ref<HTMLDialogElement | null>(null)
const narrow = useNarrow()

watch(
  () => props.open,
  async (open) => {
    await nextTick()
    const d = el.value
    if (!d) return
    if (open && !d.open) {
      d.showModal()
      // o campo marcado com autofocus (ex.: Valor) tem prioridade sobre a ordem do documento
      const first =
        d.querySelector<HTMLElement>('[autofocus]') ??
        d.querySelector<HTMLElement>('input, select, textarea, button:not([data-close])')
      first?.focus()
    } else if (!open && d.open) d.close()
  },
  { immediate: true }
)

function onCancel(e: Event): void {
  e.preventDefault()
  emit('close')
}
function onBackdrop(e: MouseEvent): void {
  if (e.target === el.value) emit('close')
}
</script>

<template>
  <dialog
    ref="el"
    class="modal"
    :class="narrow && 'modal-full'"
    :style="narrow ? undefined : { width: `min(${width}px, calc(100vw - 32px))` }"
    :aria-label="title"
    @cancel="onCancel"
    @mousedown="onBackdrop"
  >
    <div v-if="open" class="modal-inner">
      <header v-if="narrow" class="modal-head-narrow">
        <button class="btn-text" data-close @click="emit('close')">← Voltar</button>
        <h2 class="text-[15px] font-semibold">{{ title }}</h2>
        <span class="w-16" />
      </header>
      <header v-else class="modal-head">
        <h2 class="text-[17px] font-semibold">{{ title }}</h2>
        <button class="icon-btn" data-close aria-label="Fechar" @click="emit('close')">
          <X :size="16" :stroke-width="1.5" />
        </button>
      </header>
      <div class="modal-body">
        <slot />
      </div>
    </div>
  </dialog>
</template>

<style scoped>
.modal {
  margin: auto;
  padding: 0;
  border: 1px solid var(--line-strong);
  border-radius: 8px;
  background: var(--surface);
  color: var(--text);
}
.modal::backdrop {
  background: var(--overlay);
}
.modal-inner {
  display: flex;
  flex-direction: column;
  max-height: 88vh;
}
.modal-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 20px 24px 8px;
}
.modal-body {
  overflow-y: auto;
  padding: 8px 24px 24px;
}
.modal-full {
  width: 100vw;
  height: 100vh;
  max-width: none;
  max-height: none;
  border: 0;
  border-radius: 0;
}
.modal-full .modal-inner {
  height: 100%;
  max-height: none;
}
.modal-full .modal-body {
  flex: 1;
  padding: 16px;
}
.modal-head-narrow {
  display: flex;
  align-items: center;
  justify-content: space-between;
  height: 48px;
  padding: 0 8px;
  border-bottom: 1px solid var(--line);
}
</style>
