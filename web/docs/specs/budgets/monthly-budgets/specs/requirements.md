---
area: budgets
type: spec
status: current
last_reviewed: 2026-12-08
related:
  - ./design.md
  - ./tasks.md
  - ./decisions.md
  - ../../../../architecture/module-boundaries.md
  - ../../../../categories/README.md
  - ../../../../transactions/README.md
---

# Requirements — Orçamentos Mensais, Pacing e Painel Safe-to-Spend

## 1. Objetivo

Entregar o módulo frontend `budgets` (`/budgets`), o widget de Saldo Livre e Pacing na Dashboard (`/dashboard`), a promoção de **Orçamentos** na navegação mobile (substituindo `Contas` na barra inferior) e a integração completa de lifecycle e cache com `categories`, `transactions`, `accounts` e `fiscal-notes`, consumindo o contrato HTTP da PR `#161` (`danzSTK/personal-finance-backend`, Issue `#159`).

O módulo responde em segundos às 3 perguntas centrais do usuário:
1. **Quanto ainda posso gastar** em cada categoria/subcategoria neste mês?
2. **Estou queimando o limite rápido demais?** (Pacing em 4 estados + cota diária + frequência)
3. **Do dinheiro em conta hoje, quanto já tem dono e quanto é LIVRE de verdade?** (`Safe-to-Spend`)

## 2. Escopo

### Incluído na V1
- Nova rota privada `/budgets` com navegação mensal (`?month=YYYY-MM`), abrindo automaticamente no mês corrente calculado pelo backend via `users.timezone` quando `month` não está na URL.
- **Hero adaptativo por competência (`CURRENT`, `PAST`, `FUTURE`):**
  - `CURRENT` (`budget.summary.current`): destaque principal em **Livre para gastar hoje** (`safeToSpendCents`), decomposição (`operationalBalanceCents`, `pendingExpensesCents`, `unspentBudgetsCents`, `committedTotalCents`), e faixa secundária separada para **Projetado c/ receitas pendentes** (`projectedSafeToSpendCents` / `pendingIncomeCents`) e **Reserva (`INVESTMENT`)** (`reserveBalanceCents`, claramente informativa e separada do dinheiro livre).
  - `PAST` (`budget.summary.past`): fechamento histórico (**Economia/Estouro líquido** `netVarianceCents`, `totalBudgetedCents`, `totalSpentEffectiveCents`, `totalCommittedPendingCents`, `totalConsumedCents`, `exceededBudgetsCount / budgetsCount`) + trava suave de proteção contra edição acidental (*"Mês encerrado"* + botão *"Desbloquear edição retroativa"*).
  - `FUTURE` (`budget.summary.future`): planejamento (**Saldo planejado** `plannedBalanceCents`, `pendingIncomeCents`, `plannedOutflowCents`, `pendingExpensesCents`, `unspentBudgetsCents`, `totalBudgetedCents`).
- **Lista hierárquica de orçamentos:**
  - Ordenação padrão por **Urgência de Pacing** (`EXCEEDED → WARNING → ON_TRACK → LIMIT_REACHED`, desempate por maior `consumedRatio`), com seletor para alternar entre **Urgência (Pacing)**, **Ordem das categorias** (ordem original do backend) e **Maior consumo**.
  - Filtros rápidos por status (`ALL`, `EXCEEDED`, `WARNING`, `ON_TRACK`, `LIMIT_REACHED`) com contadores.
  - Card de orçamento com **barra de progresso em 2 camadas** (`spentEffectiveCents` sólido + `committedPendingCents` translúcido) + **marcador vertical do dia do mês** (`timeElapsedRatio`) em `CURRENT`.
  - **4 estados de Pacing** sem depender apenas de cor (ícone + rótulo + token Danfy Dark): `EXCEEDED` (`state-expense`), `LIMIT_REACHED` (`state-info`/neutro — nunca vermelho), `WARNING` (`state-warning`), `ON_TRACK` (`state-income`).
  - Linha de decisão com restante/excedente, cota diária (`dailyAllowanceCents` em `CURRENT`), frequência (`transactionCount` + `averageTicketCents`) e deep-link direto para `/transactions` filtrado naquela categoria e competência.
  - Subcategorias orçadas aninhadas dentro do bloco da Categoria Pai (sem cards aninhados, com guia vertical `border-l-2`, resumo de alocação `subcategoriesAllocatedCents` / `subcategoriesUnallocatedCents` e atalho `+ Sub-limite`).
  - Subcategorias orçadas sem orçamento na Pai exibidas no topo com breadcrumb `Pai › Filha` (`category.parent.displayName`).
  - Categorias arquivadas (`category.isArchived === true`) exibidas em modo somente leitura (sem editar limite; apenas ver lançamentos e excluir orçamento).
- **CRUD de Orçamentos (`BudgetFormSheet` e `BudgetDeleteDialog`):**
  - Criar (`POST /budgets`) selecionando categoria `EXPENSE` ativa e gerenciável via `CategoryCombobox` (`@/features/categories`), com dica preventiva em tempo real de teto hierárquico (teto disponível da Pai ao escolher subcategoria; soma mínima das filhas ao criar/editar Pai).
  - Editar teto (`PATCH /budgets/:id`) apenas para categorias ativas; `categoryId` e `yearMonth` imutáveis.
  - Excluir (`DELETE /budgets/:id`) com `AlertDialog` explicando que nenhuma transação é removida.
- **Cópia mensal idempotente (`CopyBudgetsDialog` → `POST /budgets/copy`):**
  - Permite copiar de qualquer mês origem (padrão = mês anterior) para o mês visualizado, exibindo relatório detalhado de `copied[]` e `skipped[]` (`ALREADY_EXISTS`, `ARCHIVED_CATEGORY`, `PARENT_LIMIT_EXCEEDED`, `LIMIT_BELOW_SUBCATEGORIES_SUM`).
- **Widget na Dashboard (`/dashboard`):**
  - `DashboardBudgetsWidget` integrado ao `selectedPeriod` do `DashboardPage`, exibindo **Livre para gastar hoje** (ou fechamento/planejamento em meses passados/futuros) + alertas compactos de orçamentos em `EXCEEDED` / `WARNING` (ou confirmação positiva quando tudo está no ritmo) + link direto para `/budgets`.
- **Navegação:**
  - Desktop sidebar: adicionar **Orçamentos** (`/budgets`) na navegação primária.
  - Mobile bottom bar: substituir **Contas** por **Orçamentos** (`Principal | Transações | + | Orçamentos | Mais`) e mover **Contas** para o topo do menu **Mais**.
- **Integrações cross-module e erros:**
  - 9 códigos `BUDGET_*` + 4 novos códigos `CATEGORY_*` (`CATEGORY_HAS_BUDGETS`, `CATEGORY_MERGE_BUDGET_CONFLICT`, `CATEGORY_MERGE_BUDGET_LIMIT_EXCEEDED`, `CATEGORY_MOVE_BUDGET_LIMIT_EXCEEDED`) em `src/shared/errors/` com formatação PT-BR rica usando `details`.
  - Tratamento de `CATEGORY_HAS_BUDGETS`, `CATEGORY_MERGE_BUDGET_CONFLICT` e `CATEGORY_MERGE_BUDGET_LIMIT_EXCEEDED` em `CategoryDeleteDialogs` (incluindo transição/CTA para merge quando `CATEGORY_HAS_BUDGETS`).
  - Campo `timezone?: string` no tipo `User` (`auth`).
  - Invalidação de cache `['budgets']` (via prefixo literal acíclico) após mutações em `transactions`, `accounts`, `categories` e `fiscal-notes`.

### Fora de Escopo (V1)
- Orçamentos para `INCOME`, `INVESTMENT` ou categorias técnicas/sistêmicas.
- Rollover automático de sobras/estouros entre meses.
- Tela de edição de `users.timezone` nas configurações (o campo é somente leitura na V1 do backend).
- Metas/Caixinhas (`goals`), alertas push/e-mail em background ou gráficos complexos de série histórica multi-mês.

## 3. Requisitos Funcionais

- **REQ-001 (Competência & URL):** `/budgets` lê `?month=YYYY-MM`. Quando ausente ou inválido, chama `GET /budgets` sem `yearMonth` e usa `overview.yearMonth` retornado pelo backend (`users.timezone`). Navegar entre meses atualiza `?month=YYYY-MM` (omitindo o param quando voltar ao mês corrente se desejado, ou mantendo estável).
- **REQ-002 (Narrowing do Hero):** A UI discrimina `overview.summary.object` (`budget.summary.current`, `budget.summary.past`, `budget.summary.future`) para renderizar o Hero correspondente, nunca misturando `reserveBalanceCents` ou `pendingIncomeCents` dentro de `safeToSpendCents`.
- **REQ-003 (Barra em 2 camadas + Marcador do dia):** Cada orçamento renderiza uma barra com preenchimento proporcional a `spentEffectiveCents / limitCents` (sólido) seguido por `committedPendingCents / limitCents` (translúcido/hachurado), limitado visualmente a 100% da largura com indicador claro quando `exceededCents > 0`, e um marcador vertical na posição `calendar.timeElapsedRatio * 100%` quando `periodType === 'CURRENT'`.
- **REQ-004 (Pacing sem falso alarme):** Os 4 estados (`EXCEEDED`, `LIMIT_REACHED`, `WARNING`, `ON_TRACK`) exibem ícone, texto PT-BR e token semântico. `LIMIT_REACHED` (100% exato) usa tom neutro/informativo (`state-info`), jamais `state-expense` ou `destructive`.
- **REQ-005 (Ordenação & Filtros):** Por padrão, a lista em `/budgets` ordena por urgência de Pacing (`EXCEEDED` → `WARNING` → `ON_TRACK` → `LIMIT_REACHED`, desempate por maior `consumedRatio`), permitindo alternar via seletor para **Ordem das categorias** ou **Maior consumo**, além de filtrar por status via pills com contagem.
- **REQ-006 (Hierarquia sem cards aninhados):** Categorias Pai orçadas com `subcategories.length > 0` exibem resumo de alocação (`subcategoriesAllocatedCents` / `subcategoriesUnallocatedCents`), controle de expandir/recolher e linhas indentadas (`border-l-2 border-border`) no mesmo bloco. Filhas avulsas exibem `Pai › Filha`.
- **REQ-007 (Proteção em mês encerrado):** Quando `periodType === 'PAST'`, botões de criar/editar/excluir ficam bloqueados atrás de um banner com toggle explícito *"Desbloquear edição retroativa"* (resetado ao trocar de mês).
- **REQ-008 (Formulário com dica preventiva de teto):** `BudgetFormSheet` restringe seleção a categorias `EXPENSE` ativas e gerenciáveis, impede escolher categoria já orçada no mês (ou indica claramente) e exibe em tempo real o teto restante do Pai (para subcategoria) ou o mínimo exigido pelas subcategorias (para Pai).
- **REQ-009 (Cópia mensal com relatório):** `CopyBudgetsDialog` permite escolher `sourceYearMonth` (padrão = mês anterior), chama `POST /budgets/copy` e apresenta o resumo completo de copiados e pulados (`ALREADY_EXISTS`, `ARCHIVED_CATEGORY`, `PARENT_LIMIT_EXCEEDED`, `LIMIT_BELOW_SUBCATEGORIES_SUM`).
- **REQ-010 (Drill-down para Transações):** Cada item de orçamento oferece link para `/transactions?view=EXPENSE&categoryId=<id>&dateFrom=<monthStart>&dateTo=<monthEnd>` (com `includeSubcategories=true` implícito para Pai).
- **REQ-011 (Dashboard Widget):** `DashboardPage` exibe `DashboardBudgetsWidget` sincronizado com `selectedPeriod` (`YYYY-MM`), destacando `safeToSpendCents` (ou resumo de `PAST`/`FUTURE`), contagem/preview de orçamentos em `EXCEEDED` e `WARNING`, e link direto para `/budgets` (na mesma competência).
- **REQ-012 (Navegação Mobile & Desktop):** Desktop sidebar inclui **Orçamentos** (`/budgets`). Mobile bottom bar exibe `Principal | Transações | + | Orçamentos | Mais`, e **Contas** passa a constar no menu **Mais**.
- **REQ-013 (Lifecycle em Categorias & Cache):** `CategoryDeleteDialogs` trata `CATEGORY_HAS_BUDGETS` (oferecendo fluxo de merge para mover lançamentos e orçamentos sem conflito) e exibe erros claros para `CATEGORY_MERGE_BUDGET_CONFLICT`, `CATEGORY_MERGE_BUDGET_LIMIT_EXCEEDED` e `CATEGORY_MOVE_BUDGET_LIMIT_EXCEEDED`. Mutações de `transactions`, `accounts`, `categories` e `fiscal-notes` invalidam `['budgets']`.

## 4. Estados & Acessibilidade

- **Loading:** skeletons proporcionais ao Hero + lista de cards em `/budgets` e no `DashboardBudgetsWidget` (sem spinner de tela cheia).
- **Empty:** em `/budgets` quando `items.length === 0`, exibe estado vazio explicativo com CTAs **Criar primeiro orçamento** e **Copiar do mês anterior** (e ainda preserva o Hero de `Safe-to-Spend` em `CURRENT`, já que saldo operacional e contas pendentes existem mesmo sem orçamentos!).
- **Error:** `ApiErrorAlert` com botão de retry no painel/widget; erros de mutação em formulários/diálogos com `ApiErrorAlert` inline usando mensagens PT-BR ricas a partir de `details`.
- **Acessibilidade (WCAG 2.2 AA):** valores monetários com `.numeric`, barras com `role="progressbar"`, `aria-valuenow`, `aria-valuemin`, `aria-valuemax`, `aria-label` descritivo; foco visível; alvos táteis estáveis no mobile; zero dependência exclusiva de cor.
