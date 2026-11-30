# Redesign do front — Direção B (Painel)

> Prompt para o Claude Code. Coloque este arquivo na raiz do repositório e os prints das telas em `docs/redesign/`.
> Comece com: **"Leia REDESIGN-B.md inteiro e faça só a Fase 0. Não escreva código ainda."**

---

## 1. Contexto

Este é um app desktop de controle de gastos mensais. Os dados ficam num JSON local e já existe um sistema de backup diário. O app funciona: **o objetivo é só refazer o front**, saindo de um visual de template (um card para cada número, emoji em toda linha, ícone em todo bloco) para a **Direção B — Painel**:

- A tela do mês abre com **uma frase grande que responde "quanto sobra"**.
- Logo abaixo fica **o que precisa de ação** (contas a pagar).
- Depois vem o contexto (metas e para onde foi o dinheiro).
- Hierarquia feita com **tipografia e espaçamento**, e não com cor ou ícone.

Referência visual em `docs/redesign/`:

| Arquivo | Tela |
|---|---|
| `B-principal.png` | Mês, janela grande |
| `B-compacta.png` | Mês, janela estreita |
| `B-lancar.png` | Diálogo de lançar gasto (grande e compacto) |
| `B-relatorio.png` | Relatório do mês e gestão de metas |
| `B-estados.png` | Vazio, muitos dados (mês negativo) e erro |
| `B-ajustes.png` | Ajustes (configurações) |

Contas fixas e Histórico não têm mockup: siga as especificações da seção 6 e os mesmos padrões.

---

## 2. Regras que não se negociam

1. **Não mude o formato do JSON** e não mude a lógica de cálculo, exceto os bugs da seção 8. Se alguma tela precisar de um campo novo, **pare e me pergunte**, explicando a migração.
2. **Nenhum emoji na interface.** O campo de emoji das categorias continua no JSON, mas não é exibido. Também sai o seletor de emoji em "Nova categoria".
3. **Ícones só em ações**, todos da **Lucide** (o pacote do framework do projeto), traço 1.5, tamanho 16. A lista fechada é: editar (`pencil-line`), excluir (`trash-2`), buscar (`search`), fechar (`x`), mês anterior/próximo (`chevron-left`/`chevron-right`) e copiar (`copy`). Todo o resto é texto: navegação, títulos de seção, botões de exportar/importar, status. Botão só com ícone precisa de `aria-label`.
4. **Uma cor de destaque** (`--accent`), usada **somente** em: botão primário, foco, toggle ligado, o valor da sobra no topo do Mês, a fatia "livre" da barra e o item ativo da navegação. Nada de vermelho/verde para dinheiro.
5. **Números:** fonte com `font-variant-numeric: tabular-nums`, alinhados à direita em listas e tabelas. **Negativo = sinal de menos tipográfico (U+2212 "−") + palavra** ("Faltam", "negativo"), nunca só cor.
6. **Sem** gradiente, glassmorphism, sombra decorativa, card dentro de card, ícone em círculo colorido ou borda colorida na lateral.
7. **Sem libs novas** além da Lucide e da fonte Inter. Empacote a Inter **localmente** (woff2), porque o app é offline.
8. **Acessibilidade:** `<button>` de verdade, `<label>` em todo input, foco visível (anel de 2px em `--accent`), contraste mínimo de 4.5:1 e toggles com texto "Ligado/Desligado" ao lado.

---

## 3. Tokens

Use variáveis CSS e substitua todas as cores fixas no código por elas. O tema segue o ajuste existente (Sistema / Claro / Escuro).

```css
:root,
:root[data-theme="dark"] {
  --bg: #121212;
  --surface: #181818;      /* linha em hover, campo de texto grande */
  --surface-2: #1E1E1E;    /* item ativo da nav, segmento selecionado */
  --line: #222222;         /* divisória entre linhas */
  --line-strong: #2A2A2A;  /* divisória sob título de seção */
  --border: #333333;       /* borda de input e botão secundário */
  --text: #EDEDED;
  --text-2: #A1A1A1;       /* secundário */
  --text-3: #8C8C8C;       /* legenda, 12px */
  --accent: #34C3A0;
  --on-accent: #0B1F1A;
  --bar-out: #5E5E5E;      /* barra: saídas */
  --bar-save: #9A9A9A;     /* barra: reserva */
}
:root[data-theme="light"] {
  --bg: #FAFAF9;
  --surface: #FFFFFF;
  --surface-2: #F0F0EE;
  --line: #E7E7E5;
  --line-strong: #DADAD7;
  --border: #CFCFCC;
  --text: #171717;
  --text-2: #525252;
  --text-3: #6B6B6B;
  --accent: #0B7A63;
  --on-accent: #FFFFFF;
  --bar-out: #8A8A8A;
  --bar-save: #C4C4C4;
}

:root {
  --font: "Inter", system-ui, sans-serif;
  --fs-display: 40px;  /* só a frase do topo do Mês */
  --fs-title: 28px;    /* título de página */
  --fs-body: 14px;
  --fs-small: 12px;
  --space: 8px;        /* tudo em múltiplos de 8 (4 só em ajuste fino) */
  --radius: 6px;
}
.num { font-variant-numeric: tabular-nums; text-align: right; white-space: nowrap; }
.section-title {      /* "A PAGAR · 6", "METAS", "GERAL" */
  font-size: var(--fs-small); font-weight: 600; letter-spacing: .06em;
  text-transform: uppercase; color: var(--text-2);
  padding-bottom: 10px; border-bottom: 1px solid var(--line-strong);
}
```

---

## 4. Formatação de dinheiro e a frase do topo

Centralize tudo num único módulo, por exemplo `format.ts`. Nenhuma tela deve formatar número por conta própria.

```ts
const nf = new Intl.NumberFormat("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const MINUS = "−";

/** money(-300) → "−300,00" | money(182, {sign:true}) → "+182,00" | money(182, {currency:true}) → "R$ 182,00" */
export function money(v: number, o: { sign?: boolean; currency?: boolean } = {}) {
  const s = v < 0 ? MINUS : o.sign && v > 0 ? "+" : "";
  return `${s}${o.currency ? "R$ " : ""}${nf.format(Math.abs(v))}`;
}

export function plural(n: number, um: string, varios: string) {
  return `${n} ${n === 1 ? um : varios}`;   // plural(1,"lançamento","lançamentos")
}

/** Frase do topo da tela Mês. */
export function headline(m: { sobraPrevista: number; faltaPagar: number; contasAPagar: number }) {
  const neg = m.sobraPrevista < 0;
  return {
    verbo: neg ? "Faltam" : "Sobram",
    valor: money(Math.abs(m.sobraPrevista), { currency: true }),     // fica em --accent só quando positivo
    detalhe: neg
      ? `O previsto passou da renda em ${money(m.sobraPrevista)} (negativo).`
      : m.contasAPagar === 0
        ? "Tudo pago este mês."
        : `Se você pagar ${plural(m.contasAPagar, "a conta prevista", "as contas previstas")}. Ainda falta pagar ${money(m.faltaPagar, { currency: true })}.`,
  };
}
```

Convenções:
- Em tabelas e listas, o cabeçalho diz "Valor (R$)" e as células não repetem "R$".
- Na lista "A pagar", os valores aparecem sem sinal, porque o título já diz que são saídas.
- O sinal (+/−) só aparece quando a linha mistura entradas e saídas, ou quando é saldo.

---

## 5. Estrutura geral (shell)

- **Navegação lateral só com texto**, 184px: Mês, Relatório, Contas fixas, Metas, Histórico e, separado, Ajustes. Embaixo fica "Salvo às HH:MM". Sem ícones.
- **Remova a caixa "Atalhos" fixa.** Os atalhos passam a abrir com `?` (sobreposição simples) e aparecem como dica no botão "Lançar gasto  N".
- Conteúdo com largura consistente em todas as telas: Mês usa a área toda, com `padding: 28px 48px`. Relatório e Ajustes usam uma coluna de leitura com `max-width: 720–760px` centralizada.
- **Janela estreita (< 760px):** a navegação lateral vira uma barra no topo com mês, "Menu ▾" e "Lançar". Os blocos se empilham, e as seções que não são "A pagar" ficam recolhidas (título + total + ▸).

---

## 6. Telas

### 6.1 Mês (`B-principal.png`)

1. Topo: `‹ Novembro 2026 ›` à esquerda e o botão primário **Lançar gasto `N`** à direita.
2. **Frase** (`--fs-display`, peso 700): "Sobram **R$ 182,00** este mês", com o detalhe da seção 4 abaixo em `--text-2`.
3. Linha com três números pequenos: Entrou / Saiu / Guardou. **Não usar cards.**
4. Barra de proporção da renda: saídas (`--bar-out`), reserva (`--bar-save`) e livre (`--accent`), com o texto das porcentagens embaixo. Se as saídas passarem da renda, a barra fica cheia e com contorno tracejado, e o texto avisa.
5. Se houver orçamento definido em Ajustes, mostre uma linha "Orçamento: usado X de Y" abaixo dos números.
6. Duas colunas (empilham na janela estreita):
   - **Esquerda:** `A PAGAR · n` com o total, em lista `data | descrição | valor`. No hover aparecem "Marcar pago", editar e excluir. Depois vêm `ENTRADAS · n` e uma linha "Pagos: …" (recolhível). Um gasto pago por outra pessoa mostra "pago por Avó" em `--text-3`.
   - **Direita:** `METAS DE <MÊS>`, com cada meta e o seletor de andamento, e `PARA ONDE FOI`, com categoria, valor, % e uma barra fina **cinza** (sem cor por categoria).
7. **Remover:** os 4 cards, o painel duplicado "Para onde foi o dinheiro" com ícones, e a coluna de categoria quando ela é igual ao nome.

### 6.2 Lançar gasto (`B-lancar.png`)

- Diálogo de 480px sobre o Mês. Na janela estreita, vira tela cheia com "← Voltar".
- Ordem dos campos: **Valor** (grande, já focado) → **Descrição** (com autocomplete do que já foi lançado; a categoria usada da última vez é sugerida e o texto explica isso) → **Categoria** + **Data** (padrão: hoje) → **Situação**: `A pagar | Pago | Pago por outra pessoa` (este último mostra o nome padrão de Ajustes).
- `Enter` salva, `Ctrl+Enter` salva e abre outro, `Esc` fecha.
- Erro aparece **no campo**, em texto: "O valor precisa ser maior que zero."
- A janela de **lançamento rápido (Ctrl+Alt+G)** usa **o mesmo componente** no layout compacto.

### 6.3 Relatório do mês (`B-relatorio.png`, parte de cima)

Coluna de leitura com:
- título "Relatório de novembro" e o estado (aberto/fechado);
- uma frase montada pelos números;
- a tabela **Números** (mês atual × anterior × diferença; "—" quando não há dado);
- **Metas**, com o andamento do mês e uma nota curta;
- **Como foi o mês** (texto livre).

Ações: "Copiar texto" e **Fechar mês** (primário). "Copiar texto" gera texto puro, no formato do antigo bloco de notas:

```
NOVEMBRO 2026
Entrou: R$ 2.350,00 | Saiu: R$ 1.868,00 | Guardou: R$ 300,00 | Sobrou: R$ 182,00

Gastos
- Cartão: R$ 1.300,00
- Luz: R$ 250,00
...

Metas
- Melhorar de emprego: avançou

Como foi o mês
<texto>
```

### 6.4 Metas (`B-relatorio.png`, parte de baixo)

- Tabela `Meta | Prazo | <3 últimos meses> | ações`. O andamento de cada mês aparece **escrito** ("avançou", "parou", "concluí", "—"), sem cor nem ícone.
- "+ Nova meta" e "Arquivadas (n) ▸".
- Se o JSON hoje só guarda "avançou", **pergunte antes** de adicionar "parou/concluí".

### 6.5 Contas fixas (sem mockup)

- Mesmo padrão de lista do Mês, em duas seções: `ENTRADAS FIXAS` e `CONTAS FIXAS`. Cada linha tem `nome | dia N | categoria | valor | toggle "Ativa/Pausada"`.
- Topo com uma frase: "Suas fixas somam R$ X. Livres depois delas: R$ Y."
- **Renomeie "Sobra antes dos variáveis" para "Livre depois das fixas"**, porque hoje esse nome briga com o "Sobra" do Mês.

### 6.6 Histórico (sem mockup)

- **A tabela vem primeiro:** `Mês | Entrou | Saiu | Guardou | Sobrou`, um mês por linha, mais recente no topo, com totais no rodapé.
- O gráfico é opcional e só aparece com **2 ou mais meses com dados**. Use **barras** (não linhas) e só para meses com dados. Nunca desenhe meses futuros nem meses vazios como zero.
- "Sobra média" considera só os meses com dados, e o texto diz quantos foram ("média de 1 mês").

### 6.7 Ajustes (`B-ajustes.png`)

Seções sem card, cada uma com título (`.section-title`) e linhas `rótulo + descrição` à esquerda e controle à direita:
- **Geral:** Tema (segmentado), Orçamento mensal (campo com R$ e placeholder "sem limite") e "Quem costuma pagar contas por você".
- **Área de trabalho:** Manter na bandeja, Iniciar com o Windows (toggles com texto) e Lançamento rápido (`Ctrl+Alt+G`, estado em texto e botão "Alterar").
- **Categorias:** tabela `Nome | Tipo ▾ | Lançamentos (número à direita) | ações no hover`, com "Renomear" (ícone de editar) e "Arquivar" (texto). Embaixo: input "Nova categoria" + Tipo + "Adicionar", e "Arquivadas (n) ▸". **Sem emoji e sem seletor de emoji.**
- **Dados e backups:** caminho em fonte monoespaçada com botão copiar (ícone) e "Abrir pasta"; o texto atual sobre os backups; "Backup completo: Exportar / Importar"; "Exportar para Excel: <Mês> / <Ano> / Tudo"; e a tabela de backups `Data | Origem | Tamanho | Restaurar`.
- Rodapé com a versão.

---

## 7. Estados (`B-estados.png`)

- **Vazio (primeiro uso):** "Novembro ainda está em branco", seguido de 3 passos numerados (renda, contas fixas, primeiro gasto). Metas e "Para onde foi" **não aparecem** enquanto estiverem vazios: nada de zeros na tela.
- **Muitos dados:** "A pagar" mostra os 5 próximos por vencimento + "Ver todas as N →". "Para onde foi" mostra as 5 maiores + "Outras N categorias · valor". Listas longas com virtualização ou paginação simples.
- **Mês negativo:** "Faltam R$ 340,00", com o detalhe "O previsto passou da renda em −340,00 (negativo)."
- **Erro ao ler o JSON:** tela inteira, sem quebrar o app. Ela diz "Não consegui ler seus dados", o arquivo e a linha do erro quando der, e "**Nada foi apagado.**" Ações: **Restaurar backup de <data do mais recente>** (primário; usa o sistema de backup que já existe e salva antes uma cópia do arquivo corrompido), "Abrir pasta" e "Detalhes técnicos". Enquanto isso, lançar fica desabilitado.

---

## 8. Bugs para corrigir junto

1. Histórico: o gráfico liga Out (sem dados) e Dez (futuro) a Nov como se fossem zero.
2. "Sobra média por mês" divide por meses vazios (182 ÷ 3 = 60,67).
3. "Gastos por categoria — só o que você pagou" mostra valores mesmo sem nada marcado como pago. Confira o filtro.
4. Lançamentos de novembro aparecem com data **10/01**. Provável erro ao gerar o mês a partir das contas fixas (mês/dia trocados ou mês fixo). Corrija na geração e diga se os dados já salvos precisam de correção.
5. Rótulos sobrepostos no fim do gráfico ("Entradas/Saídas/Guardado").
6. Plural: "1 lançamentos" vira "1 lançamento".
7. Dois conceitos com o mesmo nome "Sobra" (ver 6.5).

---

## 9. Exemplos de marcação

Ajuste para o framework do projeto (React, Vue etc.); a estrutura e as classes são o que importa.

**Linha de lista (Mês, A pagar):**
```html
<li class="row">
  <span class="row-date num">10/11</span>
  <span class="row-desc">Luz</span>
  <span class="row-actions">            <!-- visível no hover/foco da linha -->
    <button class="btn-sm">Marcar pago</button>
    <button class="icon-btn" aria-label="Editar Luz"><PencilLine size="16" strokeWidth="1.5"/></button>
    <button class="icon-btn" aria-label="Excluir Luz"><Trash2 size="16" strokeWidth="1.5"/></button>
  </span>
  <span class="num">250,00</span>
</li>
```
```css
.row { display:grid; grid-template-columns:56px 1fr auto auto; gap:12px; align-items:center;
       height:42px; border-bottom:1px solid var(--line); }
.row-actions { visibility:hidden; display:flex; gap:4px; }
.row:hover .row-actions, .row:focus-within .row-actions { visibility:visible; }
.row-date { color:var(--text-3); font-size:var(--fs-small); text-align:left; }
```

**Frase do topo:**
```html
<h1 class="headline">{{verbo}} <span class="num" :class="{ accent: !neg }">{{valor}}</span> este mês</h1>
<p class="headline-detail">{{detalhe}}</p>
```
```css
.headline { font-size:var(--fs-display); font-weight:700; letter-spacing:-.02em; margin:0; }
.headline .accent { color:var(--accent); }
.headline-detail { color:var(--text-2); font-size:15px; margin:8px 0 0; }
```

**Linha de ajuste com toggle:**
```html
<div class="setting">
  <div>
    <div class="setting-label">Iniciar com o Windows</div>
    <div class="setting-desc">Abre minimizado na bandeja quando você liga o PC.</div>
  </div>
  <button role="switch" aria-checked="false" class="switch">
    <span class="switch-text">Desligado</span><span class="switch-track"><span class="switch-thumb"></span></span>
  </button>
</div>
```

**Faça × não faça:**

| Faça | Não faça |
|---|---|
| `A PAGAR · 6` em texto pequeno, maiúsculo e cinza | Card com ícone de carteira e título colorido |
| `−300,00` + "(negativo)" | `300,00` em vermelho |
| Botão "Exportar" em texto | Botão com ícone de download + texto em toda ação |
| Uma frase com a resposta | Quatro cards de mesmo tamanho |
| Barras cinza em "Para onde foi" | Uma cor por categoria |
| Categoria "Luz" sem ícone | Emoji de lâmpada |

---

## 10. Como trabalhar

Faça **uma fase por vez** e espere meu OK entre elas. Ao final de cada fase:
- rode o app e o lint/testes;
- liste os arquivos alterados;
- diga o que eu devo testar manualmente.

| Fase | Entrega |
|---|---|
| **0 — Leitura** (sem código) | Stack, onde ficam estilos e componentes, como o JSON é lido/salvo, lista de telas/componentes atuais, o que muda em cada um e riscos. Pergunte o que estiver ambíguo. |
| **1 — Base** | Tokens (claro/escuro), Inter local, Lucide, `format.ts` (money/plural/headline), shell com navegação em texto, remoção da caixa de atalhos, overlay `?`. |
| **2 — Mês** | Seção 6.1 + estados vazio/negativo/muitos dados do Mês. |
| **3 — Lançar** | Diálogo 6.2 + janela rápida Ctrl+Alt+G usando o mesmo componente. |
| **4 — Relatório e Metas** | 6.3 e 6.4, incluindo "Copiar texto". |
| **5 — Contas fixas e Histórico** | 6.5, 6.6 e os bugs 1, 2, 3, 5 e 7. |
| **6 — Ajustes** | 6.7, remoção dos emojis de categorias e bug 6. |
| **7 — Erro e janela estreita** | Tela de erro do JSON (seção 7), revisão em janela de 420px, bug 4. |

**Checklist de aceite (todas as telas):**
- [ ] Nenhum emoji; ícones só da lista da regra 3.
- [ ] `--accent` só nos lugares da regra 4.
- [ ] Todo número com `tabular-nums` e alinhado à direita em listas/tabelas.
- [ ] Negativos com "−" e palavra, não só cor.
- [ ] Funciona no tema claro e no escuro.
- [ ] Funciona em 1366px e em 420px de largura.
- [ ] Tab percorre tudo, foco visível, inputs com label.
- [ ] Formato do JSON igual ao de antes (mostre o diff se mudou algo).