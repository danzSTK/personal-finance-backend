---
area: auth
type: component
status: current
last_reviewed: 2026-12-09
related:
  - ../README.md
  - ../flows/authenticated-shell-routing.md
  - ../decisions/bootstrap-and-status-guards.md
---

# Shell autenticado e configurações

## Árvore por Atomic Design

- **Pages:**
  - `SettingsOverviewPage` (`/settings`) — visão inicial no mobile (redireciona para `/settings/account` em `>= 1024px`); exibe card do usuário e atalhos para conta, segurança, notificações e `"Preferências do app"`, cujo valor resume dinamicamente o estado de privacidade monetária via `useMoneyPrivacy()` (`'Padrão'`, `'Saldos ocultos'` ou `'Valores ocultos'`).
  - `SettingsAccountPage` (`/settings/account`) — compõe `AccountProfileForm`.
  - `SettingsSecurityPage` (`/settings/security`) — compõe `SecuritySettings`.
  - `SettingsPreferencesPage` (`/settings/preferences`) — página real de **Privacidade de valores** por dispositivo (`Switch` principal `"Ocultar valores monetários"`, badge `"Somente neste dispositivo"` e, exibidos apenas quando `isHidden` está ativo, o `RadioGroup` de alcance entre `'all'` — `"Todos os valores monetários"` — e `'balances'` — `"Apenas saldos e totais"` — e o bloco `"Pré-visualização"` ao vivo com `<MoneyValue />` em `scope="balance"` e `scope="detail"`), operada exclusivamente sobre `useMoneyPrivacy` sem chamadas ao backend.
  - `SettingsNotificationsPage` (`/settings/notifications`) — mantém `SettingsPlaceholder`.
- **Templates:**
  - `AuthAppShell` — compõe sidebar desktop colapsável, barra de navegação mobile, sheet `"Mais"`, `MobileQuickActions`, `NotificationsBellPopover`, `WhatsNewModal`, conteúdo principal e `Toaster`:
    - **Sidebar desktop (`primaryNavigation`):** 6 itens principais em sequência — `Painel` (`/dashboard`), `Orçamentos` (`AUTH_ROUTES.budgets = '/budgets'`, `activeSection="budgets"`), `Contas` (`/accounts`), `Categorias` (`/categories`), `Transações` (`/transactions`) e `Notas fiscais` (`NFC-e e compras`, `AUTH_ROUTES.fiscalNotes = '/fiscal-notes'`, `activeSection="fiscal-notes"`).
    - **Bloco utilitário e menu de perfil da sidebar desktop:** `NotificationsBellPopover` permanece no bloco utilitário acima do rodapé; o popover do menu do perfil (acessível com a sidebar expandida ou recolhida) agrupa a opção de alternância rápida de privacidade monetária (`"Ocultar valores"` / `"Mostrar valores"` via `useMoneyPrivacy()`, que alterna `isHidden` e fecha o menu), `"Configurações"` e `"Sair"`.
    - **Navegação mobile:** barra inferior fixa com 5 slots (`Principal`, `Transações`, botão central `MobileQuickActions`, `Orçamentos`, `Mais`). O sheet **`Mais`** lista `Contas`, `Notificações`, `Notas fiscais`, `Categorias`, um item de alternância rápida de privacidade monetária (`"Ocultar valores"` / `"Mostrar valores"` via `useMoneyPrivacy()`, que alterna `isHidden` e fecha o sheet), `Configurações` e `Sair`.
  - `DashboardPage` — integra `<MoneyPrivacyToggle variant="icon" />` no cabeçalho desktop (ao lado do `MonthYearPicker`) e `<MoneyPrivacyToggle variant="icon" size="sm" />` no `MobileSummaryCard` (posicionado ao lado esquerdo do valor do saldo, abaixo de `"Saldo atual em contas"`), além de `<MoneyValue />` com `scope="balance"` nos cartões de saldo/resumo/pendências e `scope="detail"` em `LatestTransactionItem`.
  - `SettingsLayout` — envolve `SettingsNav`, link mobile de retorno para `/settings` e `<Outlet />` dentro de `AuthAppShell` (`activeSection="settings"`).
- **Organisms / Molecules:**
  - `MobileQuickActions` — conecta o shell aos intents de `transactions` (`Receita`, `Despesa`, `Transferência`), `fiscal-notes` (`"Ler NFC-e"` via `AUTH_QUICK_ACTION_ROUTES.fiscalNote`) e `categories` (`Nova categoria`).
  - `SettingsNav` — navegação lateral/horizontal entre `Conta`, `Segurança`, `Notificações` e `Preferências`.

## Donos de Estado, Dados e Side Effects

- **Server state (TanStack Query):** `AppRoutes` é dono do bootstrap e dos guards de rota; `useUser`, `useLogout` e `useMarkChangelogSeen` alimentam identidade do shell, changelog e encerramento de sessão.
- **Client state (Zustand / local):** `useAuthStore` guarda estado da sessão; `useMoneyPrivacy` (`@/shared/hooks/useMoneyPrivacy`, backed por `src/shared/stores/moneyPrivacy.store.ts` na chave `danfy:money-privacy` em `localStorage`) controla a privacidade monetária por dispositivo, sem chamadas HTTP. `AuthAppShell` persiste apenas `auth:sidebar-collapsed` em `localStorage` e mantém estados efêmeros dos menus/sheets.

## Dependências (`shared` e Cross-Feature)

- **Shared (`src/shared/`):** `MoneyValue` (`@/shared/components/atoms/MoneyValue`), `MoneyPrivacyToggle` (`@/shared/components/molecules/MoneyPrivacyToggle`), `useMoneyPrivacy` (`@/shared/hooks/useMoneyPrivacy`), `BrandLogo`, `Toaster`, `showApiErrorToast` e primitivos `ui/` (`Avatar`, `Badge`, `Button`, `Card`, `Label`, `RadioGroup`, `Sheet`, `Switch`).
- **Cross-feature:** `AuthAppShell` consome `notifications` exclusivamente pela API pública `@/features/notifications` (`CHANGELOG_RELEASES`, `NotificationsBellPopover`, `UnreadIndicator`, `WhatsNewModal`, `getChangelogNotificationState`, `useWhatsNewModalController`). `DashboardPage` integra `DashboardBudgetsWidget` via `@/features/budgets` e leituras de `accounts` e `transactions` (`DT-02`).

O shell não implementa lógica financeira das páginas filhas. Atomic Design impede seus organisms/templates de serem importados por atoms/molecules.
