---
area: notifications
type: decision
status: current
decision-status: accepted
last_reviewed: 2026-12-02
related:
  - ../README.md
  - ../concepts/changelog-and-read-state.md
  - ../flows/notifications-and-release-popup.md
  - ../../architecture/module-boundaries.md
---

# Decisão — Módulo Acíclico `notifications`, Leitura Híbrida e Mídia em Vídeo Loop

## Problema

Precisávamos lançar a experiência de novidades conectada ao novo cursor `users.last_changelog_seen_at` (PR #153 do backend) com:
1. uma aba/página `/notifications` preparada para crescer além de changelog sem colidir com `/settings/notifications`;
2. acesso rápido no desktop sem abandonar a tela atual e integração limpa na bottom bar mobile de 5 slots;
3. popup automático seletivo apenas para versões relevantes;
4. suporte a demonstrações animadas ("GIFs") leves e acessíveis no Danfy Dark, mesmo antes da gravação final de todos os clipes.

## Decisão

1. **Módulo isolado `src/features/notifications/`** sem dependências em outras features (`app -> auth -> notifications -> shared`), conectado via `NotificationsRoutePage` (`/notifications`) e `AuthAppShell`.
2. **Acesso híbrido:** `NotificationsBellPopover` na sidebar desktop (resumo + *"Marcar tudo como lido"* + *"Ver todas as notificações"*) e dot indicador no botão **Mais** + item **Notificações** no topo do `Sheet` mobile.
3. **Leitura híbrida:** abrir o Popover não zera automaticamente; abrir `/notifications` preserva `initialCutoffMs` para destacar `"Novo"` durante a visita, dispara marcação automática e mantém botão manual *"Marcar tudo como lido"* (inclusive para retry); fechar `WhatsNewModal` marca como lido e grava dispensa em `sessionStorage`.
4. **Controle seletivo de popup:** `announcementMode: 'modal' | 'feed'` em cada release do catálogo estático (`v0.3.0` como `'modal'`; `v0.2.0` e `v0.1.0` como `'feed'`).
5. **Mídia moderna:** `ChangelogMediaPreview` prioriza vídeo curto em loop (`.webm` + `.mp4` + `poster` `.webp`), com `IntersectionObserver`, respeito a `prefers-reduced-motion: reduce` e `ChangelogIllustrationFallback` estilizado em Danfy Dark quando o arquivo ainda não existir ou falhar.

## Consequência

- Fronteira arquitetural limpa e testável, pronta para receber notificações dinâmicas de conta no futuro sem refatorar rotas nem `AuthAppShell`.
- UX equilibrada entre leitura passiva no Popover, leitura confirmada na página/popup e tolerância a falhas de rede.
- Zero layout shift e ativos em `public/changelog/` fora do bundle JS principal.
