# Controle de Gastos — contexto do projeto

App desktop pessoal (Windows) para controle financeiro mensal + relatório do mês (metas e seções de texto).
Substitui um bloco de notas que o usuário preenchia todo mês. Uso individual, offline, dados locais em JSON.
Estado atual: todas as fases implementadas, exceto o importador do .txt antigo (Fase 8, opcional).
Também lê a fatura do cartão em CSV (Nubank e Itaú) e lança o total no mês.

## Stack (não trocar sem perguntar)

- Electron 45 + electron-vite 6 + Vue 3 (Composition API, `<script setup>`) + TypeScript strict
- Pinia (estado), Vue Router (hash mode)
- Tailwind CSS v4 (`@tailwindcss/vite`), componentes próprios, ícones da Lucide (`lucide-vue-next`), fonte Inter local
- Gráficos em HTML/CSS próprios (`ColumnChart.vue`, `CategoryCompare.vue`): sem biblioteca de gráficos
- zod v4 para validar o JSON ao ler e antes de gravar
- Vitest; ESLint (flat config) + Prettier
- electron-builder: instalador NSIS com atalho na área de trabalho e no menu Iniciar (`npm run dist:win`) e
  versão portátil, um `.exe` sem instalar (`npm run dist:portable`). Os dois usam `%APPDATA%\Controle de Gastos`.
  Dá para gerar no Linux (o electron-builder 26 edita o `.exe` com `resedit`, sem Wine).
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
- `schemaVersion` + `migrate()` em `src/shared/migrations.ts` (hoje v5; v1→v2 preenche `dueDate`/`paidAt`
  dos gastos; v2→v3 cria `settings.currencyChanges` vazio; v3→v4 preenche `receivedAt` = `date` das entradas
  já recebidas; v4→v5 marca `completedIn` nas metas cujo último andamento marcado é "Concluí").
- Load com falha (`corrupt` / `invalid` / `future-version`) bloqueia gravações e mostra a tela de recuperação.
- Gravação com debounce de 400 ms (store `db`, watch profundo). Ao fechar: o main pede `app:flush-request` e
  espera até 2,5 s. Rede de segurança: `beforeunload` grava de forma síncrona (`db:saveSync`) se houver pendência.
- Instância única (`requestSingleInstanceLock`).

## Modelo de dados (`src/shared/schema.ts` é a fonte da verdade)

```ts
type Cents = number
interface Db {
  schemaVersion: 5
  settings: { theme: 'system' | 'light' | 'dark'; currencyChanges: { fromMonth: 'YYYY-MM'; currency: 'BRL' | 'EUR' | 'USD' }[]
              monthlyBudgetCents?: Cents; closeToTray: boolean; defaultOtherPayer?: string /* não usado */ }
  categories: { id; name; icon /* emoji */; kind: 'fixa' | 'variavel'; archived: boolean }[]
  recurring: {          // contas e entradas fixas
    id; description; type: 'entrada' | 'saida'; categoryId? /* obrigatório em saída */
    amountCents: Cents; frequency: 'mensal' | 'anual'; dueDay?: 1..31; dueNextMonth?: boolean; month?: 1..12 /* anual */
    startMonth: 'YYYY-MM'; endMonth?: 'YYYY-MM'; active: boolean
  }[]
  goals: { id; title; order: number; deadline?: IsoDate; archived: boolean; createdAt: IsoDate
           completedIn?: 'YYYY-MM' /* mês em que foi marcada "Concluí" */ }[]
  months: Record<'YYYY-MM', {
    incomes:  { id; description; amountCents; date; received: boolean
                receivedAt? /* preenchido ao marcar como recebido */; recurringId?; note? }[]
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
- Marcar um gasto como pago grava `paidAt` = hoje; marcar uma entrada como recebida grava `receivedAt` = hoje.
  Os dois aparecem no selo verde da linha ("pago 01/12"), que troca a data ao clicar; desmarcar apaga.
  Entrada lançada já recebida usa a própria data (nunca no futuro).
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
- Concluir meta (`setGoalStatus`): "Concluí" num mês grava `completedIn` = esse mês; a meta sai dos meses
  abertos seguintes (exceto onde tem andamento ou nota), não entra nos meses criados depois e vai para
  "Concluídas" na aba Metas (com "Reabrir"). Avançou e Parou mantêm a meta ativa. Trocar "Concluí" por outro
  andamento no mesmo mês reabre. Aviso com "Desfazer". Ao carregar, a regra roda de novo (idempotente).
  Reativar uma meta arquivada também limpa `completedIn`.
- Mês fechado fica só leitura e pode ser reaberto; seções vazias não aparecem no resumo.
- "Fechar mês" fica só no Relatório (decisão do usuário). O Mês mostra "Reabrir mês" quando fechado.
- Mês novo não abre sozinho: o usuário escolhe "Abrir com as contas fixas" ou "Abrir vazio".

## Fatura do cartão por CSV (`invoice.ts`, tela `InvoiceView.vue`, store `invoice`)

- Nubank: `date,title,amount`, valor entre aspas com vírgula decimal (`"1.144,00"`, negativo `"- 6,25"`);
  o nome do arquivo traz o vencimento (`Nubank_AAAA-MM-DD.csv`). Itaú: leitura tolerante (separador, cabeçalho
  em português ou sem cabeçalho, `dd/mm/aaaa`, parcela "03/10" no fim) até termos um arquivo real dele.
- Grupos: compras do mês (à vista), parceladas ("Parcela 3/6", com o que falta nas próximas), IOF/taxas/estornos
  e pagamento da fatura anterior (fora do total). Cobrança estornada por inteiro (`Crédito de "X"` do mesmo valor,
  ou IOF positivo e negativo iguais) sai das listas; estorno parcial continua nos ajustes.
- Mês da fatura = mês com mais compras à vista (a fatura de novembro vence em dezembro e fica em novembro).
- Ao ler, o total vai direto para o gasto do cartão do mês (com "Desfazer"): o gasto de Cartão que já cita o
  banco; senão o único de Cartão sem banco ("Fatura do cartão" vira "Fatura Nubank"); senão cria um novo, a pagar.
  Trocar banco ou mês na tela desfaz e lança de novo. As linhas do CSV não são salvas, só o total.

## UX / UI — Painel (Direção B com quadros e ícones)

Base em `docs/REDESIGN-B.md` e mockups em `docs/redesign/`. Onde este arquivo diz diferente, vale este arquivo
(quadros, ícones no menu e verde de "feito" foram pedidos pelo usuário depois do redesign). Regras:

- **Hierarquia por tipografia e espaço.** Quadros (`StatCard.vue`: borda fina, fundo `--surface`, ícone +
  rótulo, valor grande, legenda) só nos resumos do topo: 4 no Mês (Entradas, Saídas, Guardado, Sobra) e 4 na
  Fatura. No Mês o valor é o realizado (recebido, pago, guardado, sobra realizada) e a legenda diz o que falta
  ou a prevista. Nas listas e nas outras telas, sem card. Nada de gradiente, sombra decorativa, ícone em círculo
  ou borda colorida.
- **Nenhum emoji.** O campo `icon` das categorias continua no JSON, mas não é exibido nem editado.
- **Ícones Lucide** (traço 1.5–1.75, 16–17px) em ações (`PencilLine`, `Trash2`, `Search`, `X`,
  `ChevronLeft/Right`, `Copy`), no menu (Mês `CalendarDays`, Relatório `FileText`, Contas fixas `Repeat`,
  Metas `Target`, Histórico `History`, Gráficos `ChartColumn`, Fatura `ReceiptText`, Configurações `Settings`)
  e nos quadros (`ArrowDown`, `ArrowUp`, `Landmark`, `TrendingUp/Down`…). Botão só com ícone tem `aria-label`.
- **Cor de destaque** (`--accent`) em: botão primário, foco, toggle ligado, check marcado, valor da sobra no topo
  do Mês, fatia "livre" da barra. **Verde de "feito"** (`--ok-bg`/`--ok-text`) só no selo de pago/recebido e no
  indicador de salvo (check verde que pulsa a cada gravação). Nada de vermelho/verde para valores de dinheiro.
- **Números** com `tabular-nums`, à direita em listas/tabelas. Negativo = "−" (U+2212) + palavra
  ("Faltam", "(negativo)"). Formatação só por `src/renderer/src/format.ts` (`money`, `plural`, `headline`).
- Tokens em `styles/main.css` (`.dark` / `.light` no `<html>`), Inter embutida (offline). Paleta tirada do ícone
  do gato: destaque roxo (`#a98bf7` no escuro, `#6a3fd1` no claro) e cinzas levemente arroxeados. Texto e
  destaque passam de 4.5:1 sobre `--bg`, `--surface` e `--surface-2`.
- **Temas** (Configurações → Tema): Padrão (roxo escuro, `.dark`), Escuro (quase preto, `.dark.escuro`) e Claro
  (`.light`). Nenhum acompanha o Windows. No JSON os valores continuam `'system' | 'dark' | 'light'` por
  compatibilidade: `'system'` é o Padrão. Quem aplica é `applyTheme` (`composables/theme.ts`), também na janela
  rápida; o fundo inicial da janela (`bg()` no main) segue o tema salvo.
- **Ícone do app**: `build/icon.ico` (instalador e .exe), `resources/icon.ico` (janela e bandeja no Windows),
  `resources/icon.png` / `tray.png` / `tray@2x.png` (outros sistemas) e `src/renderer/src/assets/gato-128.png`
  (marca centralizada no topo da navegação, sem texto, `image-rendering: pixelated`). É pixel art: os tamanhos
  64–256 do .ico são o desenho de 32 px ampliado; ampliar só com vizinho mais próximo.
- **Barra de tarefas (Windows)**: o app usa AppUserModelID próprio, igual ao `appId` do electron-builder
  (`br.jhonathan.controledegastos.app`; no dev, `….dev`, para o electron.exe nunca ficar associado ao ID do app de
  verdade). O ID antigo (`br.jhonathan.controlegastos`) ficou com o ícone do Electron no Windows do usuário e foi
  trocado na 1.2.2 (o instalador NSIS passa a ser outro app para o Windows). O zip portátil não tem atalho no Menu
  Iniciar; por isso a janela principal chama `setAppDetails` com o ícone e o comando do .exe.
- **Frase do topo do Mês** (`headline`): o valor grande é a sobra realizada (recebido − pago − guardado), que
  muda a cada check; o detalhe diz o que falta receber/pagar e quanto sobra no fim (prevista).
- **Rótulos**: gasto = "Categoria · descrição"; reserva = "Guardei/Retirei · descrição" (`labels.ts`).
  Sem descrição (ou com a automática antiga "Guardei"/"Retirada"), só a primeira parte.
- Navegação lateral com ícone + texto (184px): Mês, Relatório, Contas fixas, Metas, Histórico, Gráficos, Fatura ·
  Configurações (rota `/configuracoes`; `/ajustes` e `/config` redirecionam).
  Abaixo de 760px vira barra no topo (mês, Menu, Lançar), seções abertas (dá para recolher), diálogos em
  tela cheia.
  Mínimo da janela: 400px.
- Mês: "Saídas" mostra o que falta pagar, por vencimento; o círculo de check marca como pago com 1 clique e
  leva a linha para "Pagos", com o selo verde do dia. Entradas ficam no lugar, com o selo de recebido.
  Clicar na descrição abre a edição; metas com botões de 1 clique. Todas as seções começam abertas.
- Ações de linha aparecem no hover e no foco (`.row-actions` com largura zero, não `visibility:hidden`,
  para o Tab alcançar os botões).
- Um só formulário de lançar/editar (`EntryForm`) no diálogo e na janela rápida, com abas Gasto · Entrada ·
  Reserva ao lançar (botão "Lançar"). Edição pela descrição ou pelo lápis; excluir com "Desfazer"; confirmação
  (modal) só para restaurar, importar e trocar moeda.
- Atalhos: `N` gasto, `E` entrada, `R` reserva, `Alt+←/→` mês, `Ctrl+Alt+G` global, `Enter` / `Ctrl+Enter` /
  `Esc`, `?` lista de atalhos.
- Bandeja: fechar no X esconde (configurável); menu Abrir / Lançamento rápido / Sair. "Iniciar com o
  Windows" (desligado por padrão) abre com `--hidden`; na versão portátil registra o caminho do `.exe` de
  verdade (`PORTABLE_EXECUTABLE_FILE`), não a pasta temporária onde ele se descompacta.
- Prévia no navegador (`npm run preview:web`): mesma interface, `api/index.ts` troca a ponte por
  localStorage com dados fictícios (`api/demo.ts`).

## Testes

- `src/shared/__tests__/`: dinheiro, datas, cálculos (teste de aceitação com valores FICTÍCIOS), mês, migração, CSV,
  gráficos (`charts.test.ts`), rótulos (`labels.test.ts`), metas (`goals.test.ts`) e fatura (`invoice.test.ts`).
- `src/main/storage/__tests__/`: escrita atômica, rotação de backups, arquivo corrompido, restauração, importação.
- Nunca usar valores reais do usuário em testes ou fixtures.

## Fluxo de trabalho

- Antes de codar algo grande, apresente um plano curto e espere aprovação.
- Ao terminar: `npm run lint`, `npm run typecheck`, `npm test`, e diga como testar manualmente.
- Commits pequenos em português (`feat: ...`, `fix: ...`).
- Não adicionar dependências fora da stack sem justificar.

## Fora do escopo (por enquanto)

Importador do .txt antigo (Fase 8), orçamento por categoria, controle de compras parceladas no modelo de dados
(a Fatura só mostra as parcelas que vêm no CSV), senha/criptografia.
