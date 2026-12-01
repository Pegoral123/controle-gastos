<script setup lang="ts">
import Modal from './Modal.vue'

defineProps<{ open: boolean }>()
const emit = defineEmits<{ close: [] }>()
const rows: Array<[string[], string]> = [
  [['N'], 'Lançar gasto'],
  [['E'], 'Lançar entrada'],
  [['R'], 'Lançar na reserva'],
  [['Alt', '←'], 'Mês anterior'],
  [['Alt', '→'], 'Próximo mês'],
  [['Ctrl', 'Alt', 'G'], 'Lançamento rápido, de qualquer lugar (com o app na bandeja)'],
  [['Enter'], 'Salvar o lançamento'],
  [['Ctrl', 'Enter'], 'Salvar e lançar outro'],
  [['Esc'], 'Fechar diálogo'],
  [['?'], 'Mostrar estes atalhos']
]
</script>

<template>
  <Modal :open="open" title="Atalhos de teclado" :width="460" @close="emit('close')">
    <table class="data-table">
      <tbody>
        <tr v-for="[keys, what] in rows" :key="what">
          <td class="w-36 whitespace-nowrap">
            <template v-for="(k, i) in keys" :key="k">
              <span v-if="i" class="mx-1 text-ink-3">+</span><kbd class="kbd">{{ k }}</kbd>
            </template>
          </td>
          <td class="text-ink-2">{{ what }}</td>
        </tr>
      </tbody>
    </table>
  </Modal>
</template>
