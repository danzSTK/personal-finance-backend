---
area: notifications
type: component
status: current
last_reviewed: 2026-12-02
related:
  - ../README.md
  - ../flows/notifications-and-release-popup.md
  - ../../architecture/module-boundaries.md
  - ../../design-system/danfy-finance-design-system.md
---

# Componentes — Módulo `notifications`

## Hierarquia Atomic Design (`src/features/notifications/components/`)

| Nível | Componentes | Responsabilidade |
| --- | --- | --- |
| `atoms` | `ChangelogTagBadge`, `UnreadIndicator`, `ChangelogIllustrationFallback` | Selos semânticos (ícone + cor + texto), indicadores `dot`/`count`/`pill` e ilustrações responsivas Danfy Dark de cada etapa do fluxo. |
| `molecules` | `ChangelogMediaPreview`, `NotificationSummaryItem`, `ChangelogHighlightCard` | Carrossel responsivo de etapas do fluxo (com suporte a imagens estáticas opcionais, `video` e `gif`), barra integrada de navegação (`< 1/3 >`); item resumido do Popover; card de destaque com bullets e CTA. |
| `organisms` | `NotificationsBellPopover`, `WhatsNewModal`, `ChangelogReleaseCard` | Popover da sidebar desktop (sem divisor superior para visual limpo); popup responsivo (`Dialog` desktop / `Drawer` mobile) com CTA contextual no corpo do destaque e footer enxuto de linha única (`Ver todas`, dots e `<` / `Próximo`/`Entendi`); card de release (destaque para `'modal'` e editorial compacto para `'feed'`). |
| `pages` | `NotificationsPage` | Composição completa de `/notifications` com filtros/busca na URL, snapshot de `initialCutoffMs`, auto-mark, retry manual e empty state. |

## Primitivos `shared` Reutilizados

- `Popover`, `Dialog`, `Drawer`, `Carousel`, `AspectRatio`, `Button` (`src/shared/components/ui/`)
- `ApiErrorAlert`, `ExpandableSearch` (`src/shared/components/molecules/`)
- `useIsMobile` (`src/shared/hooks/use-mobile.tsx`)
- `resolveApiError`, `showApiErrorToast` (`src/shared/errors/`)

## Integração Cross-Feature (Acíclica)

- `src/app/pages/NotificationsRoutePage.tsx` conecta `NotificationsPage` ao `AuthAppShell`, `useUser`, `useAuthStore`, `useMarkChangelogSeen` e `useNavigate`.
- `src/features/auth/components/templates/AuthAppShell.tsx` consome exclusivamente o barrel público `@/features/notifications` (`NotificationsBellPopover`, `WhatsNewModal`, `UnreadIndicator`, `useWhatsNewModalController`, `getChangelogNotificationState`, `CHANGELOG_RELEASES`).
- `src/features/notifications/` **não** importa de nenhuma outra feature.

## Donos de Estado

- **Servidor (`TanStack Query` + `useAuthStore` em `auth`):** `user.lastChangelogSeenAt`, `user.createdAt`, `user.status` e estado `isPending`/`error` de `useMarkChangelogSeen`.
- **URL (`useSearchParams` em `NotificationsPage`):** `tag`, `q` e `release`.
- **Sessão (`sessionStorage` em `useWhatsNewModalController`):** `notifications:modal-dismissed:<userId>:<releaseId>` (limpo automaticamente no `logout()`).
- **Local (`useState`):** `initialCutoffMs` da visita em `/notifications`, abertura do `NotificationsBellPopover`, slide ativo em `WhatsNewModal` e controle play/pause/fallback em `ChangelogMediaPreview`.
