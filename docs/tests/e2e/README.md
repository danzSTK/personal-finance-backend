---
area: tests
type: index
status: current
last_reviewed: 2026-12-17
related:
  - ../README.md
  - ./jwt-edge-hardening.md
  - ./swagger.md
---

# Suítes E2E

As suítes E2E atuais inicializam uma aplicação HTTP NestJS com Supertest, mas não
dependem de Docker ou serviços persistentes. Elas executam no job
`Unit and E2E tests` por `npm run test:e2e`.

| Suíte                                                       | Responsabilidade principal                    | Dependência externa |
| ----------------------------------------------------------- | --------------------------------------------- | ------------------- |
| [app](./app.md)                                             | contrato `GET /`                              | nenhuma             |
| [change-password](./change-password.md)                     | contrato HTTP da alteração de senha           | nenhuma             |
| [sign-in](./sign-in.md)                                     | contrato HTTP do `POST /auth/sign-in` (validação do corpo, 400 vs 401) | nenhuma |
| [email-verification-resend](./email-verification-resend.md) | contrato HTTP de resend/status de verificação | nenhuma             |
| [link-email-provider](./link-email-provider.md)             | contrato HTTP do vínculo EMAIL                | nenhuma             |
| [google-login](./google-login.md)                           | redirects do callback Google, `state`/PKCE dos fluxos OAuth do Google e acesso de contas com e-mail pendente | nenhuma |
| [jwt-edge-hardening](./jwt-edge-hardening.md)               | invalidação seletiva de cookies no `JwtAuthGuard`, validação de `typ`/`HS256`, preservação de `503 DATABASE_UNAVAILABLE` e telemetria Zero-PII (`auth_jwt_rejected_total` e `AUTH_JWT_REJECTED`) | nenhuma |
| [account-templates](./account-templates.md)                 | catálogo e contrato visual de accounts        | nenhuma             |
| [fiscal-notes](./fiscal-notes.md)                           | contrato HTTP de leitura, importação e vínculo de NFC-e | nenhuma   |
| [observability](./observability.md)                         | contrato HTTP de `X-Request-Id`, `/health/liveness` e alerta em erro 500 | nenhuma |
| [swagger](./swagger.md)                                     | montagem condicional do Swagger via `configureSwagger(app, enabled)` (`404` vs `200` em `/docs`, `/docs-json` e `/docs-yaml`) | nenhuma |
| [user-changelog-seen](./user-changelog-seen.md)             | contrato HTTP de `GET /users/me` (`lastChangelogSeenAt`) e `POST /users/me/changelog-seen` | nenhuma |
| [categories-subcategories](./categories-subcategories.md)   | contrato HTTP de subcategorias (`parentId`, `children`, erros hierárquicos) e filtro hierárquico em `GET /transactions` | nenhuma |
| [budgets](./budgets.md)                                     | contrato HTTP de `budgets` (`GET`/`POST`/`PATCH`/`DELETE /budgets`, `POST /budgets/copy`) e `timezone` em `GET /users/me` | nenhuma |
| [sign-up-first-name](./sign-up-first-name.md)               | contrato HTTP de `POST /auth/sign-up` para a allowlist de `firstName` (`400 VALIDATION_ERROR`) | nenhuma |
| [route-input-limits](./route-input-limits.md)       | limites de borda: `:id` UUID em `accounts`/`categories`, `page` máximo e `sortOrder` máximo (`400` sem alerta operacional) | nenhuma |
| [auth-throttle](./auth-throttle.md)                         | `THROTTLE_AUTH_SIGNIN_*` / `THROTTLE_AUTH_SIGNUP_*` efetivos em `POST /auth/sign-in` e `POST /auth/sign-up` (`429` no limite configurado e no default) | nenhuma |

Se um E2E passar a exigir PostgreSQL, Redis ou outro serviço real, reclassifique o
cenário como integração ou atualize previamente a arquitetura e a pipeline.
