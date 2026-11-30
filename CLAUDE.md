# Controle de Gastos — contexto do projeto

App desktop pessoal (Windows) para controle financeiro mensal + relatório do mês (metas e seções de texto).
Substitui um bloco de notas que o usuário preenchia todo mês. Uso individual, offline, dados locais em JSON.
Estado atual: todas as fases implementadas, exceto o importador do .txt antigo (Fase 8, opcional).

## Stack (não trocar sem perguntar)

- Electron 45 + electron-vite 6 + Vue 3 (Composition API, `<script setup>`) + TypeScript strict
- Pinia (estado), Vue Router (hash mode)
- Tailwind CSS v4 (`@tailwindcss/vite`), componentes próprios, ícones da Lucide (`lucide-vue-next`), fonte Inter local
- Gráficos em HTML/CSS próprios (`ColumnChart.vue`, `CategoryCompare.vue`): sem biblioteca de gráficos
- zod v4 para validar o JSON ao ler e antes de gravar
- Vitest; ESLint (flat config) + Prettier
- electron-builder (NSIS com atalho na área de trabalho e no menu Iniciar)
- O pacote `electron` 45 não baixa o programa no `npm install`, só traz o comando `install-electron`:
  o script `postinstall` do `package.json` chama esse comando.
- Dependência de produção: só `zod` (o main usa em tempo de execução). O resto vai compilado na interface.

## Regras de arquitetura

- Segurança Electron: `contextIsolation: true`, `nodeIntegration: false`, `sandbox: true`. Navegação e
  `window.open` bloqueados. O renderer só fala com o disco via preload (`window.api`, contrato em `src/shared/api.ts`).
- O main só aceita gravação (`db:save`, `db:saveSync`, restaurar, importar) vinda da janela principal.
  A janela rápida envia lançamentos com `quick:submit`; a principal aplica e grava.
- Lógica de negócio em `src/shared/` como funções puras e testadas. Nada de Electron ou Vue ali.
- Dinheiro SEMPRE em centavos (inteiro). Formatação só na exibição (`src/shared/money.ts`).
- Valores derivados (totais, sobra, % comprometido, reserva acumulada) são CALCULADOS (`calc.ts`), nunca salvos.
- Datas como texto `YYYY-MM-DD` e meses `YYYY-MM`. Toda conta de data passa por `src/shared/dates.ts`
  (nunca `new Date('YYYY-MM-DD')`, que é lido como UTC).
- A interface roda em pt-BR (`app.commandLine.appendSwitch('lang', 'pt-BR')`), então campos de data mostram dd/mm/aaaa.

## Persistência (JSON local) — `src/main/storage/store.ts`

- Arquivo: `app.getPath('userData')/data/financas.json`. Em desenvolvimento (`!app.isPackaged`): `data-dev/`.
- Escrita atômica: `.tmp` + fsync + `rename` (com nova tentativa se o Windows segurar o arquivo).
- Backup diário antes da primeira gravação do dia em `backups/financas-YYYY-MM-DD.json`; ficam os 30 mais recentes.
- Cópias preservadas (nunca apagadas pela rotação): `financas-corrompido-*`, `financas-antes-restaurar-*`,
  `financas-antes-importar-*`.
- `schemaVersion` + `migrate()` em `src/shared/migrations.ts` (hoje v3; v1→v2 preenche `dueDate`/`paidAt`
  dos gastos; v2→v3 cria `settings.currencyChanges` vazio).
- Load com falha (`corrupt` / `invalid` / `future-version`) bloqueia gravações e mostra a tela de recuperação.
- Gravação com debounce de 400 ms (store `db`, watch profundo). Ao fechar: o main pede `app:flush-request` e
  espera até 2,5 s. Rede de segurança: `beforeunload` grava de forma síncrona (`db:saveSync`) se houver pendência.
- Instância única (`requestSingleInstanceLock`).

## Modelo de dados (`src/shared/schema.ts` é a fonte da verdade)

```ts
type Cents = number
interface Db {
  schemaVersion: 3
  settings: { theme: 'system' | 'light' | 'dark'; currencyChanges: { fromMonth: 'YYYY-MM'; currency: 'BRL' | 'EUR' | 'USD' }[]
              monthlyBudgetCents?: Cents; closeToTray: boolean; defaultOtherPayer?: string /* não usado */ }
  categories: { id; name; icon /* emoji */; kind: 'fixa' | 'variavel'; archived: boolean }[]
  recurring: {          // contas e entradas fixas
    id; description; type: 'entrada' | 'saida'; categoryId? /* obrigatório em saída */
    amountCents: Cents; frequency: 'mensal' | 'anual'; dueDay?: 1..31; dueNextMonth?: boolean; month?: 1..12 /* anual */
    startMonth: 'YYYY-MM'; endMonth?: 'YYYY-MM'; active: boolean
  }[]
  goals: { id; title; order: number; deadline?: IsoDate; archived: boolean; createdAt: IsoDate }[]
  months: Record<'YYYY-MM', {
    incomes:  { id; description; amountCents; date; received: boolean; recurringId?; note? }[]
    expenses: { id; description; categoryId; amountCents
                date        /* dia do lançamento */
                dueDate?    /* vencimento; pode ser em outro mês (fatura de novembro vence em dezembro) */
                status: 'pendente' | 'pago'; paidAt? /* preenchido ao marcar como pago */
                paidBy: 'eu' | 'outro'; paidByName?; recurringId?; note? }[]
    savings:  { id; description; amountCents; date; type: 'deposito' | 'retirada' }[]
    goalChecks: { goalId; status: 'sem_avanco' | 'avancou' | 'concluida' | 'pausada'; note }[]
    journal: { sections: { id; title; text }[]; updatedAt? }
    closed: boolean
    createdAt: string
  }>
}
```

Categorias não têm cor salva e os gráficos não usam cor por categoria: tudo em cinza (`--bar-out`,
`--bar-save`), identidade por legenda, texto e tabela.

Rótulo de um gasto nas listas (`labels.ts`): categoria primeiro, depois a descrição ("Cartão · Fatura de
novembro"). Descrição vazia ou igual à categoria mostra só a categoria. A descrição é opcional.

Regras de cálculo (`calc.ts`):

- entradas previstas = todas; recebidas = `received`.
- saídas = gastos com `paidBy === 'eu'` (previstas = todos; pagas = `status === 'pago'`).
- pago por outros = aparece no mês, fora das saídas.
- guardado = depósitos − retiradas; reserva acumulada = soma do guardado de todos os meses até o exibido.
- sobra prevista = entradas previstas − saídas previstas − guardado (realizada usa recebidas e pagas).
- A sobra não passa de um mês para o outro.
- Médias de comparação usam só meses com lançamentos e na mesma moeda (`previousMonthKeys`): mês aberto e
  vazio não entra (puxaria a média para baixo).

Gráficos (`charts.ts`, tela `ChartsView.vue`):

- "Gastos" = `paidBy === 'eu'`, pagos ou a pagar (o mesmo que as saídas previstas). Fixas × variáveis pelo
  `kind` da categoria.
- Mês de referência na rota (`/graficos/YYYY-MM`); sem lançamentos, cai no último mês com dados antes dele.
- Uma base só na tela ("Comparar com": média dos 3 meses anteriores com dados, ou o mês anterior com dados):
  a frase do topo, a lista por categoria e as linhas tracejadas dos gráficos usam a mesma base.
- Gráficos mês a mês só com 2+ meses com dados, só meses com dados e só na moeda do mês de referência.
  Clicar numa coluna (ou setas) troca o mês de referência; cada gráfico tem "Ver em tabela".

## Moeda por período (`currency.ts`)

- Real até a primeira troca. Cada troca vale a partir de um mês (`currencyFor(db, key)`); trocas redundantes
  são limpas. Três moedas: BRL, EUR, USD. Formatação sempre no padrão brasileiro (`formatMoney`).
- SEM conversão: os valores de um mês são lidos na moeda daquele mês. Contas fixas não têm moeda própria.
- Nunca somar ou comparar meses de moedas diferentes: reserva acumulada é por moeda
  (`savedAccumulatedByCurrency`), a média de comparação usa só meses da mesma moeda, o Histórico mostra uma
  moeda por vez (filtro) e o CSV tem a coluna Moeda.

## Ciclo de vida do mês (`month.ts`)

- O mês é criado uma vez (`createMonth`), com as contas fixas que se aplicam (ativas, dentro de início/fim,
  anuais só no mês certo; dia 31 ajustado ao fim do mês), metas não arquivadas como "sem avanço" e as seções
  "Relato do mês" e "Problemas para mitigar". Também dá para abrir vazio.
- O mês de um lançamento é escolhido explicitamente (`QuickEntry.monthKey`, padrão = mês exibido).
  Nenhuma data (lançamento, vencimento, pagamento) muda o mês. Lançar num mês ainda não aberto cria esse mês.
  Mês fechado recusa lançamentos.
- Cadastrar, editar, pausar ou excluir uma conta fixa sincroniza os meses abertos
  (`syncRecurringToOpenMonths`): adiciona onde falta, atualiza o que está a pagar/a receber e remove o que
  ainda está a pagar se a conta foi pausada ou excluída. Meses fechados e lançamentos pagos não mudam.
  Aviso com "Desfazer".
- Marcar um gasto como pago grava `paidAt` = hoje (editável no selo "pago em"); desmarcar apaga.
- Alertas de vencimento usam `dueDate` (gasto sem vencimento não gera alerta).
- "Transformar em conta fixa" cria a conta a partir do mês seguinte e liga o lançamento original.
- Meta nova entra nos meses abertos a partir do mês atual. Categorias são só arquivadas, nunca apagadas.
- Metas (`goals.ts`): arquivar tira a meta dos meses abertos a partir do mês atual, exceto onde o registro
  já tem andamento (status ≠ "sem avanço") ou nota: ali fica como histórico, com "arquivada" ao lado do
  título no Mês, no Relatório e no texto copiado. Meses anteriores e fechados não mudam. A mesma regra roda
  ao carregar os dados (idempotente). "Desfazer" devolve os registros nas mesmas posições; Reativar põe a
  meta no fim e a recoloca nos meses abertos como "sem avanço".
- Excluir meta apaga a meta e os registros dela em todos os meses, inclusive fechados (sem `goalCheck`
  órfão). Sem modal: aviso com "Desfazer", que devolve tudo nas mesmas posições.
- Mês fechado fica só leitura e pode ser reaberto; seções vazias não aparecem no resumo.

## UX / UI — Direção B (Painel)

Spec completo em `docs/REDESIGN-B.md`, mockups em `docs/redesign/`. Regras que não se negociam:

- **Hierarquia por tipografia e espaço**, não por cor ou ícone. Sem cards, gradiente, sombra decorativa,
  ícone em círculo ou borda colorida.
- **Nenhum emoji.** O campo `icon` das categorias continua no JSON, mas não é exibido nem editado.
- **Ícones só em ações** (Lucide, traço 1.5, 16px): `PencilLine`, `Trash2`, `Search`, `X`, `ChevronLeft/Right`,
  `Copy`. O resto é texto. Botão só com ícone tem `aria-label`.
- **Uma cor de destaque** (`--accent`) só em: botão primário, foco, toggle ligado, valor da sobra no topo do
  Mês, fatia "livre" da barra (e item ativo da navegação, se precisar). Nada de vermelho/verde para dinheiro.
- **Números** com `tabular-nums`, à direita em listas/tabelas. Negativo = "−" (U+2212) + palavra
  ("Faltam", "(negativo)"). Formatação só por `src/renderer/src/format.ts` (`money`, `plural`, `headline`).
- Tokens em `styles/main.css` (`.dark` / `.light` no `<html>`), Inter embutida (offline).
- Navegação lateral só com texto (184px): Mês, Relatório, Contas fixas, Metas, Histórico, Gráficos · Ajustes.
  Abaixo de 760px vira barra no topo (mês, Menu, Lançar), seções recolhidas, diálogos em tela cheia.
  Mínimo da janela: 400px.
- Ações de linha aparecem no hover e no foco (`.row-actions` com largura zero, não `visibility:hidden`,
  para o Tab alcançar os botões).
- Um só formulário de lançar/editar (`EntryForm`) no diálogo e na janela rápida. Edição pelo lápis;
  excluir com "Desfazer"; confirmação (modal) só para restaurar, importar e trocar moeda.
- Atalhos: `N` lançar, `Alt+←/→` mês, `Ctrl+Alt+G` global, `Enter` / `Ctrl+Enter` / `Esc`, `?` lista de atalhos.
- Bandeja: fechar no X esconde (configurável); menu Abrir / Lançamento rápido / Sair. "Iniciar com o
  Windows" (desligado por padrão) abre com `--hidden`.
- Prévia no navegador (`npm run preview:web`): mesma interface, `api/index.ts` troca a ponte por
  localStorage com dados fictícios (`api/demo.ts`).

## Testes

- `src/shared/__tests__/`: dinheiro, datas, cálculos (teste de aceitação com valores FICTÍCIOS), mês, migração, CSV,
  gráficos (`charts.test.ts`), rótulos (`labels.test.ts`) e metas (`goals.test.ts`).
- `src/main/storage/__tests__/`: escrita atômica, rotação de backups, arquivo corrompido, restauração, importação.
- Nunca usar valores reais do usuário em testes ou fixtures.

## Fluxo de trabalho

- Antes de codar algo grande, apresente um plano curto e espere aprovação.
- Ao terminar: `npm run lint`, `npm run typecheck`, `npm test`, e diga como testar manualmente.
- Commits pequenos em português (`feat: ...`, `fix: ...`).
- Não adicionar dependências fora da stack sem justificar.

## Fora do escopo (por enquanto)

Importador do .txt antigo (Fase 8), orçamento por categoria, compras parceladas, senha/criptografia.
