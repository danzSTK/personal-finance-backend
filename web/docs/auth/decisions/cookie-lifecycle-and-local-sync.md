---
area: auth
type: decision
status: current
last_reviewed: 2026-12-10
decision-id: DEC-AUTH-007
decision-status: accepted
superseded-by: ./cross-tab-refresh-coordination.md
related:
  - ../README.md
  - ../flows/session-lifecycle.md
  - ../components/session-controls.md
  - ./session-by-http-only-cookie.md
  - ./cross-tab-refresh-coordination.md
---

# DEC-AUTH-007: Ciclo de sessão centralizado

> Parcialmente substituída por [`DEC-AUTH-014`](./cross-tab-refresh-coordination.md) (`superseded-by` parcial; por isso `decision-status` permanece `accepted`): a sincronização entre abas (antes via `localStorage` `auth_logout`) e a regra "toda falha de refresh é terminal" não valem mais. O restante desta decisão segue vigente.

## Problema

Formulários e páginas não devem duplicar refresh, limpeza de cookies ou
sincronização de logout entre abas.

## Decisão

Axios intercepta 401 uma vez, serializa refresh concorrente e repete requests
após `POST /auth/refresh`. Logout HTTP limpa a sessão atual e sempre limpa
Zustand/QueryClient. O store emite um sinal de encerramento para outras abas
(originalmente `localStorage` `auth_logout`; hoje, mensagem `session-ended` no
`BroadcastChannel` `danfy:auth`, conforme `DEC-AUTH-014`).

## Consequência

Fluxos consumidores usam o client compartilhado e não leem tokens. Falha de
refresh é terminal apenas quando `POST /auth/refresh` responde `401`
(`DEC-AUTH-014`; a versão original tratava qualquer erro como terminal).
Change-password não chama logout HTTP porque seu sucesso já revoga todas as
sessões, mas reutiliza a limpeza local.
