# 👤 GET /users/me

Retorna o perfil do usuário autenticado.

## Autenticação

Cookie HttpOnly `accessToken` (enviado automaticamente pelo navegador/cliente HTTP).

## Request

```http
GET /users/me
```

## Success (`200`)

Body: `UserProfileResponseDto`.

```json
{
  "id": "550e8400-e29b-41d4-a716-446655440000",
  "firstName": "João",
  "lastName": "Silva",
  "userName": "joao_silva",
  "email": "joao.silva@email.com",
  "avatarUrl": "https://assets.example.com/users/550e8400-e29b-41d4-a716-446655440000/avatars/fe52a36f-5fc7-43ce-8827-52a6aa17d478.webp",
  "status": "ACTIVE",
  "timezone": "America/Sao_Paulo",
  "lastChangelogSeenAt": "2026-12-01T18:05:00.000Z",
  "createdAt": "2026-06-20T12:00:00.000Z",
  "updatedAt": "2026-06-20T12:00:00.000Z",
  "providers": []
}
```

## Avatar

`avatarUrl` é `string | null`.

- Quando existe avatar atual e o asset está `READY`, o backend retorna uma URL pública pronta para renderização.
- Quando o usuário não tem avatar, ou quando a referência ainda não aponta para um asset pronto, o valor é `null`.
- O frontend não deve montar URL a partir de `assetId`, bucket ou storage key.

## Changelog (`lastChangelogSeenAt`)

`lastChangelogSeenAt` é `string | null` (ISO 8601 UTC).

- Usuários recém-criados (e usuários que nunca confirmaram leitura) recebem `null`.
- Para calcular novidades não lidas sem exibir histórico anterior ao cadastro, o frontend deve usar `cutoff = max(lastChangelogSeenAt, createdAt)` (ou `lastChangelogSeenAt ?? createdAt`) e considerar não lidas apenas entradas com `publishedAt > cutoff`.
- Para confirmar a leitura e sincronizar entre dispositivos, chame [`POST /users/me/changelog-seen`](../users/mark-changelog-seen.md).

## Timezone (`timezone`)

`timezone` é `string` (token IANA oficial, valor padrão `'America/Sao_Paulo'`), exposto em modo **somente leitura**.

- Define o fuso civil usado pelo backend para determinar `"hoje"` (`referenceDate`) e a competência mensal corrente em consultas dependentes de calendário, como [`GET /budgets`](../budgets/get-budgets-overview.md).
- O catálogo oficial de fusos suportados (`SUPPORTED_USER_TIMEZONES`) pertence exclusivamente ao backend.

## cURL

```bash
curl -X GET http://localhost:3000/users/me -b cookies.txt
```
