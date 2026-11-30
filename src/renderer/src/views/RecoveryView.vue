<script setup lang="ts">
// Tela inteira quando o JSON não pôde ser lido. Nada é gravado antes da escolha do usuário;
// restaurar guarda antes uma cópia do arquivo com erro. Lançar fica desabilitado enquanto isso.
import { computed, onMounted, ref } from 'vue'
import type { BackupInfo } from '@shared/api'
import { fullDateLabel } from '@shared/dates'
import { api } from '@/api'
import { useDb } from '@/stores/db'

const store = useDb()
const backups = ref<BackupInfo[]>([])
const busy = ref(false)
const error = ref('')
const details = ref(false)

onMounted(async () => {
  backups.value = await api.backups.list()
})

const err = computed(() => store.loadError)
const line = computed(() => /line (\d+)/.exec(err.value?.message ?? '')?.[1])
const latest = computed(
  () => err.value?.latestBackup ?? backups.value.find((b) => b.kind === 'daily')
)
const others = computed(() =>
  backups.value.filter((b) => b.fileName !== latest.value?.fileName).slice(0, 6)
)

const label = (b: BackupInfo): string =>
  b.kind === 'daily'
    ? fullDateLabel(b.date).slice(0, 5)
    : `${fullDateLabel(b.date.slice(0, 10)).slice(0, 5)} ${b.date.slice(11)}`

async function restore(b: BackupInfo): Promise<void> {
  busy.value = true
  error.value = ''
  const r = await api.backups.restore(b.fileName)
  busy.value = false
  if (r.ok) store.replaceWith(r)
  else error.value = r.message
}
async function importFile(): Promise<void> {
  busy.value = true
  error.value = ''
  const r = await api.transfer.importJson()
  busy.value = false
  if (r.ok) store.replaceWith(r)
  else if (r.reason !== 'cancelled') error.value = r.message
}
</script>

<template>
  <div class="grid min-h-full place-items-center p-6">
    <div v-if="err" class="w-full max-w-lg">
      <h1 class="page-title">
        {{
          err.reason === 'future-version'
            ? 'Estes dados são de uma versão mais nova do app'
            : 'Não consegui ler seus dados'
        }}
      </h1>
      <p class="mt-4 text-[15px] text-ink-2">
        <template v-if="err.reason === 'future-version'"
          >Atualize o Controle de Gastos para abrir este arquivo, ou restaure uma cópia antiga.
        </template>
        <template v-else-if="line"
          >O arquivo financas.json tem um erro na linha {{ line }}.
        </template>
        <template v-else-if="err.reason === 'corrupt'"
          >O arquivo financas.json está danificado.
        </template>
        <template v-else>O arquivo financas.json tem um campo fora do formato esperado. </template>
        <strong class="text-ink">Nada foi apagado.</strong>
        O app guarda uma cópia automática por dia, e antes de restaurar salva uma cópia do arquivo
        com erro.
      </p>

      <p v-if="error" class="mt-4 text-[13px]" role="alert"><strong>Erro:</strong> {{ error }}</p>

      <div class="mt-6 flex flex-wrap gap-2">
        <button v-if="latest" class="btn-primary h-9" :disabled="busy" @click="restore(latest)">
          Restaurar cópia de {{ label(latest) }}
        </button>
        <button class="btn-secondary h-9" @click="api.backups.openFolder()">Abrir pasta</button>
        <button class="btn-secondary h-9" :aria-expanded="details" @click="details = !details">
          Detalhes técnicos
        </button>
      </div>
      <p v-if="!latest" class="caption mt-3">Ainda não existe nenhuma cópia automática.</p>

      <p v-if="others.length" class="caption mt-4">
        Outras cópias:
        <template v-for="(b, i) in others" :key="b.fileName">
          <span v-if="i"> · </span>
          <button
            class="underline underline-offset-2 hover:text-ink"
            :disabled="busy"
            @click="restore(b)"
          >
            {{ label(b) }}
          </button>
        </template>
      </p>
      <p class="caption mt-2">
        Tem um backup exportado?
        <button
          class="underline underline-offset-2 hover:text-ink"
          :disabled="busy"
          @click="importFile"
        >
          Importar arquivo .json
        </button>
      </p>

      <pre
        v-if="details"
        class="mt-4 overflow-x-auto rounded-[6px] border border-line-strong p-3 text-xs whitespace-pre-wrap text-ink-2"
        >{{ err.message }}</pre>
    </div>
  </div>
</template>
