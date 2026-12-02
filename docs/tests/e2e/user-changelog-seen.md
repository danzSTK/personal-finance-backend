# `user-changelog-seen.e2e-spec.ts`

## Classificação e objetivo

- Arquivo: `api/test/user-changelog-seen.e2e-spec.ts`
- Categoria: E2E
- Objetivo: validar o contrato HTTP de exposição de `lastChangelogSeenAt` em `GET /users/me` e confirmação de leitura em `POST /users/me/changelog-seen` (`200`, `401`, `404`).
- Fora de escopo: validação criptográfica de JWT/cookies, guard de `PENDING_EMAIL_VERIFICATION`, persistência real em PostgreSQL e cache real em Redis.

## Comportamentos comprovados

- `POST /users/me/changelog-seen` sem sessão autenticada retorna `401 UNAUTHORIZED` sem invocar o use case;
- `GET /users/me` expõe `lastChangelogSeenAt` como `null` inicialmente e como string ISO 8601 UTC após a visualização ser registrada;
- `POST /users/me/changelog-seen` autenticado retorna `200 OK` com `{ object: "user.changelog_seen", lastChangelogSeenAt }` e encaminha `{ userId }` da sessão ao use case;
- `POST /users/me/changelog-seen` mapeia `UserNotFoundError` para `404 USER_NOT_FOUND` via `AppExceptionFilter`.

## Composição

- Componentes reais: aplicação NestJS, `UsersController`, `UserProfileResponseDto`, `MarkChangelogSeenResponseDto`, `ValidationPipe` global, `AppExceptionFilter`, roteamento HTTP e Supertest.
- Componentes mockados: `GetUserProfileUseCase`, `MarkChangelogSeenUseCase`, demais use cases de `UsersController` e `TestSessionGuard` (guard sintético que reproduz `401` e injeta o usuário sintético na request).

## Dependências de execução

| Dependência | Versão | Provisionamento | Obrigatória |
| ----------- | ------ | --------------- | ----------- |
| Nenhuma externa | — | processo Jest/Nest em memória | — |

- Docker: não.
- Rede externa: não.
- Credenciais reais: não.
- Portas: porta efêmera em memória gerenciada pelo Supertest.

## Isolamento e cleanup

Recria o `User` sintético e reseta todos os mocks em `beforeEach` (`jest.clearAllMocks()`). A aplicação NestJS é encerrada em `afterAll`.

## Execução

```bash
# Diagnóstico direcionado
npm run test:e2e -- user-changelog-seen.e2e-spec.ts

# Validação agregada obrigatória
npm run test:e2e
```

- Job de CI: `Unit and E2E tests`.
- Falhas de ambiente conhecidas: nenhuma específica além de dependências Node padrão.

## Quando atualizar

Atualizar esta página quando mudarem rotas (`/users/me`, `/users/me/changelog-seen`), shape de resposta (`object: "user.changelog_seen"`, `lastChangelogSeenAt`), códigos de erro, mocks ou guard de teste.
