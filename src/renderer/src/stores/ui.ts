import { defineStore } from 'pinia'
import { ref } from 'vue'
import type { EntryRef } from '@shared/entries'

export interface Toast {
  id: number
  message: string
  tone: 'info' | 'success' | 'error'
  action?: { label: string; run: () => void }
  /** ms; 0 = só some quando o usuário fechar */
  timeout: number
}

type Kind = 'gasto' | 'entrada' | 'guardei'
let seq = 0

export const useUi = defineStore('ui', () => {
  const toasts = ref<Toast[]>([])
  const entryModal = ref<{ open: boolean; kind: Kind; month?: string; edit?: EntryRef }>({
    open: false,
    kind: 'gasto'
  })
  const shortcutsOpen = ref(false)

  function toast(
    t: Omit<Toast, 'id' | 'timeout' | 'tone'> & Partial<Pick<Toast, 'timeout' | 'tone'>>
  ): void {
    const item: Toast = { id: ++seq, tone: 'info', timeout: t.action ? 6000 : 3500, ...t }
    toasts.value = [...toasts.value.slice(-3), item]
  }
  function dismiss(id: number): void {
    toasts.value = toasts.value.filter((t) => t.id !== id)
  }
  function openEntry(kind: Kind = 'gasto', month?: string): void {
    entryModal.value = { open: true, kind, month }
  }
  function editEntry(ref: EntryRef): void {
    entryModal.value = { open: true, kind: ref.kind, month: ref.monthKey, edit: ref }
  }

  return { toasts, toast, dismiss, entryModal, openEntry, editEntry, shortcutsOpen }
})
