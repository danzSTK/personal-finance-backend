---
area: notifications
type: reference
status: current
last_reviewed: 2026-12-02
related:
  - ../README.md
  - ../concepts/changelog-and-read-state.md
  - ../../architecture/api-error-handling.md
---

# Referência — Catálogo, URL, Erros e Mídia (`notifications`)

## Rota e Query Params

- **Rota:** `/notifications` (`AUTH_ROUTES.notifications` e `NOTIFICATIONS_ROUTE`)
- **Título do documento:** `Danfy Finance | Notificações`
- **Parâmetros de URL** (`src/features/notifications/utils/notificationsUrl.utils.ts`):
  - `tag`: `'new' | 'improvement' | 'fix' | 'security'` (omitido quando `'all'`)
  - `q`: texto de busca normalizado (omitido quando vazio)
  - `release`: `id` da release para foco e scroll suave (ex.: `/notifications?release=v0-3-0`)

## API Pública (`src/features/notifications/index.ts`)

- Componentes: `NotificationsPage`, `NotificationsBellPopover`, `WhatsNewModal`, `UnreadIndicator`
- Hook: `useWhatsNewModalController`
- Dados e constantes: `CHANGELOG_RELEASES`, `NOTIFICATIONS_ROUTE`
- Utilitários: `getChangelogNotificationState`, `formatUnreadBadgeCount`
- Tipos: `ChangelogRelease`, `ChangelogHighlight`, `ChangelogMedia`, `ChangelogMediaSlide`, `ChangelogTag`, `ChangelogCategoryFilter`, `ChangelogAnnouncementMode`, `ChangelogUserSnapshot`, `ChangelogNotificationState`

## Erros Tratados (`src/shared/errors/`)

Contexto registrado em `ApiErrorContext` / `resolveApiError.ts`: `'user.changelog.seen'`.

| HTTP | `code` | Comportamento |
| ---: | --- | --- |
| `401` | `UNAUTHORIZED` | Fila de refresh / encerramento de sessão via interceptor `auth.api.ts`. |
| `403` | `EMAIL_VERIFICATION_REQUIRED` | Guard preventivo (`status === 'ACTIVE'`) + redirecionamento central para `/email-verification-pending`. |
| `404` | `USER_NOT_FOUND` | Copy segura (`recovery: 'sign-in'`) via `resolveApiError`. |
| `5xx` / Rede | fallback | `"Não foi possível sincronizar suas notificações"` (`recovery: 'retry'`) via `ApiErrorAlert` (página/popover) ou `showApiErrorToast` (fechamento do popup). |

## Mídia e Carrossel de Fluxos (`ChangelogMediaPreview`)

Os destaques da `v0.3.0` usam `media.type: 'carousel'` com 3 etapas visuais cada (9 ilustrações responsivas no tema Danfy Dark em `ChangelogIllustrationFallback`):
- **Leitor de NFC-e:** `fiscal-notes-capture` → `fiscal-notes-review` → `fiscal-notes-shopping-list`
- **Central de Notificações:** `notifications-bell-popover` → `notifications-timeline` → `notifications-sync`
- **Contas padronizadas:** `account-templates-catalog` → `account-templates-overview` → `account-templates-tables`

Cada slide também aceita `src` opcional para imagens estáticas (`.webp`/`.png`) colocadas em `public/changelog/`, caindo automaticamente para a ilustração Danfy Dark em caso de ausência ou erro de carregamento.
