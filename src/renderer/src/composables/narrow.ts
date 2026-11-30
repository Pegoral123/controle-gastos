import { onBeforeUnmount, ref, type Ref } from 'vue'

/** Janela estreita (< 760px): navegação no topo, seções recolhidas, diálogo em tela cheia. */
export const NARROW_QUERY = '(max-width: 759px)'

export function useNarrow(): Ref<boolean> {
  const media = window.matchMedia(NARROW_QUERY)
  const narrow = ref(media.matches)
  const onChange = (e: MediaQueryListEvent): void => {
    narrow.value = e.matches
  }
  media.addEventListener('change', onChange)
  onBeforeUnmount(() => media.removeEventListener('change', onChange))
  return narrow
}
