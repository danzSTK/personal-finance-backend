---
area: notifications
feature: changelog-and-notifications
type: spec-tasks
status: current
last_reviewed: 2026-12-02
related:
  - ./requirements.md
  - ./design.md
  - ./decisions.md
---

# Tasks — Central de Notificações, Novidades (Changelog) e Popup de Release

## Fase 1 — Contrato `auth`, Erros e Fundação do Módulo `notifications`

- [x] 1. Atualizar contrato de usuário e constantes em `src/features/auth/`:
  - Adicionar `lastChangelogSeenAt?: string | null` em `User` e `MarkChangelogSeenResponse` em `src/features/auth/types/auth.types.ts`;
  - Adicionar `notifications: '/notifications'` em `AUTH_ROUTES` e `markChangelogSeen: '/users/me/changelog-seen'` em `AUTH_API_ENDPOINTS` (`src/features/auth/constants/auth.constants.ts`);
  - Implementar `parseMarkChangelogSeenResponse` e `useMarkChangelogSeen` em `src/features/auth/api/mutations.ts` com atualização monotônica de `AUTH_QUERY_KEYS.user` e `useAuthStore`;
  - Criar teste unitário `src/features/auth/api/markChangelogSeenMutation.test.tsx`.
- [x] 2. Adicionar contexto de erro `'user.changelog.seen'` em `src/shared/errors/resolveApiError.ts` (com teste em `resolveApiError.test.ts`).
- [x] 3. Criar tipos, constantes e utilitários puros em `src/features/notifications/`:
  - `types/notifications.types.ts`, `constants/notifications.constants.ts`;
  - `utils/changelog.utils.ts` (`resolveChangelogCutoffMs`, `isReleaseUnread`, `getUnreadReleases`, `getPendingModalRelease`, `getChangelogNotificationState`);
  - `utils/notificationsUrl.utils.ts` (parse/serialize de `tag`, `q`, `release`);
  - `data/changelog.entries.ts` com `v0.3.0` (modal + 3 destaques ricos com slots de vídeo/GIF e CTAs) e `v0.2.0` / `v0.1.0` (feed editorial texto + imagem opcional);
  - `public/changelog/README.md` com convenção de nomes e comando `ffmpeg` para gerar `.webm`, `.mp4` e `-poster.webp`;
  - Testes unitários `changelog.utils.test.ts` (incluindo validação de integridade do catálogo e `publishedAt <= now`) e `notificationsUrl.utils.test.ts`.

## Fase 2 — Componentes de Mídia e Superfícies de Notificação (Atomic Design)

- [x] 4. Implementar atoms e molecules em `src/features/notifications/components/`:
  - `atoms/ChangelogTagBadge.tsx`, `atoms/UnreadIndicator.tsx` e `atoms/ChangelogIllustrationFallback.tsx` (previews visuais estilizados em Danfy Dark para `fiscal-notes-reader`, `notifications-hub` e `account-templates`);
  - `hooks/useReducedMotion.ts`;
  - `molecules/ChangelogMediaPreview.tsx` (vídeo loop `.webm`/`.mp4` + `gif` + `image`, `IntersectionObserver`, `prefers-reduced-motion`, controle play/pause e fallback elegante) + `ChangelogMediaPreview.test.tsx`;
  - `molecules/NotificationSummaryItem.tsx` e `molecules/ChangelogHighlightCard.tsx`.
- [x] 5. Implementar organisms em `src/features/notifications/components/organisms/`:
  - `NotificationsBellPopover.tsx` (Popover na sidebar desktop com badge/dot, resumo recente, botão *"Marcar tudo como lido"*, `ApiErrorAlert` inline e link *"Ver todas as notificações"*) + `NotificationsBellPopover.test.tsx`;
  - `hooks/useWhatsNewModalController.ts` (elegibilidade `ACTIVE`, guarda contra rota `/notifications` e dispensa em `sessionStorage` por `userId + releaseId`);
  - `WhatsNewModal.tsx` (`Dialog` desktop / `Drawer` mobile com `Carousel` para múltiplos destaques da `v0.3.0`, CTAs e marcação de leitura ao fechar) + `WhatsNewModal.test.tsx`;
  - `ChangelogReleaseCard.tsx` (layout de destaque para releases `'modal'` e layout editorial compacto para releases passadas).

## Fase 3 — Página `/notifications`, Shell e Roteamento

- [x] 6. Implementar `src/features/notifications/components/pages/NotificationsPage.tsx`, `NotificationsPage.test.tsx` e API pública `src/features/notifications/index.ts`:
  - Cabeçalho com botão *"Marcar tudo como lido"* / estado *"Tudo em dia"*;
  - Snapshot de `initialCutoffMs` + disparo automático de leitura ao montar (quando `ACTIVE` e `unreadCount > 0`) + retry explícito em caso de erro (`ApiErrorAlert`);
  - Filtros por categoria + `ExpandableSearch` sincronizados na URL + foco/scroll para `?release=<id>` + empty state com *"Limpar filtros"*.
- [x] 7. Integrar no shell autenticado e rotas:
  - Criar compositor fino `src/app/pages/NotificationsRoutePage.tsx`;
  - Registrar `/notifications` e `DOCUMENT_TITLE_ROUTES` em `src/app/routes/index.tsx`;
  - Integrar `NotificationsBellPopover` (desktop sidebar), badge/item **Notificações** no `Sheet` **Mais** (mobile) e `WhatsNewModal` em `src/features/auth/components/templates/AuthAppShell.tsx` (incluindo `activeSection: 'notifications'`);
  - Atualizar `src/features/auth/components/templates/AuthAppShell.test.tsx`.

## Fase 4 — Qualidade, Verificação e Documentação Modular Viva

- [x] 8. Validar qualidade completa:
  - `npm test` (Vitest)
  - `npm run lint` (ESLint `--max-warnings 0`)
  - `npm run build` (`tsc && vite build`)
- [x] 9. Atualizar documentação viva e instruções locais:
  - Criar `src/features/notifications/AGENTS.md` e `docs/notifications/{README.md,concepts/,flows/,components/,decisions/,reference/}`;
  - Atualizar `docs/auth/README.md`, `docs/auth/reference/api-and-routes.md`, `src/features/auth/AGENTS.md`;
  - Atualizar `docs/architecture/module-boundaries.md` e `docs/README.md`;
  - Atualizar status da spec em `docs/specs/notifications/changelog-and-notifications/specs/*.md` para `current` ao concluir.
