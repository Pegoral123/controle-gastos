<script setup lang="ts">
import { computed } from 'vue'
import { useDb } from '@/stores/db'

const store = useDb()
const time = computed(() =>
  store.lastSavedAt
    ? store.lastSavedAt.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })
    : ''
)
</script>

<template>
  <div class="caption" aria-live="polite">
    <template v-if="store.saveState === 'error'">
      Erro ao salvar ·
      <button class="underline underline-offset-2" @click="store.retrySave()">
        tentar de novo
      </button>
    </template>
    <template v-else-if="store.saveState === 'pending' || store.saveState === 'saving'"
      >Salvando…</template
    >
    <template v-else>{{ time ? `Salvo às ${time}` : 'Tudo salvo' }}</template>
  </div>
</template>
