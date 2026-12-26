---
area: budgets
type: spec
status: current
last_reviewed: 2026-12-08
related:
  - ./requirements.md
  - ./design.md
  - ./tasks.md
---

# Decisions — Orçamentos Mensais, Pacing e Painel Safe-to-Spend

## DEC-BDG-001 — Ordenação padrão por Urgência de Pacing com seletor alternável
- **Decisão:** A lista de orçamentos em `/budgets` inicia ordenada por urgência de Pacing (`EXCEEDED → WARNING → ON_TRACK → LIMIT_REACHED`, desempate por maior `consumedRatio`), oferecendo um seletor simples para alternar entre **Urgência (Pacing)**, **Ordem das categorias** e **Maior consumo**.
- **Motivo:** Alinhado com a decisão do usuário e com a proposta de decisão diária: gargalos e estouros aparecem imediatamente no topo sem impedir a visualização na ordem tradicional das categorias quando desejado.

## DEC-BDG-002 — Resumo de Saldo Livre e Pacing integrado diretamente na Dashboard (`/dashboard`)
- **Decisão:** Expor `DashboardBudgetsWidget` via `@/features/budgets` e renderizá-lo na `DashboardPage` sincronizado com o `selectedPeriod` selecionado na tela, mostrando `Safe-to-Spend` (ou fechamento/planejamento em meses passados/futuros), alertas de Pacing (`EXCEEDED`/`WARNING`) e atalho para `/budgets`.
- **Motivo:** Ver quanto é livre de verdade logo ao abrir o app é o ponto central de valor da feature.

## DEC-BDG-003 — Promoção de Orçamentos na barra inferior mobile (Contas movido para "Mais")
- **Decisão:** Na `MobileBottomNavigation`, a barra inferior passa a exibir `Principal | Transações | + | Orçamentos | Mais`, movendo **Contas** para o topo do menu **Mais**. No desktop, **Orçamentos** entra na sidebar junto com **Contas**.
- **Motivo:** O usuário consulta Saldo Livre e Pacing diariamente no celular, enquanto a gestão de contas é mais esporádica.

## DEC-BDG-004 — Proteção suave contra edição acidental em meses encerrados (`PAST`)
- **Decisão:** Em competências `PAST`, ações mutáveis (`Criar`, `Editar`, `Excluir`, `Copiar`) permanecem bloqueadas por padrão atrás de um banner claro *"Mês encerrado"* com toggle explícito *"Desbloquear edição retroativa"*.
- **Motivo:** Alinha-se à recomendação explícita da integração do backend (`../docs/integrations/budgets/README.md`), protegendo o histórico fechado sem impedir ajustes retroativos ou limpeza de orçamentos para destravar exclusão/merge de categorias.

## DEC-BDG-005 — Módulo `budgets` 100% acíclico e invalidação cross-module por prefixo literal
- **Decisão:** `src/features/budgets/` consome apenas `@/features/categories` (público) e `@/shared/*`, sendo composto na rota por `src/app/pages/BudgetsRoutePage.tsx`. `transactions`, `accounts`, `categories` e `fiscal-notes` invalidam `['budgets']` por prefixo literal sem importar de `budgets`.
- **Motivo:** Preserva o mesmo padrão consolidado em `fiscal-notes`, `notifications` e `categories`.

## DEC-BDG-006 — Categorias com orçamentos no delete simples oferecem caminho de Merge
- **Decisão:** Quando `DELETE /categories/:id` retornar `409 CATEGORY_HAS_BUDGETS` em `CategoryDeleteDialogs`, exibir o erro contextual e oferecer transição para o fluxo de merge (que move transações e orçamentos sem conflito atomicamente), exibindo `CATEGORY_MERGE_BUDGET_CONFLICT` e `CATEGORY_MERGE_BUDGET_LIMIT_EXCEEDED` diretamente no diálogo de merge caso haja conflito de mês ou teto.
- **Motivo:** Evita beco sem saída na tela de categorias e dá ao usuário a explicação exata dos meses conflitantes vindos em `details`.

## DEC-BDG-007 — `DashboardBudgetsWidget` posicionado em `components/organisms/`
- **Decisão:** Posicionar `DashboardBudgetsWidget.tsx` em `src/features/budgets/components/organisms/` (em vez de `components/molecules/`), mantendo exportação pública em `src/features/budgets/index.ts`.
- **Motivo:** Conformidade estrita com o Atomic Design do repositório: o widget consome diretamente `useBudgetsOverview` (TanStack Query), coordena estados de loading/error/empty e compõe outros molecules e atoms (`BudgetProgressBar`, `BudgetPacingBadge`, `CategoryVisualBadge`).
