# Controle de Gastos

App desktop (Windows) para controlar o mês: entradas, gastos, reserva, metas e o relatório do mês.
Substitui o modelo do bloco de notas. Os dados ficam num JSON local, com backup automático.

## Rodar e instalar (no Windows)

Pré-requisito: Node.js 22 ou mais novo.

```bash
npm install        # instala as dependências e já baixa o Electron (script postinstall)
npm run dev        # abre o app em modo desenvolvimento (dados separados em data-dev/)
npm run dist:win        # gera o instalador em dist/Controle de Gastos Setup 1.1.0.exe
npm run dist:portable   # gera a versão portátil em dist/Controle-de-Gastos-1.1.0-portatil.exe
```

O `npm install` baixa o Electron pelo script `postinstall` (`install-electron`). Se o `npm run dev`
parar com "Electron uninstall", rode `npx install-electron` na pasta do projeto e confira com
`Test-Path node_modules\electron\path.txt` no PowerShell (tem que dar `True`).

O instalador cria o atalho na área de trabalho e no menu Iniciar. Como o app não tem assinatura
digital, o Windows SmartScreen pode avisar na primeira vez: "Mais informações" → "Executar assim mesmo".

### Versão portátil

`Controle-de-Gastos-<versão>-portatil.exe` é um arquivo só, que roda sem instalar (dá para levar num
pendrive ou mandar para outra pessoa). A cada abertura ele se descompacta numa pasta temporária, então
leva alguns segundos para aparecer. Os dados ficam no mesmo lugar do app instalado
(`%APPDATA%\Controle de Gastos`): no mesmo computador, instalado e portátil usam os mesmos dados.
"Iniciar com o Windows" aponta para o `.exe` portátil; se mover o arquivo de pasta, desligue e ligue
de novo em Configurações. O aviso do SmartScreen é o mesmo do instalador.

Outros comandos:

| Comando               | O que faz                                                                  |
| --------------------- | -------------------------------------------------------------------------- |
| `npm test`            | testes (Vitest) das regras de cálculo e da gravação em disco               |
| `npm run lint`        | ESLint                                                                     |
| `npm run typecheck`   | TypeScript no main, preload e interface                                    |
| `npm run preview:web` | gera `out/web/index.html`, a prévia no navegador com dados de demonstração |

## Onde ficam os dados

|                                 | Caminho                                               |
| ------------------------------- | ----------------------------------------------------- |
| App instalado ou portátil       | `%APPDATA%\Controle de Gastos\data\financas.json`     |
| Desenvolvimento (`npm run dev`) | `%APPDATA%\Controle de Gastos\data-dev\financas.json` |
| Backups                         | pasta `backups\` ao lado do arquivo                   |

- A gravação é atômica: o app escreve num `.tmp` e só então troca pelo arquivo final.
- Um backup por dia, antes da primeira alteração do dia. Ficam os 30 mais recentes.
- Antes de restaurar ou importar, o arquivo atual é guardado como cópia preservada
  (`financas-corrompido-…`, `financas-antes-restaurar-…`, `financas-antes-importar-…`), que nunca é apagada sozinha.
- Se o JSON estiver danificado, o app não sobrescreve nada: abre uma tela de recuperação.
- `data/`, `data-dev/` e `financas*.json` estão no `.gitignore`.

## Atalhos

| Tecla                      | Ação                                                       |
| -------------------------- | ---------------------------------------------------------- |
| `N`                        | novo lançamento                                            |
| `Alt` + `←` / `→`          | mês anterior / próximo                                     |
| `Ctrl` + `Alt` + `G`       | lançamento rápido de qualquer lugar (com o app na bandeja) |
| `Enter` / `Ctrl` + `Enter` | salvar / salvar e lançar outro                             |
| `Esc`                      | fechar janela ou diálogo                                   |
| `?`                        | lista de atalhos                                           |

## Roteiro de validação manual

1. **Primeiro uso**: abrir o app → "Contas fixas" → cadastrar salário (entrada), aluguel recebido
   (entrada, com "Termina em") e as contas fixas (a fatura do cartão com "Vence no mês seguinte") → voltar em "Mês" → "Abrir com as contas fixas". Contas cadastradas depois entram sozinhas nos meses já abertos.
2. **Lançar**: tecla `N` → valor → descrição (a categoria usada da última vez é sugerida) → categoria e
   vencimento (pode ser no mês seguinte: o gasto continua no mês escolhido) → `Enter`. Na lista "A pagar",
   passe o mouse e clique em "Marcar pago": o gasto vai para "Pagos" com a data de hoje (editável pelo lápis).
3. **Conta paga por outra pessoa**: ao lançar, escolha a situação "Pago por outra pessoa" e o nome. O gasto
   sai das Saídas e aparece em "Pago por outras pessoas".
4. **Sobra**: com uma entrada faltando, a frase do topo vira "Faltam R$ …" com "(negativo)". Lançar a
   entrada corrige.
5. **Relatório**: menu "Relatório" → marcar metas (Avançou / Parou / Concluí), escrever em "Como foi o mês",
   "+ Nova seção", "Copiar texto" e colar num bloco de notas. Fechar e reabrir o app: nada pode sumir.
   **Metas**: "Arquivar" uma meta sem andamento → some do Mês e do Relatório deste mês em diante. Arquivar
   uma com andamento ou nota → fica neste mês com "arquivada" ao lado e some dos próximos. "Desfazer" no
   aviso volta tudo como estava. Em "Arquivadas": "Reativar" ou "Excluir"; o lápis também tem "Excluir",
   que apaga a meta de todos os meses (com "Desfazer").
6. **Fechar o mês**: no Relatório, "Fechar mês" deixa tudo só leitura; "Desfazer" no aviso ou "Reabrir mês" volta.
7. **Bandeja e atalho**: fechar a janela no X → o app fica na bandeja → `Ctrl+Alt+G` abre a janela pequena
   → lançar → conferir no mês.
8. **Recuperação** (só em `npm run dev`): apagar umas linhas do `data-dev\financas.json` → abrir o app →
   deve aparecer "Não consegui ler seus dados", com a linha do erro → "Restaurar cópia de …".
9. **Exportar**: Ajustes → "Exportar para o Excel (CSV)" e abrir no Excel.
10. **Moeda**: Ajustes → Moeda → trocar para euro a partir do mês seguinte. Os meses de antes continuam em R$, os de depois mostram €, e o Histórico ganha o filtro de moeda.
11. **Gráficos**: menu "Gráficos" → a frase do topo compara o mês com a média dos 3 meses anteriores
    (ou com o mês anterior, em "Comparar com"). Em "Por categoria", a barra é o mês e o traço é a base.
    Clique numa coluna de "Gastos por mês" (ou use as setas) para trocar o mês; clique no nome de uma
    categoria para vê-la mês a mês. "Ver em tabela" mostra os mesmos números.
12. **Rótulos**: lance um gasto sem descrição → na lista do mês aparece só a categoria. Com descrição,
    aparece "Categoria · descrição".

## Estrutura

```
src/
  shared/     regras de negócio puras e testadas (schema zod, dinheiro, datas, cálculos, mês, CSV)
  main/       processo principal: janela, bandeja, atalho global, IPC, persistência em disco
  preload/    ponte mínima e tipada (window.api)
  renderer/   interface Vue 3 (telas em views/, componentes em components/)
```

Detalhes de arquitetura e decisões estão no `CLAUDE.md`. O redesign (Direção B) está em `docs/REDESIGN-B.md`.
