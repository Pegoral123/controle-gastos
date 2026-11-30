<script setup lang="ts">
// Título de seção: "A PAGAR · 6 ............ 1.868,00". Pode ser recolhível (▸ / ▾).
import { ref, watch } from 'vue'

const props = withDefaults(
  defineProps<{
    title: string
    count?: number
    total?: string
    collapsible?: boolean
    open?: boolean
    summary?: string
  }>(),
  { collapsible: false, open: true }
)
const isOpen = ref(props.open)
watch(
  () => props.open,
  (v) => (isOpen.value = v)
)
</script>

<template>
  <section>
    <component
      :is="collapsible ? 'button' : 'div'"
      :type="collapsible ? 'button' : undefined"
      class="section-head"
      :class="collapsible && 'section-head-btn'"
      :aria-expanded="collapsible ? isOpen : undefined"
      @click="collapsible && (isOpen = !isOpen)"
    >
      <h2 class="section-title">
        {{ title }}<template v-if="count !== undefined"> · {{ count }}</template>
      </h2>
      <span class="flex items-center gap-2">
        <slot name="aside" />
        <span v-if="!isOpen && summary" class="text-[13px] text-ink-2">{{ summary }}</span>
        <span v-if="total" class="num font-semibold">{{ total }}</span>
        <span v-if="collapsible" class="w-3 text-[10px] text-ink-2" aria-hidden="true">{{
          isOpen ? '▾' : '▸'
        }}</span>
      </span>
    </component>
    <div v-if="isOpen">
      <slot />
    </div>
  </section>
</template>

<style scoped>
.section-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  width: 100%;
  min-height: 40px;
  padding: 0 8px 8px;
  border: 0;
  border-bottom: 1px solid var(--line-strong);
  background: transparent;
  text-align: left;
}
.section-head-btn:hover .section-title {
  color: var(--text);
}
</style>
