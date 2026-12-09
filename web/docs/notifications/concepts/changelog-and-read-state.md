---
area: notifications
type: concept
status: current
last_reviewed: 2026-12-09
related:
  - ../README.md
  - ../flows/notifications-and-release-popup.md
  - ../reference/catalog-and-media.md
---

# Conceitos — Changelog Estático e Estado de Leitura

## Modelo Mental

O conteúdo visual das novidades reside estaticamente no frontend (`CHANGELOG_RELEASES` em `src/features/notifications/data/changelog.entries.ts`), enquanto o backend persiste apenas o cursor monotônico UTC `users.last_changelog_seen_at` (`personal-finance-backend:docs/integrations/users/mark-changelog-seen.md`).

## Data de Corte (`cutoff`) e Cálculo de Não Lidas

A função pura `resolveChangelogCutoffMs` (`src/features/notifications/utils/changelog.utils.ts`) aplica exatamente o contrato do backend:

- `cutoff = max(lastChangelogSeenAt, createdAt)` (quando `lastChangelogSeenAt` é `null`/ausente, `cutoff = createdAt`);
- se `createdAt` for ausente ou inválido, retorna `null` (**fail-closed**: `0` não lidas e sem popup);
- uma release é **não lida** quando `Date.parse(release.publishedAt) > cutoffMs`.

Essa regra garante que usuários recém-cadastrados (`lastChangelogSeenAt: null`, `createdAt >= release.publishedAt`) não recebam badges nem popups de histórico anterior ao cadastro.

## Modos de Anúncio (`announcementMode`)

Cada `ChangelogRelease` declara explicitamente como deve ser anunciada quando não lida:

| Modo | Badge / Popover / `/notifications` | Popup automático (`WhatsNewModal`) | Uso típico |
| --- | --- | --- | --- |
| `'modal'` | Sim | Sim (para usuário `ACTIVE` fora de `/notifications`) | Releases relevantes com novos recursos (`v0.4.0`; a `v0.3.0` permanece `'modal'` como histórico rico) |
| `'feed'` | Sim | Não | Versões passadas (`v0.2.0`, `v0.1.0`) e ajustes menores |

Quando múltiplas releases `'modal'` se acumulam sem leitura, `getPendingModalRelease` seleciona apenas a mais recente (sem empilhar modais) e direciona o restante para `/notifications`. Ex.: um usuário que não leu nem a `v0.3.0` nem a `v0.4.0` vê apenas o popup da `v0.4.0`; a `v0.3.0` segue acessível como release rica em `/notifications`.

## Invariantes de Catálogo

Verificadas continuamente em `src/features/notifications/utils/changelog.utils.test.ts`:
- `publishedAt` sempre em formato ISO 8601 UTC (`...Z`) e `<= Date.now()` (nunca no futuro);
- ordenação estritamente decrescente por `publishedAt`;
- `id`, `version` e `highlights[].id` únicos;
- cada release possui ao menos 1 destaque em `highlights[]`.
