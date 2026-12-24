---
area: architecture
type: reference
status: current
last_reviewed: 2026-12-09
related:
  - ../README.md
  - ./api-error-handling.md
  - ../accounts/README.md
  - ../auth/README.md
  - ../budgets/README.md
  - ../categories/README.md
  - ../fiscal-notes/README.md
  - ../notifications/README.md
  - ../transactions/README.md
---

# Limites entre Módulos (Module Boundaries)

Este documento define as fronteiras, regras de dependência e dívidas técnicas registradas entre `src/app/`, `src/shared/` e os módulos de domínio em `src/features/` no frontend da Danfy.

## 1. Camadas e Direção de Dependência

```mermaid
flowchart TD
  App["src/app — providers, rotas, BudgetsRoutePage, FiscalNotesRoutePage e NotificationsRoutePage"] --> Features["src/features/<modulo> — domínios de produto"]
  Transactions[src/features/transactions] --> Categories[src/features/categories]
  Transactions --> FiscalNotes[src/features/fiscal-notes]
  Budgets[src/features/budgets] --> Categories
  Auth[src/features/auth] --> Budgets
  Auth --> Notifications[src/features/notifications]
  Features --> Shared[src/shared — UI, erros, config, utils e tipos genéricos]
```

1. **`src/app/`** compõe providers globais (`QueryProvider`), rotas (`src/app/routes/index.tsx`) e compositores finos de rota (como `src/app/pages/BudgetsRoutePage.tsx`, `src/app/pages/FiscalNotesRoutePage.tsx` e `src/app/pages/NotificationsRoutePage.tsx`). Pode importar páginas, layouts, seletores públicos e bootstrap de `src/features/*` e utilitários de `src/shared/`.
   - **Compositor fino `/budgets` (`src/app/pages/BudgetsRoutePage.tsx`):** conecta `BudgetsPage` (`@/features/budgets`) ao `AuthAppShell` (`auth`), preservando a fronteira acíclica `app -> auth/budgets -> categories -> shared` sem acoplar `budgets` ao layout global de `auth`.
   - **Compositor fino `/fiscal-notes` (`src/app/pages/FiscalNotesRoutePage.tsx`):** conecta `FiscalNotesPage` e `FiscalNoteReaderSheet` (`@/features/fiscal-notes`) ao `AuthAppShell` (`auth`), contas (`accounts`), categorias (via `@/features/categories`), seletores/staging de anexos via `@/features/transactions` e navegação `/transactions?openTransaction=<id>`, preservando a fronteira acíclica `app -> auth/accounts/categories/transactions/fiscal-notes`.
   - **Compositor fino `/notifications` (`src/app/pages/NotificationsRoutePage.tsx`):** conecta `NotificationsPage` (`@/features/notifications`) ao `AuthAppShell`, `useUser`, `useAuthStore`, `useMarkChangelogSeen` (`auth`) e `useNavigate`, preservando a fronteira acíclica `app -> auth -> notifications -> shared`.
2. **`src/features/<modulo>/`** encapsula cada domínio do produto (`accounts`, `auth`, `budgets`, `categories`, `fiscal-notes`, `notifications`, `transactions`).
   - Cada módulo possui `api/`, `components/` (Atomic Design), `constants/`, `schemas/`, `types/`, `utils/` (e `data/`/`stores/`/`hooks/` quando necessários) + seu `AGENTS.md` local.
   - Regras de negócio, queries, mutations, schemas e helpers internos devem permanecer privados ao módulo.
   - **Fronteira acíclica de `budgets`:** `src/app/pages/BudgetsRoutePage.tsx` (`BudgetsPage`) e `src/features/auth/components/templates/DashboardPage.tsx` (`DashboardBudgetsWidget`) consomem `budgets` exclusivamente via barrel público `@/features/budgets` (`src/features/budgets/index.ts`). Internamente, `budgets` importa apenas de `@/features/categories` (barrel público), `src/shared/*` e `api` (`DT-01`), **não** importando `transactions`, `accounts`, `fiscal-notes`, `notifications` nem `AuthAppShell`. A invalidação de cache de orçamentos a partir de mutações em `transactions`, `accounts`, `categories` e `fiscal-notes` usa o prefixo literal `['budgets']` (`exact: false`) via `*_EXTERNAL_QUERY_KEY_PREFIXES.budgets` em cada módulo, preservando o grafo 100% acíclico.
   - **Fronteira acíclica de `categories`:** `transactions`, `budgets` e `src/app/pages/FiscalNotesRoutePage.tsx` consomem `categories` exclusivamente via `@/features/categories` (`src/features/categories/index.ts`), enquanto `categories` **não** importa de `transactions`, `budgets` nem de `fiscal-notes`. A invalidação de cache de transações após `POST /categories/:id/delete-with-merge` e de orçamentos após mutações de categorias usa os prefixos literais `CATEGORY_EXTERNAL_QUERY_KEY_PREFIXES.transactions` (`['transactions']`) e `CATEGORY_EXTERNAL_QUERY_KEY_PREFIXES.budgets` (`['budgets']`) em `category.constants.ts`, preservando a direção estrita `transactions/budgets -> categories`.
   - **Fronteira acíclica de `fiscal-notes`:** `app` e `transactions` consomem `fiscal-notes` exclusivamente via `@/features/fiscal-notes` (`src/features/fiscal-notes/index.ts`), enquanto `fiscal-notes` **não** importa nenhuma outra feature (`transactions`, `accounts`, `budgets`, `categories`, `notifications` ou `auth`). Extensões como staging de anexos, leitura inline em `/fiscal-notes` e abertura de despesa existente usam slots/callbacks (`onImportFiscalNote`, `onOpenTransaction`, `renderAttachmentsField`, `onAfterImport`, `onOpenExistingTransaction`) e invalidação cross-module via prefixos literais (`FISCAL_NOTES_EXTERNAL_QUERY_KEY_PREFIXES`, incluindo `budgets: ['budgets']`).
   - **Fronteira acíclica de `notifications`:** `app` (`NotificationsRoutePage`) e `auth` (`AuthAppShell`) consomem `notifications` exclusivamente via `@/features/notifications` (`src/features/notifications/index.ts`), enquanto `notifications` **não** importa nenhuma outra feature (`auth`, `accounts`, `budgets`, `categories`, `transactions` ou `fiscal-notes`). Leitura do usuário (`lastChangelogSeenAt`, `createdAt`, `status`) e mutação (`useMarkChangelogSeen`) são injetadas por props/callbacks a partir de `AuthAppShell` e `NotificationsRoutePage`.
3. **`src/shared/`** fornece infraestrutura transversal sem conhecimento de regras específicas de domínio:
   - `components/{atoms,molecules,organisms,ui}` (primitivos Shadcn/UI, `CurrencyInput`, `DateOnlyPicker`, `MonthYearPicker`, `components/atoms/MoneyValue`, `components/molecules/MoneyPrivacyToggle`, `ApiErrorAlert`, `ExpandableSearch`, `Toaster`),
   - `stores/` (`moneyPrivacy.store.ts` — preferências locais de dispositivo em `localStorage` sem dependência de `auth`),
   - `errors/` (catálogo `apiErrorCodes.ts`, parser, resolvedor, `applyApiFieldErrors`, `showApiErrorToast`),
   - `utils/` (`dateOnly.ts`, `formatters.ts`, `masks.ts`, `moneyPrivacy.utils.ts`),
   - `config/` (`brand.ts`, `env.ts`), `hooks/` (`useMoneyPrivacy.ts`, `use-mobile.ts`, `use-toast.ts`) e `types/`.
   - **Regra alvo:** `src/shared/` **não deve importar** de `src/features/*` nem de `src/app/`.
4. **Comunicação cross-feature:**
   - Um módulo só deve importar de outro módulo através de sua **API pública (`src/features/<modulo>/index.ts`)** (ex.: tipos de contrato, hooks de leitura públicos ou componentes explicitamente compartilhados como `AccountIdentity`, `CategoryCombobox` e `DashboardBudgetsWidget`).
   - Evitar introduzir novos ciclos bidirecionais entre features.
   - Nunca importar stores privadas, formulários internos ou helpers one-off de outro módulo.

## 2. Exceções Pragmáticas Toleradas

1. **Composição de leituras entre domínios financeiros em telas compostas:**
   - `TransactionsPage` e sheets de transações consomem listas ativas de contas (`accounts`) e árvores de categorias (`@/features/categories`) para seletores hierárquicos e exibição de identidade visual (`Pai › Subcategoria`).
   - `AccountsPage` consulta transações recentes da conta selecionada e constrói deep links para `/transactions`.
   - `DashboardPage` consome `DashboardBudgetsWidget` (`@/features/budgets`) sincronizado com `selectedPeriod`.
   - *Direção desejada:* consumir apenas contratos públicos exportados via `index.ts` de cada módulo, sem alcançar internos.
2. **Constantes de rotas e deep links em navegação:**
   - Links entre telas (`DashboardPage` → `/transactions?status=PENDING...`, `DashboardBudgetsWidget` → `/budgets?month=YYYY-MM`, `BudgetItemCard` → `/transactions?view=EXPENSE&categoryId=...&dateFrom=...&dateTo=...`, `AccountsPage` → `/transactions?accountId=...`, `FiscalNotesRoutePage` → `/transactions?openTransaction=<id>`, `AuthAppShell` → `/budgets` via `AUTH_ROUTES.budgets`, `/fiscal-notes` via `AUTH_ROUTES.fiscalNotes` e `/notifications` via `AUTH_ROUTES.notifications`, `NotificationsPage` / `WhatsNewModal` → rotas literais configuradas no catálogo estático `/fiscal-notes`, `/accounts`, `/notifications`, `MobileQuickActions` → `/categories?create=EXPENSE` e `/transactions?view=EXPENSE&create=FISCAL_NOTE` via `AUTH_QUICK_ACTION_ROUTES.fiscalNote`) precisam de contratos de URL estáveis compartilhados, sem gerar importações cíclicas entre features.

## 3. Dívidas Técnicas Registradas (Estado Atual do Código)

Os acoplamentos abaixo existem hoje no código-fonte e estão registrados explicitamente para orientar futuras refatorações controladas sem ampliar o problema:

### DT-01 — Inversão de dependência `shared -> auth` em `axios.ts`
- **Onde ocorre:** `src/shared/config/axios.ts` importa e re-exporta `api` de `@/features/auth/api/auth.api`. Além disso, `accounts`, `budgets`, `categories` e `transactions` importam diretamente `@/features/auth/api/auth.api`.
- **Por que é dívida:** O cliente HTTP base é infraestrutura compartilhada; acoplar todos os módulos e `shared` ao interno de `auth` cria dependência radial em `auth`.
- **Direção futura:** Mover a criação da instância Axios base para `src/shared/config/axios.ts` e registrar interceptors de refresh/sessão via hook/registrador no bootstrap de `src/app/` ou `auth`.

### DT-02 — Sobrecarga de responsabilidades no módulo `auth`
- **Onde ocorre:** `src/features/auth/` hospeda, além de autenticação/sessões/providers/verificação/senha:
  - Perfil e avatar do recurso `users` (`AccountProfileForm`, `Avatar*Dialog`, `SettingsAccountPage`, além da mutação `useMarkChangelogSeen`),
  - Shell autenticado global (`AuthAppShell`) e rotas globais (`AUTH_ROUTES`),
  - O **Dashboard** (`DashboardPage.tsx`, `dashboardTransactions.utils.ts`), o que cria ciclos `auth <-> accounts` e `auth <-> transactions` (além do consumo unidirecional `auth -> budgets` via `DashboardBudgetsWidget`).
- **Por que é dívida:** Mistura segurança/identidade com layout global da aplicação e agregação financeira do dashboard.
- **Direção futura:** Extrair shell/rotas globais para `src/app/` ou `src/shared/` e promover `dashboard` (e eventualmente `users`/`settings`) para módulos próprios quando houver ciclo de refatoração dedicado.

### DT-03 — Ausência parcial de API pública (`index.ts`) em `auth` e imports legados de `accounts`/`transactions`
- **Onde ocorre:** `src/features/budgets/index.ts` (API pública estrita consumida exclusivamente via `@/features/budgets` por `BudgetsRoutePage` e `DashboardPage`), `src/features/categories/index.ts` (API pública estrita consumida exclusivamente via `@/features/categories` por `budgets`, `transactions` e `FiscalNotesRoutePage`), `src/features/accounts/index.ts` (exportando `AccountIdentity` e tipos `Account*`), `src/features/fiscal-notes/index.ts` (consumida exclusivamente via `@/features/fiscal-notes`), `src/features/notifications/index.ts` (consumida exclusivamente via `@/features/notifications`) e `src/features/transactions/index.ts` (consumida por `AccountsPage` e `FiscalNotesRoutePage`) já existem. Contudo, `auth` ainda não possui `index.ts` e consumidores legados (`transactions`, `auth`, `FiscalNotesRoutePage`, `AccountCard`) ainda importam caminhos internos de `accounts` e `transactions` como `@/features/accounts/api/queries`, `@/features/transactions/api/queries` e `@/features/transactions/utils/transactionUrl.utils`.
- **Direção futura:** Criar `index.ts` enxuto em `auth` e migrar os imports internos remanescentes de `accounts` e `transactions` para consumir exclusivamente seus entrypoints públicos.

### DT-04 — Páginas dentro de `components/templates/` em `auth`
- **Onde ocorre:** `DashboardPage.tsx`, `LoginPage.tsx`, `AuthCallbackPage.tsx` e `LinkProviderCallbackPage.tsx` vivem em `src/features/auth/components/templates/` em vez de `components/pages/`.
- **Por que é dívida:** Contraria a regra de Atomic Design do repositório (`templates` definem apenas layout/slots sem data fetching ou orquestração de rota).
- **Direção futura:** Mover esses arquivos para `components/pages/` (ou para o módulo `dashboard` no caso de `DashboardPage`) atualizando `src/app/routes/index.tsx`.

### ~~DT-05~~ — Resolvida (2026-12-04): Invalidação cross-feature em `useDeleteCategoryWithMerge`
- **Resolução:** `useDeleteCategoryWithMerge` (`src/features/categories/api/mutations.ts`) passou a invalidar `CATEGORY_EXTERNAL_QUERY_KEY_PREFIXES.transactions` (`['transactions'] as const`, `exact: false`) em `onSuccess` além de `CATEGORY_QUERY_KEYS.categories`, preservando a fronteira acíclica `transactions -> categories` (mesmo padrão `FISCAL_NOTES_EXTERNAL_QUERY_KEY_PREFIXES`).
