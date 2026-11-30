import { onBeforeUnmount, ref, watchEffect, type Ref } from 'vue'

/** Tema efetivo (true = escuro). */
export const isDark = ref(true)

/**
 * Aplica .dark ou .light no <html> conforme a preferência (Sistema, Claro, Escuro).
 * Na prévia, o visualizador pode impor o tema pelo atributo data-theme do <html>.
 */
export function useTheme(pref: Ref<'system' | 'light' | 'dark' | undefined>): void {
  const media = window.matchMedia('(prefers-color-scheme: dark)')
  const systemDark = ref(media.matches)
  const hostTheme = ref(document.documentElement.dataset.theme)
  const onChange = (e: MediaQueryListEvent): void => {
    systemDark.value = e.matches
  }
  media.addEventListener('change', onChange)
  const observer = new MutationObserver(() => {
    hostTheme.value = document.documentElement.dataset.theme
  })
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] })
  onBeforeUnmount(() => {
    media.removeEventListener('change', onChange)
    observer.disconnect()
  })
  watchEffect(() => {
    const p = pref.value ?? 'system'
    const systemIsDark =
      hostTheme.value === 'dark' ? true : hostTheme.value === 'light' ? false : systemDark.value
    isDark.value = p === 'dark' || (p === 'system' && systemIsDark)
    document.documentElement.classList.toggle('dark', isDark.value)
    document.documentElement.classList.toggle('light', !isDark.value)
  })
}
