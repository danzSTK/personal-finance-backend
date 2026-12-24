# Módulo `notifications` — Instruções Locais

Este módulo encapsula a **Central de Notificações e Novidades (Changelog)** do Danfy Finance (`/notifications`), o Popover de resumo na barra lateral desktop (`NotificationsBellPopover`), o popup automático de releases relevantes (`WhatsNewModal`) e o preview de mídia animada/estática (`ChangelogMediaPreview`).

## Documentação Obrigatória

Antes de planejar, editar ou revisar código neste módulo, leia:

- `docs/notifications/README.md` — Índice geral, mapa de leitura e cobertura do módulo.
- `docs/notifications/concepts/changelog-and-read-state.md` — Data de corte `max(lastChangelogSeenAt, createdAt)`, `announcementMode` e integridade do catálogo estático.
- `docs/notifications/flows/notifications-and-release-popup.md` — Fluxos de `/notifications`, Popover desktop, menu mobile `Mais`, popup automático e tratamento de falhas.
- `docs/notifications/components/notifications-ui.md` — Composição por Atomic Design, donos de estado e acessibilidade de movimento.
- `docs/notifications/reference/catalog-and-media.md` — Convenções de catálogo estático, query params e pipeline de vídeos/GIFs em `public/changelog/`.
- `docs/architecture/module-boundaries.md` — Fronteira acíclica estrita do módulo.

## Regras de Fronteira e Invariantes

- **Fronteira acíclica estrita:** `src/features/notifications/` **não** deve importar de `auth`, `accounts`, `categories`, `transactions`, `fiscal-notes` ou `src/app/`. Consuma apenas `@/shared/*` e pacotes externos. Toda exposição externa acontece exclusivamente via `src/features/notifications/index.ts`.
- **Separação de responsabilidades:** a persistência HTTP (`GET /users/me` e `POST /users/me/changelog-seen`) pertence a `src/features/auth/`; `notifications` recebe snapshot de usuário (`ChangelogUserSnapshot`) e callbacks (`onMarkAllSeen`, `onNavigate`) via props/compositores (`NotificationsRoutePage` e `AuthAppShell`).
- **Contrato temporal do catálogo (`CHANGELOG_RELEASES`):**
  - Declare `publishedAt` sempre em ISO 8601 UTC (`...Z`), igual ou anterior ao instante real de publicação (nunca datas futuras).
  - Mantenha releases ordenadas da mais recente para a mais antiga, com `id`, `version` e `highlights[].id` únicos.
  - Use `announcementMode: 'modal'` apenas em releases relevantes que pedem popup automático; versões históricas ou menores devem usar `'feed'`.
- **Proteção para novos usuários e contas pendentes:**
  - `cutoff = max(lastChangelogSeenAt, createdAt)`; falhe fechado (`cutoff = null`) quando `createdAt` estiver ausente ou inválido.
  - Nunca abra popup automático nem dispare marcação automática para usuários com `status !== 'ACTIVE'`.
- **Mídia e acessibilidade:** `ChangelogMediaPreview` deve respeitar `prefers-reduced-motion: reduce`, manter `aspect-ratio` fixo e exibir `ChangelogIllustrationFallback` (sem ícone quebrado) caso um vídeo/imagem falhe ao carregar. As ilustrações seguem a arquitetura palco + cena: o átomo `ChangelogStageCanvas` (`role="img"`), um átomo de cena por grupo (`<Grupo>ChangelogScene`, tipado por `<Grupo>IllustrationKind`, só `react`/`lucide-react`/`cn`/tipos) e a molécula despachante `ChangelogIllustrationFallback`; valores das cenas são fictícios e não passam por `MoneyValue`.
- **Sincronização documental:** qualquer mudança em regras de corte, catálogo, fluxos de leitura, componentes ou mídia exige atualização de `docs/notifications/` e deste `AGENTS.md` na mesma entrega.
