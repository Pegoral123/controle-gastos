<script setup lang="ts">
// Configurações: seções sem card; rótulo + descrição à esquerda, controle à direita.
import { computed, nextTick, onMounted, ref } from 'vue'
import { Copy, PencilLine } from 'lucide-vue-next'
import type { AppInfo, BackupInfo } from '@shared/api'
import type { Category } from '@shared/schema'
import { toCsv } from '@shared/csv'
import { currencyPeriods } from '@shared/currency'
import { currentMonthKey, fullDateLabel, monthLabel } from '@shared/dates'
import { CURRENCIES, CURRENCY_CODES, type Currency } from '@shared/money'
import { api, isWebPreview, resetDemo } from '@/api'
import { useDb } from '@/stores/db'
import { useUi } from '@/stores/ui'
import { plural } from '@/format'
import Seg from '@/components/Seg.vue'
import Switch from '@/components/Switch.vue'
import MoneyInput from '@/components/MoneyInput.vue'
import Modal from '@/components/Modal.vue'

const store = useDb()
const ui = useUi()
const info = ref<AppInfo | null>(null)
const launchAtLogin = ref(false)
const backups = ref<BackupInfo[]>([])
const confirm = ref<{
  title: string
  text: string
  action: string
  run: () => Promise<void>
} | null>(null)
const curMonth = currentMonthKey()

onMounted(async () => {
  info.value = await api.app.info()
  launchAtLogin.value = await api.app.getLaunchAtLogin()
  backups.value = await api.backups.list()
})

const s = computed(() => store.db!.settings)

async function toggleLogin(v: boolean): Promise<void> {
  launchAtLogin.value = await api.app.setLaunchAtLogin(v)
}

// ---------- moeda ----------
const periods = computed(() => (store.db ? currencyPeriods(store.db) : []))
const newCurrencyFrom = ref(curMonth)
const newCurrency = ref<Currency>(store.currencyOf(curMonth) === 'BRL' ? 'EUR' : 'BRL')
const currencyError = ref('')
function periodText(p: { from?: string; to?: string }): string {
  if (!p.from && !p.to) return 'em todos os meses'
  if (!p.from) return `até ${monthLabel(p.to!)}`
  if (!p.to) return `a partir de ${monthLabel(p.from)}`
  return `de ${monthLabel(p.from)} a ${monthLabel(p.to)}`
}
function askCurrency(): void {
  currencyError.value = ''
  const from = newCurrencyFrom.value
  if (!/^\d{4}-\d{2}$/.test(from)) {
    currencyError.value = 'escolha o mês.'
    return
  }
  if (store.currencyOf(from) === newCurrency.value) {
    currencyError.value = `${monthLabel(from)} já está em ${CURRENCIES[newCurrency.value].name.toLowerCase()}.`
    return
  }
  const affected = store.monthKeysSorted.filter((k) => k >= from).length
  const c = CURRENCIES[newCurrency.value]
  confirm.value = {
    title: `Usar ${c.name.toLowerCase()} a partir de ${monthLabel(from)}`,
    action: 'Trocar moeda',
    text:
      `Os meses antes de ${monthLabel(from)} continuam como estão. De ${monthLabel(from)} em diante, os valores passam a ser mostrados em ${c.name.toLowerCase()} (${c.symbol}). ` +
      'O app não converte valores' +
      (affected
        ? `: os lançamentos que já existem em ${plural(affected, 'mês aberto', 'meses abertos')} a partir daí passam a ser lidos em ${c.name.toLowerCase()}.`
        : '.') +
      ' Depois, confira os valores das contas fixas.',
    run: async () => {
      const r = store.changeCurrency(from, newCurrency.value)
      if (!r.ok) currencyError.value = (r.message ?? '').toLowerCase()
    }
  }
}

// ---------- categorias ----------
const counts = computed(() => {
  const map = new Map<string, number>()
  for (const m of Object.values(store.db?.months ?? {})) {
    for (const e of m.expenses) map.set(e.categoryId, (map.get(e.categoryId) ?? 0) + 1)
  }
  return map
})
const activeCats = computed(() => store.categories.filter((c) => !c.archived))
const archivedCats = computed(() => store.categories.filter((c) => c.archived))
const showArchivedCats = ref(false)
const renaming = ref<string | null>(null)
const newCat = ref({ name: '', kind: 'variavel' as Category['kind'] })

async function startRename(id: string): Promise<void> {
  renaming.value = id
  await nextTick()
  const el = document.getElementById(`cat-name-${id}`) as HTMLInputElement | null
  el?.focus()
  el?.select()
}
function rename(c: Category, v: string): void {
  if (v.trim()) c.name = v.trim()
  renaming.value = null
}
function addCat(): void {
  const name = newCat.value.name.trim()
  const id = store.addCategory(name, newCat.value.kind)
  if (id) {
    ui.toast({ message: `Categoria "${name}" criada.` })
    newCat.value = { name: '', kind: newCat.value.kind }
  }
}

// ---------- dados ----------
const ORIGIN = { daily: 'automático do dia', preserved: '' } as const
function origin(b: BackupInfo): string {
  if (b.kind === 'daily') return ORIGIN.daily
  if (b.fileName.includes('corrompido')) return 'cópia do arquivo com erro'
  if (b.fileName.includes('antes-importar')) return 'antes de importar'
  return 'antes de restaurar'
}
function backupDate(b: BackupInfo): string {
  return b.kind === 'daily'
    ? fullDateLabel(b.date)
    : `${fullDateLabel(b.date.slice(0, 10))} ${b.date.slice(11)}`
}
function size(bytes: number): string {
  return bytes < 1024 ? `${bytes} B` : `${Math.ceil(bytes / 1024)} KB`
}

async function exportCsv(scope: 'mes' | 'ano' | 'tudo'): Promise<void> {
  if (!store.db) return
  const keys = store.monthKeysSorted.filter((k) =>
    scope === 'mes' ? k === curMonth : scope === 'ano' ? k.startsWith(curMonth.slice(0, 4)) : true
  )
  if (!keys.length) {
    ui.toast({ message: 'Não há meses lançados nesse período.' })
    return
  }
  const name =
    scope === 'mes'
      ? `gastos-${curMonth}.csv`
      : scope === 'ano'
        ? `gastos-${curMonth.slice(0, 4)}.csv`
        : 'gastos-completo.csv'
  await store.flush()
  const r = await api.transfer.exportCsv(toCsv(store.db, keys), name)
  if (r.ok) ui.toast({ message: r.path ? `CSV salvo em ${r.path}` : 'CSV exportado.' })
}
async function exportJson(): Promise<void> {
  await store.flush()
  const r = await api.transfer.exportJson()
  if (r.ok) ui.toast({ message: r.path ? `Backup salvo em ${r.path}` : 'Backup exportado.' })
}
function askImport(): void {
  confirm.value = {
    title: 'Importar backup',
    action: 'Escolher arquivo',
    text: 'Os dados atuais serão substituídos pelos do arquivo escolhido. Antes, uma cópia dos dados atuais é guardada na pasta de backups.',
    run: async () => {
      await store.flush()
      const r = await api.transfer.importJson()
      if (r.ok) {
        store.replaceWith(r)
        ui.toast({ message: 'Backup importado.' })
        backups.value = await api.backups.list()
      } else if (r.reason !== 'cancelled')
        ui.toast({ message: r.message, tone: 'error', timeout: 0 })
    }
  }
}
function askRestore(b: BackupInfo): void {
  confirm.value = {
    title: 'Restaurar backup',
    action: 'Restaurar',
    text: `Os dados voltam a ficar como estavam em ${backupDate(b)}. O que foi feito depois sai do app, mas o estado atual fica guardado como cópia na pasta de backups.`,
    run: async () => {
      await store.flush()
      const r = await api.backups.restore(b.fileName)
      if (r.ok) {
        store.replaceWith(r)
        ui.toast({ message: 'Backup restaurado.' })
        backups.value = await api.backups.list()
      } else ui.toast({ message: r.message, tone: 'error', timeout: 0 })
    }
  }
}
async function runConfirm(): Promise<void> {
  const c = confirm.value
  confirm.value = null
  await c?.run()
}
async function copyPath(): Promise<void> {
  if (!info.value) return
  try {
    await navigator.clipboard.writeText(info.value.dataPath)
    ui.toast({ message: 'Caminho copiado.' })
  } catch {
    ui.toast({ message: 'Não consegui copiar.', tone: 'error' })
  }
}
function demoReset(): void {
  resetDemo()
  window.location.reload()
}
</script>

<template>
  <div v-if="store.db" class="page">
    <h1 class="page-title">Configurações</h1>

    <!-- GERAL -->
    <section class="block">
      <h2 class="section-title block-title">Geral</h2>
      <div class="setting">
        <div>
          <div class="setting-label">Tema</div>
          <div class="setting-desc">
            Padrão: o roxo do ícone. Escuro: quase preto, com o mesmo roxo.
          </div>
        </div>
        <Seg
          v-model="s.theme"
          label="Tema"
          :options="[
            { value: 'system', label: 'Padrão' },
            { value: 'light', label: 'Claro' },
            { value: 'dark', label: 'Escuro' }
          ]"
        />
      </div>
      <div class="setting">
        <div>
          <label class="setting-label" for="st-budget">Orçamento mensal de saídas</label>
          <div class="setting-desc">
            Opcional. Com ele, o Mês mostra quanto do orçamento já foi usado.
          </div>
        </div>
        <MoneyInput
          id="st-budget"
          class="w-44"
          lazy
          placeholder="sem limite"
          :currency="store.currencyOf(curMonth)"
          :model-value="s.monthlyBudgetCents ?? null"
          @update:model-value="
            (v) => (v ? (s.monthlyBudgetCents = v) : delete s.monthlyBudgetCents)
          "
        />
      </div>
    </section>

    <!-- MOEDA -->
    <section class="block">
      <h2 class="section-title block-title">Moeda</h2>
      <p class="setting-desc px-2 pt-3">
        Cada mês é lido na moeda do seu período. O app não converte valores.
      </p>
      <table class="data-table mt-2">
        <tbody>
          <tr v-for="p in periods" :key="p.from ?? 'inicio'">
            <td class="w-14 font-semibold">{{ CURRENCIES[p.currency].symbol }}</td>
            <td>
              {{ CURRENCIES[p.currency].name }}
              <span class="text-ink-2">· {{ periodText(p) }}</span>
            </td>
            <td class="num">
              <button v-if="p.from" class="btn-text h-7" @click="store.removeCurrency(p.from)">
                Remover troca
              </button>
            </td>
          </tr>
        </tbody>
      </table>
      <form class="flex flex-wrap items-end gap-3 px-2 pt-4" @submit.prevent="askCurrency">
        <div>
          <label class="label" for="st-cur-from">Trocar a partir de</label>
          <input id="st-cur-from" v-model="newCurrencyFrom" type="month" class="field w-48" />
        </div>
        <div>
          <label class="label" for="st-cur">Para</label>
          <select id="st-cur" v-model="newCurrency" class="field w-40">
            <option v-for="code in CURRENCY_CODES" :key="code" :value="code">
              {{ CURRENCIES[code].name }} ({{ CURRENCIES[code].symbol }})
            </option>
          </select>
        </div>
        <button type="submit" class="btn-secondary h-9">Trocar moeda</button>
        <p v-if="currencyError" class="w-full text-[13px]" role="alert">
          <strong>Erro:</strong> {{ currencyError }}
        </p>
      </form>
    </section>

    <!-- ÁREA DE TRABALHO -->
    <section class="block">
      <h2 class="section-title block-title">Área de trabalho</h2>
      <div class="setting">
        <div>
          <div class="setting-label">Manter na bandeja ao fechar a janela</div>
          <div class="setting-desc">
            O app continua rodando perto do relógio e o atalho global funciona.
          </div>
        </div>
        <Switch v-model="s.closeToTray" label="Manter na bandeja ao fechar a janela" />
      </div>
      <div class="setting">
        <div>
          <div class="setting-label">Iniciar com o Windows</div>
          <div class="setting-desc">
            Abre minimizado na bandeja quando você liga o PC.<template
              v-if="info?.isDev || isWebPreview"
            >
              Disponível só no app instalado.</template
            >
          </div>
        </div>
        <Switch
          :model-value="launchAtLogin"
          label="Iniciar com o Windows"
          :disabled="info?.isDev || isWebPreview"
          @update:model-value="toggleLogin"
        />
      </div>
      <div class="setting">
        <div>
          <div class="setting-label">Lançamento rápido de qualquer lugar</div>
          <div class="setting-desc">
            Abre o mesmo formulário de "Lançar gasto" numa janela pequena, por cima do que você
            estiver fazendo.
          </div>
        </div>
        <div class="flex items-center gap-2 text-[13px] text-ink-2">
          <kbd class="kbd">Ctrl+Alt+G</kbd>
          <span v-if="isWebPreview">só no app instalado</span>
          <span v-else-if="info">{{
            info.shortcutRegistered ? 'ativo' : 'indisponível: outro app usa esse atalho'
          }}</span>
        </div>
      </div>
    </section>

    <!-- CATEGORIAS -->
    <section class="block">
      <div class="block-title flex items-baseline justify-between gap-3">
        <h2 class="section-title">Categorias · {{ activeCats.length }}</h2>
        <span class="caption"
          >Não são apagadas, só arquivadas: os meses antigos continuam certos.</span
        >
      </div>
      <div class="overflow-x-auto">
        <table class="data-table">
          <thead>
            <tr>
              <th scope="col">Nome</th>
              <th scope="col">Tipo</th>
              <th scope="col" class="num">Lançamentos</th>
              <th scope="col"><span class="sr-only">Ações</span></th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="c in activeCats" :key="c.id" class="show-actions cat-row">
              <td>
                <template v-if="renaming === c.id">
                  <label class="sr-only" :for="`cat-name-${c.id}`">Nome da categoria</label>
                  <input
                    :id="`cat-name-${c.id}`"
                    :value="c.name"
                    class="field h-8"
                    maxlength="60"
                    @keydown.enter="(e) => rename(c, (e.target as HTMLInputElement).value)"
                    @keydown.esc="renaming = null"
                    @blur="(e) => rename(c, (e.target as HTMLInputElement).value)"
                  />
                </template>
                <template v-else>{{ c.name }}</template>
              </td>
              <td>
                <label class="sr-only" :for="`cat-kind-${c.id}`">Tipo de {{ c.name }}</label>
                <select :id="`cat-kind-${c.id}`" v-model="c.kind" class="kind-select">
                  <option value="fixa">Fixa</option>
                  <option value="variavel">Variável</option>
                </select>
              </td>
              <td class="num">{{ counts.get(c.id) ?? 0 }}</td>
              <td class="w-px whitespace-nowrap">
                <span class="row-actions justify-end">
                  <button
                    class="icon-btn"
                    :aria-label="`Renomear ${c.name}`"
                    @click="startRename(c.id)"
                  >
                    <PencilLine :size="16" :stroke-width="1.5" />
                  </button>
                  <button class="btn-text h-7" @click="c.archived = true">Arquivar</button>
                </span>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      <form class="flex flex-wrap gap-2 px-2 pt-4" @submit.prevent="addCat">
        <label class="sr-only" for="st-newcat">Nova categoria</label>
        <input
          id="st-newcat"
          v-model="newCat.name"
          class="field min-w-48 flex-1"
          maxlength="60"
          placeholder="Nova categoria"
        />
        <label class="sr-only" for="st-newcat-kind">Tipo da nova categoria</label>
        <select id="st-newcat-kind" v-model="newCat.kind" class="field w-32">
          <option value="variavel">Variável</option>
          <option value="fixa">Fixa</option>
        </select>
        <button type="submit" class="btn-secondary h-9" :disabled="!newCat.name.trim()">
          Adicionar
        </button>
      </form>
      <button
        v-if="archivedCats.length"
        class="btn-text mt-3"
        :aria-expanded="showArchivedCats"
        @click="showArchivedCats = !showArchivedCats"
      >
        Arquivadas ({{ archivedCats.length }}) {{ showArchivedCats ? '▾' : '▸' }}
      </button>
      <p v-else class="caption mt-3 px-2">Arquivadas (0)</p>
      <ul v-if="showArchivedCats">
        <li
          v-for="c in archivedCats"
          :key="c.id"
          class="flex items-center justify-between border-b border-line px-2 py-2.5 text-ink-2"
        >
          <span
            >{{ c.name }}
            <span class="caption"
              >· {{ plural(counts.get(c.id) ?? 0, 'lançamento', 'lançamentos') }}</span
            ></span
          >
          <button class="btn-text" @click="c.archived = false">Reativar</button>
        </li>
      </ul>
    </section>

    <!-- DADOS E BACKUPS -->
    <section class="block">
      <h2 class="section-title block-title">Dados e backups</h2>
      <div class="px-2 pt-4">
        <div class="setting-label mb-2">Onde ficam seus dados</div>
        <div class="flex items-center gap-2">
          <code class="path">{{ info?.dataPath }}</code>
          <button class="icon-btn" aria-label="Copiar caminho" @click="copyPath">
            <Copy :size="16" :stroke-width="1.5" />
          </button>
          <button v-if="!isWebPreview" class="btn-secondary" @click="api.backups.openFolder()">
            Abrir pasta
          </button>
        </div>
        <p class="setting-desc mt-2">
          Um backup por dia, antes da primeira alteração. Ficam os 30 mais recentes. Cópias feitas
          antes de restaurar ou importar nunca são apagadas sozinhas.
        </p>
      </div>
      <div class="setting">
        <div>
          <div class="setting-label">Backup completo</div>
          <div class="setting-desc">
            Arquivo .json com tudo, para guardar ou levar para outro PC.
          </div>
        </div>
        <div class="flex gap-2">
          <button class="btn-secondary" :disabled="isWebPreview" @click="exportJson">
            Exportar
          </button>
          <button class="btn-secondary" :disabled="isWebPreview" @click="askImport">
            Importar
          </button>
        </div>
      </div>
      <div class="setting">
        <div>
          <div class="setting-label">Exportar para Excel</div>
          <div class="setting-desc">Arquivo .csv com os lançamentos do período.</div>
        </div>
        <div class="flex flex-wrap gap-2">
          <button class="btn-secondary" :disabled="isWebPreview" @click="exportCsv('mes')">
            {{ monthLabel(curMonth) }}
          </button>
          <button class="btn-secondary" :disabled="isWebPreview" @click="exportCsv('ano')">
            {{ curMonth.slice(0, 4) }}
          </button>
          <button class="btn-secondary" :disabled="isWebPreview" @click="exportCsv('tudo')">
            Tudo
          </button>
        </div>
      </div>
      <div v-if="!isWebPreview" class="px-2 pt-4">
        <div class="setting-label mb-2">Backups disponíveis</div>
        <p v-if="!backups.length" class="setting-desc">
          O primeiro backup é criado na primeira alteração do dia.
        </p>
        <div v-else class="overflow-x-auto">
          <table class="data-table">
            <thead>
              <tr>
                <th scope="col">Data</th>
                <th scope="col">Origem</th>
                <th scope="col" class="num">Tamanho</th>
                <th scope="col"><span class="sr-only">Ações</span></th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="b in backups" :key="b.fileName">
                <td class="tnum">{{ backupDate(b) }}</td>
                <td class="text-ink-2">{{ origin(b) }}</td>
                <td class="num">{{ size(b.sizeBytes) }}</td>
                <td class="num">
                  <button class="btn-secondary h-7" @click="askRestore(b)">Restaurar</button>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
        <p class="setting-desc mt-2">Antes de restaurar, o app salva uma cópia do estado atual.</p>
      </div>
      <p v-else class="setting-desc px-2 pt-4">
        Prévia no navegador: exportar, importar e backups só no app instalado.
        <button class="underline underline-offset-2" @click="demoReset">
          Restaurar dados de demonstração
        </button>
      </p>
    </section>

    <p class="caption mt-12 text-center">Controle de Gastos · versão {{ info?.version }}</p>

    <Modal :open="!!confirm" :title="confirm?.title ?? ''" :width="440" @close="confirm = null">
      <p class="text-ink-2">{{ confirm?.text }}</p>
      <div class="mt-6 flex justify-end gap-2">
        <button class="btn-text h-9" @click="confirm = null">Cancelar</button>
        <button class="btn-primary h-9" @click="runConfirm">{{ confirm?.action }}</button>
      </div>
    </Modal>
  </div>
</template>

<style scoped>
.page {
  max-width: 760px;
  margin: 0 auto;
  padding: 28px 48px 64px;
}
@media (max-width: 759px) {
  .page {
    padding: 16px 16px 40px;
  }
}
.block {
  margin-top: 40px;
}
.block-title {
  padding: 0 8px 10px;
  border-bottom: 1px solid var(--line-strong);
}
.setting {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 24px;
  padding: 14px 8px;
  border-bottom: 1px solid var(--line);
}
/* o controle da direita não encolhe quando a descrição é longa */
.setting > :last-child {
  flex-shrink: 0;
}
@media (max-width: 559px) {
  .setting {
    flex-direction: column;
    align-items: flex-start;
    gap: 10px;
  }
}
.setting-label {
  font-weight: 600;
}
.setting-desc {
  font-size: 13px;
  color: var(--text-2);
}
.path {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  padding: 8px 12px;
  border: 1px solid var(--border);
  border-radius: var(--radius);
  background: var(--surface);
  font-family: ui-monospace, 'Cascadia Mono', Consolas, monospace;
  font-size: 12px;
}
.kind-select {
  height: 28px;
  padding: 0 4px;
  border: 0;
  border-radius: var(--radius);
  background: transparent;
  color: var(--text-2);
}
.kind-select:hover {
  background: var(--surface-2);
}
.cat-row:hover,
.cat-row:focus-within {
  background: var(--surface);
}
</style>
