<script setup lang="ts">
import { onBeforeUnmount, watch } from 'vue'
import { X } from 'lucide-vue-next'
import { useUi, type Toast } from '@/stores/ui'

const ui = useUi()
const timers = new Map<number, ReturnType<typeof setTimeout>>()

function arm(t: Toast): void {
  if (!t.timeout || timers.has(t.id)) return
  timers.set(
    t.id,
    setTimeout(() => close(t.id), t.timeout)
  )
}
function pause(t: Toast): void {
  clearTimeout(timers.get(t.id))
  timers.delete(t.id)
}
function close(id: number): void {
  clearTimeout(timers.get(id))
  timers.delete(id)
  ui.dismiss(id)
}
function run(t: Toast): void {
  t.action?.run()
  close(t.id)
}
watch(
  () => ui.toasts,
  (list) => list.forEach(arm),
  { immediate: true }
)
onBeforeUnmount(() => timers.forEach((t) => clearTimeout(t)))
</script>

<template>
  <div class="toasts" role="status" aria-live="polite">
    <div
      v-for="t in ui.toasts"
      :key="t.id"
      class="toast"
      @mouseenter="pause(t)"
      @mouseleave="arm(t)"
      @focusin="pause(t)"
    >
      <span class="flex-1"><strong v-if="t.tone === 'error'">Erro: </strong>{{ t.message }}</span>
      <button v-if="t.action" class="btn-text h-7 font-semibold text-ink" @click="run(t)">
        {{ t.action.label }}
      </button>
      <button class="icon-btn" aria-label="Fechar aviso" @click="close(t.id)">
        <X :size="16" :stroke-width="1.5" />
      </button>
    </div>
  </div>
</template>

<style scoped>
.toasts {
  position: fixed;
  right: 16px;
  bottom: 16px;
  z-index: 50;
  display: flex;
  flex-direction: column;
  gap: 8px;
  width: min(420px, calc(100vw - 32px));
  pointer-events: none;
}
.toast {
  pointer-events: auto;
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 10px 8px 10px 16px;
  border: 1px solid var(--line-strong);
  border-radius: 8px;
  background: var(--surface-2);
  font-size: 13px;
}
</style>
