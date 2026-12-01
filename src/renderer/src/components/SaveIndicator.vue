<script setup lang="ts">
// Canto inferior esquerdo: "Salvo às 14:32". A cada gravação o check verde pulsa e o texto
// fica verde por um instante (sem animação se o sistema pedir menos movimento).
import { computed } from 'vue'
import { Check } from 'lucide-vue-next'
import { useDb } from '@/stores/db'

const store = useDb()
const time = computed(() =>
  store.lastSavedAt
    ? store.lastSavedAt.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })
    : ''
)
/** Muda a cada gravação: recria os elementos animados para a animação rodar de novo. */
const tick = computed(() => store.lastSavedAt?.getTime() ?? 0)
</script>

<template>
  <div class="caption save" aria-live="polite">
    <template v-if="store.saveState === 'error'">
      Erro ao salvar ·
      <button class="underline underline-offset-2" @click="store.retrySave()">
        tentar de novo
      </button>
    </template>
    <template v-else-if="store.saveState === 'pending' || store.saveState === 'saving'">
      <span class="save-dot save-dot-busy" aria-hidden="true" />Salvando…
    </template>
    <template v-else>
      <span :key="`d${tick}`" class="save-dot" :class="{ 'save-pop': tick > 0 }" aria-hidden="true">
        <Check :size="10" :stroke-width="3.5" />
      </span>
      <span :key="`t${tick}`" :class="{ 'save-text': tick > 0 }">{{
        time ? `Salvo às ${time}` : 'Tudo salvo'
      }}</span>
    </template>
  </div>
</template>

<style scoped>
.save {
  display: flex;
  align-items: center;
  gap: 7px;
  min-height: 18px;
}
.save-dot {
  display: inline-grid;
  place-items: center;
  flex-shrink: 0;
  width: 14px;
  height: 14px;
  border-radius: 999px;
  background: var(--ok-text);
  color: var(--bg);
}
.save-dot-busy {
  background: transparent;
  box-shadow: inset 0 0 0 1.5px var(--text-3);
}
.save-pop {
  animation:
    save-pop 0.5s ease-out,
    save-ring 1.2s ease-out;
}
.save-text {
  animation: save-text 1.6s ease-out;
}
@keyframes save-pop {
  0% {
    transform: scale(0.4);
  }
  60% {
    transform: scale(1.2);
  }
  100% {
    transform: scale(1);
  }
}
@keyframes save-ring {
  0% {
    box-shadow: 0 0 0 0 color-mix(in srgb, var(--ok-text) 60%, transparent);
  }
  100% {
    box-shadow: 0 0 0 9px transparent;
  }
}
@keyframes save-text {
  0%,
  45% {
    color: var(--ok-text);
  }
  100% {
    color: var(--text-3);
  }
}
</style>
