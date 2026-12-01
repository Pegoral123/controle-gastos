<script setup lang="ts">
// Quadro de resumo do mês: ícone + rótulo, valor grande e uma linha de contexto.
import type { Component } from 'vue'

defineProps<{ icon: Component; label: string; value: string; sub?: string }>()
</script>

<template>
  <div class="stat">
    <dt class="stat-label">
      <component :is="icon" :size="16" :stroke-width="1.75" aria-hidden="true" />{{ label }}
    </dt>
    <dd class="stat-value">{{ value }}</dd>
    <dd v-if="sub" class="stat-sub">{{ sub }}</dd>
  </div>
</template>

<style scoped>
.stat {
  min-width: 0;
  padding: 14px 16px 15px;
  border: 1px solid var(--line-strong);
  border-radius: 10px;
  background: var(--surface);
}
.stat-label {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 13px;
  font-weight: 600;
  color: var(--text-2);
}
.stat-value {
  margin: 10px 0 0;
  font-size: 24px;
  font-weight: 700;
  letter-spacing: -0.01em;
  line-height: 1.15;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.stat-sub {
  margin: 6px 0 0;
  font-size: 12px;
  color: var(--text-3);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
@media (max-width: 759px) {
  .stat {
    padding: 12px 12px 13px;
  }
  .stat-value {
    font-size: 19px;
  }
  .stat-sub {
    white-space: normal;
  }
}
</style>
