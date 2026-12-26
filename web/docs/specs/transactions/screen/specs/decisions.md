---
area: transactions
feature: screen
type: spec-decisions
status: current
last_reviewed: 2026-12-24
reconstructed-from: legacy:transactions-screen-spec.md
related: [./requirements.md, ./design.md, ./tasks.md]
---

# Decisões

## DEC-001 — busca por descrição feita no servidor

Status: accepted (2026-12-24)

Decision: `q` da URL vai para `GET /transactions` como `search` (aparado, até
120 caracteres, omitido em branco). A tela não filtra mais a página carregada:
lista, paginação e KPIs vêm da resposta. Mudar ou limpar o texto volta para a
página 1. A tela mantém a resposta anterior enquanto a nova busca carrega, sem
remontar o campo de busca, somente quando `search` (e `page`) é a única
diferença entre as consultas; mudar período, visão ou outro filtro mostra o
skeleton.

Impact: a busca cobre todo o período filtrado, não só a página atual, e o
campo de busca mantém o foco ao digitar.

## DEC-002 — tipo imutável na edição e na confirmação

Status: accepted (2026-12-24)

Decision: `PATCH /transactions/:id` e `PATCH /transactions/:id/confirm` não
aceitam `type`. `TransactionFormSheet` (edição) exibe o tipo como informação
fixa, sem seletor, para todos os tipos. Quem errou o tipo exclui e cria outro;
`TRANSFER` não se exclui e é corrigida com uma transferência no sentido
contrário.

Impact: some o bloqueio específico de NFC-e vinculada; o tipo nunca vai no
payload.

## DEC-003 — `?openTransaction` consumido em uma única atualização de URL

Status: accepted (2026-12-24)

Decision: após buscar a transação, uma única atualização funcional de
`searchParams` remove `openTransaction` e, se o mês for outro, troca o período,
preservando os demais filtros. O mesmo vale em caso de erro.

Impact: o `react-router` não enfileira atualizações funcionais, então duas
chamadas seguidas manteriam o parâmetro na URL; com uma só, ele some em todos
os casos.

# Decisões históricas

## DEC-H01 — tabela desktop e lista mobile

Status: historical

Decision: usar tabela em viewports amplos e itens acionáveis com detalhes em
sheet no mobile.

Impact: prioriza leitura financeira sem scroll horizontal.

## DEC-H02 — confirmar separado de editar

Status: historical

Decision: usar fluxo e endpoint próprios para efetivar uma transação.

Impact: confirmação expõe somente os campos necessários e preserva regras do
domínio.

## DEC-H03 — DateOnly permanece string civil

Status: historical

Decision: manipular datas financeiras em `YYYY-MM-DD`, sem ISO/UTC.

Impact: evita deslocamentos de data por timezone.
