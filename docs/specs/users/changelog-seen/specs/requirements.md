---
area: users
type: spec-requirements
status: current
related:
  - ../../../../users/README.md
  - ../../../../database/schema.md
  - ../../../../integrations/auth/get-me.md
  - ../../../../integrations/users/README.md
  - ../../../../platform/dates-and-times/dates-and-times.md
  - ../../../../platform/response-objects/response-objects.md
---

# Requirements — Estado de Leitura do Changelog (`last_changelog_seen_at`)

## Objetivo

Permitir que o frontend sincronize entre dispositivos o estado de leitura das notas de atualização ("Novidades" / changelog visual voltado ao usuário final), mantendo o conteúdo das notas estático no frontend e armazenando no backend apenas o instante UTC da última visualização confirmada pelo usuário.

## Contexto e Fontes

- Documentação do módulo `users`: `docs/users/README.md`
- Contrato de `GET /users/me`: `docs/integrations/auth/get-me.md`
- Schema do banco: `docs/database/schema.md`
- Padrão de datas e instantes: `docs/platform/dates-and-times/dates-and-times.md`
- Padrão de objetos de resposta: `docs/platform/response-objects/response-objects.md`

## Escopo (In Scope)

- Nova coluna `last_changelog_seen_at` (`timestamptz`, `nullable`) na tabela `users` via migration aditiva (expand).
- Exposição de `lastChangelogSeenAt` (`string | null` em ISO 8601 UTC) em `UserProfileResponseDto` (retornado por `GET /users/me` e demais endpoints que retornam o perfil do usuário).
- Novo endpoint autenticado `POST /users/me/changelog-seen` (sem body) que registra o instante atual do servidor (`now()` UTC) como `last_changelog_seen_at`, atualiza/invalida o cache do usuário e retorna `{ object: "user.changelog_seen", lastChangelogSeenAt }`.
- Testes unitários, E2E e integração PostgreSQL da migration.
- Atualização de `docs/database/schema.md`, Swagger, `docs/users/**`, `docs/integrations/auth/get-me.md` e `docs/integrations/users/**`.

## Fora de Escopo (Out of Scope)

- Armazenamento, versionamento ou CRUD do conteúdo das notas de atualização no backend (o conteúdo público reside inicialmente no frontend).
- Rastreamento granular por item individual de changelog (tabela `user_changelog_reads`).
- Envio de e-mails ou push notifications de release.

## Regras de Negócio

1. **Estado inicial**
   - WHEN um novo usuário é criado
   - THE SYSTEM SHALL iniciar `last_changelog_seen_at` como `null`.
   - Nota de contrato com o frontend: o frontend deve usar `max(lastChangelogSeenAt, createdAt)` (ou `lastChangelogSeenAt ?? createdAt`) como referência de corte para que usuários recém-cadastrados não recebam badges ou popups de atualizações anteriores ao seu cadastro.

2. **Leitura via perfil (`/users/me`)**
   - WHEN um cliente autenticado chamar `GET /users/me` (ou endpoints que retornam `UserProfileResponseDto`)
   - THE SYSTEM SHALL incluir `lastChangelogSeenAt` no formato ISO 8601 UTC (`string`) quando definido, ou `null` quando nunca confirmado.

3. **Confirmação de leitura (`POST /users/me/changelog-seen`)**
   - WHEN um usuário autenticado chamar `POST /users/me/changelog-seen`
   - THE SYSTEM SHALL gravar o instante atual do servidor (UTC) em `users.last_changelog_seen_at` e retornar HTTP `200` com `{ object: "user.changelog_seen", lastChangelogSeenAt }`.
   - WHEN `POST /users/me/changelog-seen` for chamado repetidamente
   - THE SYSTEM SHALL operar de forma idempotente e monotônica (nunca regredir `last_changelog_seen_at` para um instante anterior ao já persistido).
   - WHEN a requisição não possuir sessão autenticada válida
   - THE SYSTEM SHALL retornar `401`.
   - WHEN o usuário autenticado não existir mais na persistência
   - THE SYSTEM SHALL retornar `404` (`USER_NOT_FOUND`).

4. **Compatibilidade de Rollback (`v0.2.0` <-> `v0.3.0`)**
   - WHEN a migration que adiciona `users.last_changelog_seen_at` já estiver aplicada e ocorrer rollback para `v0.2.0`
   - THE SYSTEM SHALL manter `v0.2.0` 100% funcional, pois a coluna é `nullable` e não exigida por `v0.2.0`.
   - WHEN o Redis ainda contiver entradas `users:id:*` gravadas pela `v0.2.0` (sem a propriedade `lastChangelogSeenAt`)
   - THE SYSTEM SHALL hidratar `lastChangelogSeenAt` como `null` sem erro.

## Casos Limite

- **Chamadas concorrentes em duas abas/dispositivos:** a regra monotônica garante que o timestamp persistido não retroceda; o cache do usuário é invalidado e atualizado com o valor mais recente.
- **Usuário com e-mail pendente de verificação (`PENDING_EMAIL_VERIFICATION`):** `GET /users/me` já aceita `PENDING_EMAIL_VERIFICATION` e devolverá `lastChangelogSeenAt: null`; `POST /users/me/changelog-seen` exige usuário autenticado e verificado, seguindo o mesmo padrão de `PATCH /users/me` e demais mutações de perfil.
- **Body inesperado enviado no `POST /users/me/changelog-seen`:** o endpoint não espera body (não declara `@Body()`); o valor é sempre gerado pelo relógio do servidor para evitar adulteração pelo cliente.

## Critérios de Aceite

- [ ] Migration aditiva `users.last_changelog_seen_at TIMESTAMPTZ NULL` validada em PostgreSQL 16 real com `up -> down -> up` e compatibilidade com inserts/selects equivalentes à `v0.2.0`.
- [ ] `GET /users/me` retorna `lastChangelogSeenAt` (`string | null`) e Swagger documenta o campo.
- [ ] `POST /users/me/changelog-seen` retorna `200` com `{ object: "user.changelog_seen", lastChangelogSeenAt }`, atualiza banco e cache, e reflete imediatamente em chamadas subsequentes a `GET /users/me`.
- [ ] Usuários não autenticados recebem `401`.
- [ ] `docs/database/schema.md`, `docs/users/**`, `docs/integrations/auth/get-me.md` e `docs/integrations/users/**` atualizados.
