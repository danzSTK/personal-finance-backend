---
area: budgets
type: index
status: current
last_reviewed: 2026-12-08
related:
  - ./decisions/monthly-budgets.md
  - ../categories/README.md
  - ../categories/decisions/subcategories.md
  - ../integrations/budgets/README.md
  - ../architecture/module-boundaries.md
  - ../database/schema.md
  - ../specs/budgets/monthly-budgets/specs/requirements.md
  - ../specs/budgets/monthly-budgets/specs/design.md
---

# Budgets (Orçamentos Mensais, Pacing e Saldo Livre)

O módulo `budgets` gerencia tetos mensais de despesa (`EXPENSE`) definidos pelo usuário por categoria raiz ou subcategoria, acompanha em tempo real o consumo realizado (`EFFECTIVE`) e agendado (`PENDING`), classifica o ritmo de gasto (**Pacing**) com aritmética inteira exata em `BigInt` e calcula o **Saldo Livre de Verdade (`Safe-to-Spend`)** na competência atual, além de visões dedicadas para meses passados (`PAST`) e futuros (`FUTURE`).

Sua responsabilidade central é responder, com precisão ao centavo e sem dupla contagem entre envelopes hierárquicos (`Pai` e `Subcategorias`) ou compromissos `PENDING`, quanto do saldo líquido em contas operacionais (`BANK` e `CASH`) já está reservado e quanto pode ser gasto livremente até o fim do mês, preservando o patrimônio em contas de reserva (`INVESTMENT`).

Arquiteturalmente, o módulo segue o padrão acíclico de núcleo compartilhado (`BudgetsCoreModule` -> `CategoriesCoreModule` <- `BudgetsModule`), sem `forwardRef()` e sem cache Redis na V1, usando o fuso horário civil do usuário (`users.timezone`) como referência para virada de dia e competência mensal.

## Mapa da Documentação

### Decisões e Motor Matemático
- [Orçamentos Mensais, Pacing e Safe-to-Spend](./decisions/monthly-budgets.md) — Consolidação das decisões `DEC-001` a `DEC-012`, fórmulas matemáticas completas, prova de precisão inteira com `BigInt`, regra de envelopes de topo ($E_{\text{top}}$), ressalva de `CREDIT_CARD` e tabela passo a passo do `Safe-to-Spend`.

### Integração HTTP (Frontend)
- [Guia de Integração — Budgets](../integrations/budgets/README.md) — Mapa de endpoints, fluxo recomendado no cliente e dicas de UX para meses fechados.
- [GET /budgets (Painel Mensal)](../integrations/budgets/get-budgets-overview.md) — Exemplos completos (`CURRENT`, `PAST`, `FUTURE`) e glossário didático de todos os campos.
- [POST, PATCH e DELETE /budgets](../integrations/budgets/manage-budgets.md) — Criação, ajuste de limite, exclusão e erros hierárquicos.
- [POST /budgets/copy](../integrations/budgets/copy-budgets.md) — Cópia idempotente entre meses e relatório detalhado de itens ignorados.

### Domínios e Contratos Relacionados
- [Subcategorias e Lifecycle Integrado com Budgets](../categories/decisions/subcategories.md#integração-de-lifecycle-com-orçamentos-mensais-budgets) — Regras de arquivamento, exclusão simples, merge (Casos A, B e C) e movimentação de `parentId`.
- [Limites Entre Módulos](../architecture/module-boundaries.md#6-fronteira-acíclica-entre-budgets-e-categories) — Fronteira acíclica entre `BudgetsCoreModule`, `CategoriesCoreModule` e `BudgetsModule`.
- [Schema do PostgreSQL (`budgets` e `users.timezone`)](../database/schema.md#budgets) — Colunas, constraints, índices e triggers `trg_budgets_validate_integrity` e `trg_categories_validate_budget_integrity`.
- [Especificação Técnica (Spec)](../specs/budgets/monthly-budgets/specs/requirements.md) — Requisitos, design, decisões e tarefas da entrega.
- [Suíte E2E (`budgets.e2e-spec.ts`)](../tests/e2e/budgets.md) e [Suíte de Integração (`budgets-postgres.integration-spec.ts`)](../tests/integration/budgets-postgres.md).

## Estado Atual de Implementação

### Implementado
- [x] Coluna `users.timezone` (`DEFAULT 'America/Sao_Paulo'`), catálogo oficial de tokens IANA mantido exclusivamente no backend (`SUPPORTED_USER_TIMEZONES`), fallback N/N+1 no cache Redis e exposição somente leitura em `GET /users/me`.
- [x] CRUD completo de orçamentos (`POST /budgets`, `PATCH /budgets/:id`, `DELETE /budgets/:id`) restrito a categorias gerenciáveis `EXPENSE` ativas, com invariante hierárquica `sum(childrenLimits) <= parentLimit`.
- [x] Cópia idempotente entre competências (`POST /budgets/copy`) processando categorias raiz antes de subcategorias e retornando relatório discriminado (`budget.copy_result`).
- [x] Consulta unificada `GET /budgets?yearMonth=YYYY-MM` (`budget.overview`) com `calendar`, `summary` discriminado (`CURRENT`, `PAST`, `FUTURE`), árvore hierárquica com agregação da subárvore na Categoria Pai e projeção mínima de categoria embutida.
- [x] Motor de Pacing em 4 estados (`EXCEEDED`, `LIMIT_REACHED`, `WARNING`, `ON_TRACK`) com aritmética inteira exata em `BigInt`, `dailyAllowanceCents` (`Math.floor`) e `averageTicketCents` (`Math.round`).
- [x] Lifecycle integrado `categories` ↔ `budgets` via `BudgetCategoryLifecyclePort` (arquivamento somente leitura, bloqueio de delete simples, merge Casos A/B/C e mudança de `parentId`).
- [x] Serialização de concorrência via locks `FOR UPDATE` ordenados por UUID (`ORDER BY id ASC`) e defesa em profundidade com triggers PostgreSQL (`trg_budgets_validate_integrity` e `trg_categories_validate_budget_integrity`).

### Fora de Escopo na V1 / Evoluções Futuras
- [ ] Cache Redis dedicado para `budgets` (estudo futuro após validação de uso em produção).
- [ ] Orçamentos recorrentes automáticos com override mensal e rollover opcional entre meses.
- [ ] Compensação automática de faturas de cartão de crédito (`CREDIT_CARD`) no cálculo de `Safe-to-Spend`.
- [ ] Endpoint dedicado de alteração de `users.timezone` na futura tela de preferências do usuário.
- [ ] Alertas proativos em background via worker (`BullMQ` / e-mail / push).
