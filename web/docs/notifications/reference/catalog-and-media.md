---
area: notifications
type: reference
status: current
last_reviewed: 2026-12-09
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
  - `release`: `id` da release para foco e scroll suave (ex.: `/notifications?release=v0-4-0`)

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

Os destaques das releases ricas usam `media.type: 'carousel'`; cada slide declara um `illustration` (`ChangelogMediaPreviewKind`) renderizado nativamente no tema Danfy Dark.

**`v0.4.0` (em destaque):**
- **Orçamentos:** `budgets-safe-to-spend` → `budgets-pacing` → `budgets-subcategory-limits` → `budgets-planning`
- **Subcategorias:** `categories-subcategories-tree` → `categories-hierarchy-search` → `categories-transactions-filter`
- **Modo privacidade:** `money-privacy-toggle` → `money-privacy-levels`
- **Melhorias do dia a dia:** `everyday-daily-total` → `everyday-mobile-navigation`

**`v0.3.0` (histórico):**
- **Leitor de NFC-e:** `fiscal-notes-capture` → `fiscal-notes-review` → `fiscal-notes-shopping-list`
- **Central de Notificações:** `notifications-bell-popover` → `notifications-timeline` → `notifications-sync`
- **Contas padronizadas:** `account-templates-catalog` → `account-templates-overview` → `account-templates-tables`

Cada slide também aceita `src` opcional para imagens estáticas (`.webp`/`.png`) colocadas em `public/changelog/`, caindo automaticamente para a ilustração Danfy Dark em caso de ausência ou erro de carregamento.

## Arquitetura das Ilustrações

- **Tipos (`types/notifications.types.ts`):** um union por grupo (`FiscalNotesIllustrationKind`, `NotificationsIllustrationKind`, `AccountsIllustrationKind`, `BudgetsIllustrationKind`, `CategoriesIllustrationKind`, `MoneyPrivacyIllustrationKind`, `EverydayIllustrationKind`); `ChangelogMediaPreviewKind` é a união deles.
- **Palco (`atoms/ChangelogStageCanvas.tsx`):** moldura com brilhos, altura mínima e `role="img"` + `aria-label` (o `alt` do slide); o conteúdo interno fica `aria-hidden` e é um `@container`. No popup é renderizado em versão compacta.
- **Responsividade por contêiner:** as cenas reagem à largura do palco, não do viewport — layout compacto abaixo de 512 px (celular e grade de 2 colunas de `/notifications`, ~388 px) e layout rico com a variante `@lg:` (≥ 512 px, popup desktop). Nunca use `sm:`/`md:` dentro das cenas.
- **Cenas (`atoms/<Grupo>ChangelogScene.tsx`):** um átomo por grupo, recebendo `kind: <Grupo>IllustrationKind` e devolvendo apenas a cena interna (sem palco). Reproduzem em miniatura rótulos, hierarquia, ícones e cores semânticas das telas reais, usando só tokens semânticos.
- **Despachante (`molecules/ChangelogIllustrationFallback.tsx`):** `switch` exaustivo sobre o `kind`, que escolhe a cena do grupo e a envolve no `ChangelogStageCanvas`.
- **Valores fictícios:** os números das cenas são demonstrações estáticas (persona fictícia, ex.: `R$ 2.420,00`) e intencionalmente **não** passam por `MoneyValue` nem pelo modo privacidade.

### Como adicionar um novo grupo

1. Declare `<Grupo>IllustrationKind` em `notifications.types.ts` e inclua-o em `ChangelogMediaPreviewKind`.
2. Crie `atoms/<Grupo>ChangelogScene.tsx` com um ramo por `kind` (export nomeado, sem palco, ícones com `aria-hidden`, layout rico só via `@lg:`, sem overflow entre 300 px e 512 px de contêiner).
3. Adicione os `case` correspondentes em `molecules/ChangelogIllustrationFallback.tsx`.
4. Referencie os `kind` nos slides do catálogo, com `alt` descritivo por etapa.
