---
area: budgets
type: decision
status: current
decision-id: DEC-001
decision-status: accepted
last_reviewed: 2026-12-08
related:
  - ../README.md
  - ../concepts/budget-model-and-safe-to-spend.md
  - ../flows/manage-and-copy-budgets.md
  - ../components/budget-components.md
  - ../../architecture/module-boundaries.md
  - ../../specs/budgets/monthly-budgets/specs/decisions.md
---

# Ordenação por Pacing, Widget na Dashboard, Bottom Bar Mobile e Isolamento Acíclico

## Problema

Ao introduzir Orçamentos Mensais, Pacing e o painel Safe-to-Spend no frontend da Danfy, seis tensões de produto e arquitetura precisavam de resolução explícita:

1. **Prioridade visual na lista `/budgets`:** exibir os orçamentos apenas na ordem alfabética/configurada das categorias ocultaria estouros (`EXCEEDED`) e categorias em ritmo acelerado (`WARNING`) abaixo da dobra, dificultando decisões diárias de gasto.
2. **Descoberta diária do `Safe-to-Spend`:** manter o Saldo Livre restrito à rota `/budgets` exigiria um clique extra todos os dias para responder *\"quanto posso gastar hoje?\"*.
3. **Espaço limitado na barra inferior mobile (`MobileBottomNavigation`):** a barra inferior tem 4 destinos + botão central `+`. Manter **Contas** na barra fixa e relegar **Orçamentos** ao menu **Mais** reduziria a frequência de consulta diária no celular.
4. **Proteção de meses encerrados (`PAST`):** o backend permite edição e exclusão retroativa (úteis para ajustes pontuais e para destravar exclusão/merge de categorias), mas habilitar mutações diretas sem confirmação em meses fechados aumenta o risco de corromper acidentalmente o histórico.
5. **Acoplamento de cache entre domínios:** quase todas as mutações financeiras (`transactions`, `accounts`, `categories`, `fiscal-notes`) alteram o cálculo de `GET /budgets`; importar `BUDGET_QUERY_KEYS` diretamente desses módulos criaria dependências acopladas ou ciclos (especialmente `budgets -> categories -> budgets`).
6. **Classificação Atomic Design de `DashboardBudgetsWidget`:** inicialmente cogitado em `components/molecules/`, o widget executa busca própria via `useBudgetsOverview` (TanStack Query), controla estados de loading/error/empty e compõe outros molecules/atoms (`BudgetProgressBar`, `BudgetPacingBadge`, `CategoryVisualBadge`).

## Decisão

1. **Ordenação padrão por Urgência de Pacing com seletor alternável:** `BudgetsPage` inicia com `sortBy = 'pacing'` (`EXCEEDED → WARNING → ON_TRACK → LIMIT_REACHED`, elevando Categorias Pai pela maior urgência entre o Pai e suas subcategorias, com desempate por maior `consumedRatio`), oferecendo seletor para alternar para **Ordem das categorias** (`'category'`) ou **Maior consumo** (`'consumed'`).
2. **`DashboardBudgetsWidget` integrado na `/dashboard`:** expor `DashboardBudgetsWidget` no barrel público `@/features/budgets` e renderizá-lo na `DashboardPage` sincronizado com o `selectedPeriod` (`YYYY-MM`) selecionado, mostrando `Safe-to-Spend` (ou fechamento/planejamento em `PAST`/`FUTURE`), até 3 alertas prioritários (`EXCEEDED`/`WARNING`) e atalho direto para `/budgets?month=YYYY-MM`.
3. **Promoção de Orçamentos na barra inferior mobile:** na `MobileBottomNavigation`, substituir **Contas** por **Orçamentos** (`Principal | Transações | + | Orçamentos | Mais`) e mover **Contas** para o topo do menu **Mais**. No desktop, **Orçamentos** entra na sidebar primária ao lado de **Contas**.
4. **Trava suave para edição retroativa em `PAST`:** em competências encerradas, todas as ações mutáveis (`Criar`, `Editar`, `Excluir`, `Copiar`) permanecem bloqueadas por padrão atrás de um banner claro com o botão **Desbloquear edição retroativa**, resetando automaticamente o bloqueio ao trocar de mês.
5. **Módulo `budgets` 100% acíclico com invalidação por prefixo literal:** `src/features/budgets/` importa apenas de `@/features/categories` (barrel público), `src/shared/*` e `api` (`DT-01`), sendo composto na rota por `src/app/pages/BudgetsRoutePage.tsx`. Os módulos `transactions`, `accounts`, `categories` e `fiscal-notes` invalidam `['budgets']` (`exact: false`) usando suas próprias constantes `*_EXTERNAL_QUERY_KEY_PREFIXES.budgets`.
6. **Posicionamento de `DashboardBudgetsWidget` em `components/organisms/`:** manter `DashboardBudgetsWidget.tsx` em `src/features/budgets/components/organisms/` (e não em `molecules/`), respeitando estritamente a regra de Atomic Design do repositório de que apenas `organisms` e `pages` realizam data fetching e gerenciam fluxos de estado completos.

## Consequência

- **Benefícios:** gargalos financeiros aparecem imediatamente no topo da `/budgets` e já na primeira dobra da `/dashboard`; acesso em 1 toque no mobile; meses fechados ficam protegidos sem criar beco sem saída; grafo de módulos permanece acíclico (`app -> auth -> budgets -> categories -> shared`) e aderente ao Atomic Design.
- **Trade-offs aceitos:** usuários mobile acessam **Contas** em 2 toques (`Mais → Contas`); a invalidação por prefixo literal exige disciplina caso a raiz da query key `['budgets']` mude no futuro (documentada em `docs/architecture/module-boundaries.md` e `src/features/budgets/AGENTS.md`).
- **Impactos conectados:** o fluxo de exclusão de categorias com orçamentos vinculados (`CATEGORY_HAS_BUDGETS`) em `CategoryDeleteDialogs` passa a oferecer transição direta para merge (`Mover para outra categoria`) sem obrigar o usuário a deletar orçamentos manualmente quando houver destino compatível.
