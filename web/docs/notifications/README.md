---
area: notifications
type: index
status: current
last_reviewed: 2026-12-09
related:
  - ../README.md
  - ../architecture/module-boundaries.md
  - ../architecture/api-error-handling.md
  - ../auth/README.md
  - ./concepts/changelog-and-read-state.md
  - ./flows/notifications-and-release-popup.md
  - ./components/notifications-ui.md
  - ./reference/catalog-and-media.md
  - ./decisions/notifications-module-and-hybrid-read-model.md
---

# Módulo `notifications` — Documentação Viva

O módulo `notifications` (`src/features/notifications/`) implementa a **Central de Notificações e Novidades** do Danfy Finance:

- catálogo estático tipado de releases (`v0.4.0` em destaque rico — Orçamentos, Subcategorias, Modo privacidade e Melhorias do dia a dia — com carrosséis ilustrados, e histórico `v0.3.0`/`v0.2.0`/`v0.1.0`);
- página dedicada `/notifications` com filtros/busca na URL e deep link por release;
- Popover de resumo rápido na sidebar desktop (`NotificationsBellPopover`) e entrada com indicador no menu mobile `Mais`;
- popup automático responsivo (`WhatsNewModal`) disparado seletivamente para releases relevantes (`announcementMode: 'modal'`).

## Mapa de Leitura

- [Conceitos — Changelog e Estado de Leitura](./concepts/changelog-and-read-state.md) — Fórmula de corte `max(lastChangelogSeenAt, createdAt)`, `announcementMode` e integridade do catálogo.
- [Fluxos — Notificações e Popup de Release](./flows/notifications-and-release-popup.md) — Jornada ponta a ponta, gatilhos híbridos de `POST /users/me/changelog-seen` e recuperação de erros.
- [Componentes — Arquitetura UI (Atomic Design)](./components/notifications-ui.md) — Hierarquia de componentes, donos de estado, mídia em loop e acessibilidade.
- [Referência — Catálogo, URL e Pipeline de Mídia](./reference/catalog-and-media.md) — Contratos públicos (`index.ts`), query params, códigos de erro e conversão `ffmpeg` em `public/changelog/`.
- [Decisão — Módulo Acíclico e Leitura Híbrida](./decisions/notifications-module-and-hybrid-read-model.md) — ADRs de fronteira, navegação e estratégia de mídia/leitura.

## Contratos Backend Relacionados

- `personal-finance-backend:docs/integrations/auth/get-me.md` (`lastChangelogSeenAt`, `createdAt`, `status`)
- `personal-finance-backend:docs/integrations/users/mark-changelog-seen.md` (`POST /users/me/changelog-seen`)
- `personal-finance-backend:docs/specs/users/changelog-seen/specs/decisions.md`

## Gaps / Evoluções Futuras

- Alertas dinâmicos da conta (vencimentos, transações pendentes e eventos de segurança) ainda não possuem endpoints backend; `/notifications` foi estruturada para incorporá-los sem redesenho, mantendo `/settings/notifications` reservada às preferências de envio.
- Os arquivos binários gravados de demonstração para `public/changelog/<versao>/` (ex.: `v0-4-0`) podem ser adicionados incrementalmente conforme `public/changelog/README.md` (enquanto ausentes, a molécula `ChangelogIllustrationFallback` renderiza as cenas nativas em Danfy Dark).
