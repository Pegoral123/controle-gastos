<script setup lang="ts">
import gato from './assets/gato-64.png'
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import {
  CalendarDays,
  ChartColumn,
  FileText,
  History,
  ReceiptText,
  Repeat,
  Settings,
  Target
} from 'lucide-vue-next'
import { addMonths, currentMonthKey, monthLabel } from '@shared/dates'
import { api, isWebPreview } from '@/api'
import { useDb } from '@/stores/db'
import { useUi } from '@/stores/ui'
import { useTheme } from '@/composables/theme'
import { useNarrow } from '@/composables/narrow'
import { isTyping, useHotkeys } from '@/composables/hotkeys'
import ToastHost from '@/components/ToastHost.vue'
import EntryDialog from '@/components/EntryDialog.vue'
import MonthSwitcher from '@/components/MonthSwitcher.vue'
import SaveIndicator from '@/components/SaveIndicator.vue'
import ShortcutsOverlay from '@/components/ShortcutsOverlay.vue'
import RecoveryView from '@/views/RecoveryView.vue'

const store = useDb()
const ui = useUi()
const route = useRoute()
const router = useRouter()
const narrow = useNarrow()

// A janela de lançamento rápido do Electron é outro processo de interface: ela não carrega
// nem grava o banco, só envia lançamentos para a janela principal.
const isQuickWindow = !isWebPreview && window.location.hash.startsWith('#/rapido')
const bare = computed(() => route.meta.bare === true)
const mainEl = ref<HTMLElement | null>(null)
const menuOpen = ref(false)

useTheme(computed(() => store.settings?.theme))

/** Mês da tela atual (Mês, Relatório e Gráficos têm mês; as outras usam o mês corrente). */
const routeKey = computed(() =>
  typeof route.params.key === 'string' ? route.params.key : currentMonthKey()
)
const hasMonth = computed(() => route.name === 'mes' || route.name === 'relatorio')

const nav = computed(() => [
  { to: `/mes/${routeKey.value}`, label: 'Mês', match: '/mes', icon: CalendarDays },
  { to: `/relatorio/${routeKey.value}`, label: 'Relatório', match: '/relatorio', icon: FileText },
  { to: '/contas-fixas', label: 'Contas fixas', match: '/contas-fixas', icon: Repeat },
  { to: '/metas', label: 'Metas', match: '/metas', icon: Target },
  { to: '/historico', label: 'Histórico', match: '/historico', icon: History },
  { to: `/graficos/${routeKey.value}`, label: 'Gráficos', match: '/graficos', icon: ChartColumn },
  { to: '/fatura', label: 'Fatura', match: '/fatura', icon: ReceiptText }
])
const settingsLink = {
  to: '/configuracoes',
  label: 'Configurações',
  match: '/configuracoes',
  icon: Settings
}
const active = (match: string): boolean => route.path.startsWith(match)

function goMonth(k: string): void {
  void router.push(route.name === 'relatorio' ? `/relatorio/${k}` : `/mes/${k}`)
}

// cada tela começa do topo (a rolagem fica no <main>)
watch(
  () => route.path,
  (to, from) => {
    menuOpen.value = false
    const sameKind = to.split('/')[1] === from?.split('/')[1]
    if (!sameKind) mainEl.value?.scrollTo({ top: 0 })
  }
)

useHotkeys((e) => {
  if (bare.value || store.status !== 'ready' || ui.entryModal.open) return
  if (hasMonth.value && e.altKey && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {
    e.preventDefault()
    goMonth(addMonths(routeKey.value, e.key === 'ArrowLeft' ? -1 : 1))
    return
  }
  if (e.ctrlKey || e.altKey || e.metaKey || isTyping(e)) return
  const k = e.key.toLowerCase()
  if (k === 'n' || k === 'e' || k === 'r') {
    e.preventDefault()
    ui.openEntry(k === 'e' ? 'entrada' : k === 'r' ? 'guardei' : 'gasto', routeKey.value)
  } else if (e.key === '?') {
    e.preventDefault()
    ui.shortcutsOpen = !ui.shortcutsOpen
  }
})

const offs: Array<() => void> = []
onMounted(async () => {
  if (isQuickWindow) {
    const db = await api.db.peek()
    const dark =
      db?.settings.theme === 'dark' ||
      (db?.settings.theme !== 'light' && window.matchMedia('(prefers-color-scheme: dark)').matches)
    document.documentElement.classList.toggle('dark', dark)
    document.documentElement.classList.toggle('light', !dark)
    return
  }
  offs.push(
    api.app.onFlushRequest(() => store.flush()),
    api.app.onNavigate((path) => void router.push(path)),
    api.app.onQuickAdd((entry) => {
      const r = store.addEntry(entry)
      if (r.ok) ui.toast({ message: `Lançamento rápido adicionado em ${monthLabel(r.monthKey)}.` })
      return r
    })
  )
  window.addEventListener('beforeunload', () => store.flushSync())
  await store.init()
})
onBeforeUnmount(() => offs.forEach((off) => off()))
</script>

<template>
  <div v-if="bare" class="h-full">
    <RouterView />
  </div>
  <template v-else>
    <div
      v-if="store.status === 'loading'"
      class="grid h-full place-items-center text-ink-2"
      aria-busy="true"
    >
      Carregando seus dados…
    </div>
    <RecoveryView v-else-if="store.status === 'error'" />
    <div v-else class="flex h-full" :class="narrow ? 'flex-col' : ''">
      <!-- janela larga: navegação lateral só com texto -->
      <aside v-if="!narrow" class="sidebar">
        <div class="brand">
          <img :src="gato" alt="" width="24" height="24" class="brand-icon" />
          Gastos
        </div>
        <nav class="flex flex-col gap-0.5" aria-label="Seções">
          <RouterLink
            v-for="l in nav"
            :key="l.match"
            :to="l.to"
            class="nav-link"
            :aria-current="active(l.match) ? 'page' : undefined"
          >
            <component :is="l.icon" :size="17" :stroke-width="1.75" aria-hidden="true" />
            {{ l.label }}
          </RouterLink>
          <RouterLink
            :to="settingsLink.to"
            class="nav-link mt-4"
            :aria-current="active(settingsLink.match) ? 'page' : undefined"
          >
            <component :is="settingsLink.icon" :size="17" :stroke-width="1.75" aria-hidden="true" />
            {{ settingsLink.label }}
          </RouterLink>
        </nav>
        <div class="mt-auto flex flex-col gap-2 px-3 pb-5">
          <button class="caption text-left hover:text-ink" @click="ui.shortcutsOpen = true">
            Atalhos <kbd class="kbd ml-1">?</kbd>
          </button>
          <SaveIndicator />
        </div>
      </aside>

      <!-- janela estreita: barra no topo -->
      <header v-else class="topbar">
        <MonthSwitcher
          v-if="hasMonth"
          :model-value="routeKey"
          compact
          @update:model-value="goMonth"
        />
        <span v-else class="pl-2 text-[15px] font-semibold">{{ route.meta.title }}</span>
        <div class="relative ml-auto flex gap-2">
          <button
            class="btn-secondary"
            :aria-expanded="menuOpen"
            aria-haspopup="menu"
            @click="menuOpen = !menuOpen"
          >
            Menu
          </button>
          <button class="btn-primary" @click="ui.openEntry('gasto', routeKey)">Lançar</button>
          <div v-if="menuOpen" class="menu" role="menu" @keydown.esc="menuOpen = false">
            <RouterLink
              v-for="l in [...nav, settingsLink]"
              :key="l.match"
              :to="l.to"
              role="menuitem"
              class="nav-link"
              :aria-current="active(l.match) ? 'page' : undefined"
            >
              <component :is="l.icon" :size="17" :stroke-width="1.75" aria-hidden="true" />
              {{ l.label }}
            </RouterLink>
            <div class="px-3 pt-2"><SaveIndicator /></div>
          </div>
        </div>
      </header>

      <main ref="mainEl" class="min-w-0 flex-1 overflow-y-auto" tabindex="-1">
        <p v-if="isWebPreview" class="caption border-b border-line px-6 py-2">
          Prévia no navegador com dados de demonstração. No app instalado os dados ficam num JSON
          local, com backup diário.
        </p>
        <RouterView />
      </main>
    </div>
    <EntryDialog v-if="store.status === 'ready'" />
    <ShortcutsOverlay :open="ui.shortcutsOpen" @close="ui.shortcutsOpen = false" />
  </template>
  <ToastHost />
</template>

<style scoped>
.brand {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 18px 12px 18px;
  font-size: 15px;
  font-weight: 700;
}
/* pixel art: ampliar sem borrar */
.brand-icon {
  border-radius: 5px;
  image-rendering: pixelated;
}
.sidebar {
  display: flex;
  flex-direction: column;
  width: 184px;
  flex-shrink: 0;
  padding: 0 12px;
  border-right: 1px solid var(--line);
}
.nav-link {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 7px 12px;
  border-radius: var(--radius);
  color: var(--text-2);
  text-decoration: none;
}
.nav-link > svg {
  flex-shrink: 0;
  color: var(--text-3);
}
.nav-link:hover > svg,
.nav-link[aria-current='page'] > svg {
  color: var(--text);
}
.nav-link:hover {
  color: var(--text);
}
.nav-link[aria-current='page'] {
  background: var(--surface-2);
  color: var(--text);
  font-weight: 600;
}
.topbar {
  display: flex;
  align-items: center;
  gap: 8px;
  height: 56px;
  padding: 0 12px;
  border-bottom: 1px solid var(--line);
  flex-shrink: 0;
}
.menu {
  position: absolute;
  top: calc(100% + 6px);
  right: 0;
  z-index: 30;
  display: flex;
  flex-direction: column;
  min-width: 200px;
  padding: 6px;
  border: 1px solid var(--line-strong);
  border-radius: 8px;
  background: var(--surface);
}
</style>
