---
area: auth
type: flow
status: current
last_reviewed: 2026-12-09
related:
  - ../README.md
  - ../decisions/bootstrap-and-status-guards.md
  - ../components/shell-and-settings.md
---

# Bootstrap, guards e navegação

1. Ao montar, a aplicação tenta `GET /users/me` com cookies.
2. Sucesso preenche store/cache; falha limpa autenticação.
3. Rotas públicas mantêm sign-in, sign-up, callbacks e confirmação.
4. Guards enviam sessão ausente a `/sign-in` e usuário pendente a
   `/email-verification-pending`.
5. Rotas privadas compõem `AuthAppShell`; `/settings` compõe `SettingsLayout` com
   seções reais em `account` (`SettingsAccountPage`), `security`
   (`SettingsSecurityPage`) e `preferences` (`SettingsPreferencesPage`), além do
   placeholder atual em `notifications` (`SettingsNotificationsPage`).
6. Em `/settings/preferences`, o usuário configura a privacidade de valores
   monetários deste dispositivo (`isHidden` e `privacyLevel`: `'all'` ou
   `'balances'`) via `useMoneyPrivacy`, persistida exclusivamente em
   `localStorage` (`danfy:money-privacy`) e sincronizada entre abas sem chamadas
   ao backend; `SettingsOverviewPage` resume esse estado dinamicamente no mobile
   (`'Padrão'`, `'Saldos ocultos'` ou `'Valores ocultos'`).

Desktop usa sidebar colapsável com popover de notificações e menu de perfil
contendo alternância rápida de privacidade monetária (`"Ocultar valores"` /
`"Mostrar valores"`), configurações e logout; mobile usa navegação inferior
(`Principal`, `Transações`, `MobileQuickActions`, `Orçamentos`, `Mais`) com
alternância rápida de privacidade no sheet `"Mais"`. `DashboardPage` também
expõe `MoneyPrivacyToggle` no cabeçalho desktop e ao lado esquerdo do saldo no
`MobileSummaryCard`. Logout permanece acessível no menu de perfil (desktop) e no
sheet `"Mais"` (mobile). Loading de perfil não inventa nome/provider e usa
fallback seguro.

## Backend consumido

| Operação | Autenticação | Contrato relevante | Efeito/cache | Erros e recuperação | Fonte |
| --- | --- | --- | --- | --- | --- |
| `GET /users/me` | cookie | perfil, status, providers | bootstrap e identidade do shell | 401: sign-in; pending: verificação | `personal-finance-backend:docs/integrations/auth/get-me.md` |
| `POST /auth/logout` | cookies | encerra sessão atual | limpa store/cache e abas | limpeza local mesmo em falha | `personal-finance-backend:docs/integrations/auth/logout.md` |

> **Nota sobre `/settings/preferences`:** a preferência de privacidade de valores monetários é estritamente local ao dispositivo (`localStorage` via `src/shared/stores/moneyPrivacy.store.ts`) e não dispara requisições HTTP ao backend.
