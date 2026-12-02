---
area: users
type: spec-tasks
status: current
related:
  - ./requirements.md
  - ./design.md
  - ./decisions.md
---

# Tasks — Estado de Leitura do Changelog (`last_changelog_seen_at`)

## Banco de Dados e Persistência

- [x] 1. Criar migration `1789100200000-AddUserLastChangelogSeenAt.ts` adicionando `users.last_changelog_seen_at TIMESTAMPTZ NULL` (com `down` simétrico).
- [x] 2. Atualizar `UserOrmEntity`, `UserMapper` e `CachedUserRepository` (com hidratação retrocompatível para entradas em cache sem o campo).

## Domínio e Aplicação

- [x] 3. Adicionar `lastChangelogSeenAt` e o método monotônico `markChangelogSeen(seenAt: Date)` na entidade `User` (`user.entity.ts`).
- [x] 4. Criar `MarkChangelogSeenUseCase` e seus DTOs em `api/src/modules/users/application/use-cases/mark-changelog-seen/` e registrá-lo em `UsersCoreModule`.

## Apresentação e Contrato HTTP

- [x] 5. Adicionar `USER_CHANGELOG_SEEN: 'user.changelog_seen'` em `response-object.constants.ts`.
- [x] 6. Expor `lastChangelogSeenAt` em `UserProfileResponseDto` e atualizar o Swagger de `GET /users/me`.
- [x] 7. Criar `MarkChangelogSeenResponseDto` e adicionar `POST /users/me/changelog-seen` (`200 OK`) em `UsersController`.

## Testes

- [x] 8. Criar testes unitários para `User.markChangelogSeen`, `MarkChangelogSeenUseCase` e hidratação retrocompatível de `CachedUserRepository`.
- [x] 9. Adicionar testes E2E HTTP cobrindo `GET /users/me` (`lastChangelogSeenAt`), `POST /users/me/changelog-seen` (`200`) e proteção `401`.
- [x] 10. Adicionar teste de integração PostgreSQL validando `1789100200000-AddUserLastChangelogSeenAt` (`up/down/up` + escrita estilo `v0.2.0`).

## Documentação e Verificação

- [x] 11. Atualizar `docs/database/schema.md`, `docs/users/README.md`, `docs/users/flows/mark-changelog-seen.md`, `docs/integrations/auth/get-me.md`, `docs/integrations/users/README.md`, `docs/integrations/users/mark-changelog-seen.md` e `docs/tests/**`.
- [x] 12. Executar `npm run build`, `npm run typecheck`, `npm run lint:check`, testes unitários, E2E e integração relevantes.
