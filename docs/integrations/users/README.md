---
area: users
type: integration
status: current
---

# Users Integration

Este diretório descreve as rotas HTTP de perfil do usuário autenticado.

## Autenticação

As rotas de perfil usam o cookie HttpOnly `accessToken`. O frontend deve enviar requests com `credentials: 'include'` ou `withCredentials: true`.

O `userId` nunca deve ser enviado no body; o backend identifica o usuário pela sessão.

## Endpoints

- [GET /users/me](../auth/get-me.md) retorna o perfil autenticado com `avatarUrl` (quando houver avatar pronto), `timezone` (somente leitura, default `'America/Sao_Paulo'`) e `lastChangelogSeenAt`.
- [POST /users/me/changelog-seen](./mark-changelog-seen.md)
- [PATCH /users/me](./update-user-profile.md)
- [PUT /users/me/username](./update-username.md)
- [PUT /users/me/avatar](./update-user-avatar.md)
- [DELETE /users/me/avatar](./remove-user-avatar.md)

### `timezone` em `GET /users/me`

- `timezone` é um identificador IANA oficial (ex.: `'America/Sao_Paulo'`) retornado em modo **somente leitura** pelo backend.
- É usado pelo servidor para calcular `"hoje"` (`referenceDate`) e a competência mensal corrente sem distorção de virada de mês em UTC (ex.: [`GET /budgets`](../budgets/get-budgets-overview.md)).
- O catálogo oficial de fusos suportados (`SUPPORTED_USER_TIMEZONES`) é mantido exclusivamente pelo backend; na V1 não há endpoint de alteração pelo usuário.

Username e email não são alterados por `PATCH /users/me`:

- username usa `PUT /users/me/username`, com disponibilidade, normalização e unicidade;
- email terá fluxo próprio de segurança, confirmação e providers de autenticação.

Contrato geral de erros: [Error contract](../errors.md).
