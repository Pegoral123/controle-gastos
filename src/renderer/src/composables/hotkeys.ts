import { onBeforeUnmount, onMounted } from 'vue'

/** O usuário está digitando em algum campo? Atalhos de uma tecla não podem disparar. */
export function isTyping(e: KeyboardEvent): boolean {
  const t = e.target as HTMLElement | null
  if (!t) return false
  return (
    t.isContentEditable ||
    t.tagName === 'INPUT' ||
    t.tagName === 'TEXTAREA' ||
    t.tagName === 'SELECT' ||
    !!t.closest('dialog[open]')
  )
}

export function useHotkeys(handler: (e: KeyboardEvent) => void): void {
  onMounted(() => window.addEventListener('keydown', handler))
  onBeforeUnmount(() => window.removeEventListener('keydown', handler))
}
