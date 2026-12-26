---
area: notifications
type: flow
status: current
last_reviewed: 2026-12-02
related:
  - ../README.md
  - ../concepts/changelog-and-read-state.md
  - ../components/notifications-ui.md
  - ../../architecture/api-error-handling.md
---

# Fluxos — Central de Notificações e Popup de Release

## 1. Popup Automático ("O que há de novo")

1. Ao renderizar `AuthAppShell`, `getChangelogNotificationState` calcula `unreadCount`, `cutoffMs` e `pendingModalRelease`.
2. `useWhatsNewModalController` libera a abertura de `WhatsNewModal` somente quando:
   - `user.status === 'ACTIVE'`;
   - existe `pendingModalRelease` (`announcementMode === 'modal'` e `publishedAt > cutoffMs`);
   - a rota atual não inicia com `/notifications`;
   - não há registro de dispensa em `sessionStorage` (`notifications:modal-dismissed:<userId>:<releaseId>`).
3. No fechamento (botão *"Entendi"*, `X`, `Escape`, CTA do destaque ou *"Ver todas as notificações"*):
   - a dispensa é gravada em sessão imediatamente para evitar loops;
   - `useMarkChangelogSeen()` dispara `POST /users/me/changelog-seen` sem body;
   - em erro, `showApiErrorToast(error, 'user.changelog.seen')` exibe feedback breve sem reabrir o modal.

## 2. Popover de Resumo na Sidebar Desktop

1. O botão **Notificações** em `AuthAppShell` exibe contador de não lidas (ou dot quando recolhida) e abre `NotificationsBellPopover`.
2. Abrir o Popover **não** marca automaticamente como lido.
3. O usuário pode:
   - clicar em **"Marcar tudo como lido"** (dispara `POST /users/me/changelog-seen` e exibe `ApiErrorAlert` inline com retry em caso de falha);
   - clicar em um item do resumo para navegar até `/notifications?release=<id>`;
   - clicar em **"Ver todas as notificações"** para abrir `/notifications`.

## 3. Página `/notifications` e Navegação Mobile

1. No mobile, `MobileBottomNavigation` exibe um ponto indicador no botão **Mais** quando `unreadCount > 0` e posiciona **Notificações** (com contador) no topo do `Sheet` **Mais**.
2. Ao acessar `/notifications` (`NotificationsRoutePage` → `NotificationsPage`):
   - `initialCutoffMs` é congelado em estado local para manter o selo visual `"Novo"` nos cards recém-chegados durante toda a visita;
   - se `user.status === 'ACTIVE'` e `unreadCount > 0`, `POST /users/me/changelog-seen` é disparado automaticamente uma vez;
   - o botão manual **"Marcar tudo como lido"** permanece visível enquanto houver não lidas ou erro de sincronização (funcionando também como retry ao lado do `ApiErrorAlert`);
   - filtros por categoria (`tag`) e busca (`q`) sincronizam na query string, e `?release=<id>` destaca e rola até o card correspondente.

## Consumo de API Backend

| Operação | Endpoint | Origem | Efeito em Cache / Estado |
| --- | --- | --- | --- |
| Leitura do perfil | `GET /users/me` | `useUser` (`auth`) | Hidrata `lastChangelogSeenAt`, `createdAt` e `status`. |
| Confirmação de leitura | `POST /users/me/changelog-seen` (sem body) | `useMarkChangelogSeen` (`auth`) | Valida `{ object: "user.changelog_seen", lastChangelogSeenAt }` e atualiza monotonicamente `AUTH_QUERY_KEYS.user` e `useAuthStore`. |
