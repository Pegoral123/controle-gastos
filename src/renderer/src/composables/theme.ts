import { ref, watchEffect, type Ref } from 'vue'

export type ThemePref = 'system' | 'light' | 'dark'

/** Tema efetivo (true = escuro: Padrão ou Escuro). */
export const isDark = ref(true)

/**
 * Três temas, todos com a paleta do ícone do gato:
 * - 'system' → "Padrão": o roxo escuro. (O valor no JSON continua 'system' por compatibilidade;
 *   ele não acompanha mais o Windows.)
 * - 'dark'   → "Escuro": mais fundo, quase preto, com o mesmo roxo de destaque (classe .escuro).
 * - 'light'  → "Claro".
 * Os dois escuros usam .dark no <html> (variante dark: do Tailwind e color-scheme escuro).
 */
export function applyTheme(pref: ThemePref | undefined): void {
  const p = pref ?? 'system'
  const dark = p !== 'light'
  isDark.value = dark
  const cl = document.documentElement.classList
  cl.toggle('dark', dark)
  cl.toggle('light', !dark)
  cl.toggle('escuro', p === 'dark')
}

export function useTheme(pref: Ref<ThemePref | undefined>): void {
  watchEffect(() => applyTheme(pref.value))
}
