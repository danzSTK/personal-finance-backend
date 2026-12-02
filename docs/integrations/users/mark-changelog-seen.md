---
area: users
type: integration
status: current
endpoint: POST /users/me/changelog-seen
---

# Mark Changelog Seen

Registra o instante UTC atual do servidor como a última visualização confirmada das notas de atualização ("Novidades") pelo usuário autenticado.

```http
POST /users/me/changelog-seen
```

## Autenticação

Cookie HttpOnly `accessToken` (`credentials: 'include'` no `fetch` ou `withCredentials: true` no `axios`).

O usuário é identificado exclusivamente pela sessão autenticada. Não envie `userId`.

## Request Body

Este endpoint **não recebe body**. O timestamp é gerado exclusivamente pelo relógio UTC do servidor para evitar clock skew e impedir que o cliente grave datas futuras arbitrárias.

## Resposta `200`

```json
{
  "object": "user.changelog_seen",
  "lastChangelogSeenAt": "2026-12-01T18:05:00.000Z"
}
```

| Campo | Tipo | Descrição |
| --- | --- | --- |
| `object` | `"user.changelog_seen"` | Identificador estável do shape de resposta (`RESPONSE_OBJECT_TYPES.USER_CHANGELOG_SEEN`) |
| `lastChangelogSeenAt` | `string` (ISO 8601 UTC) | Instante UTC persistido em `users.last_changelog_seen_at` |

## Idempotência e Comportamento Monotônico

- O endpoint é idempotente e monotônico: chamadas repetidas ou concorrentes nunca retrocedem `lastChangelogSeenAt` para um instante anterior ao já persistido.
- Após o `200`, o cache do usuário é atualizado imediatamente e chamadas subsequentes a `GET /users/me` retornam o novo `lastChangelogSeenAt`.

## Erros

| Status | Code | Quando |
| -----: | --- | --- |
| `401` | `UNAUTHORIZED` | Sessão ausente, inválida ou expirada |
| `403` | `EMAIL_VERIFICATION_REQUIRED` | Usuário autenticado ainda está em `PENDING_EMAIL_VERIFICATION` |
| `404` | `USER_NOT_FOUND` | Usuário autenticado não existe mais na persistência |

## Regras Para O Frontend

- Dispare `POST /users/me/changelog-seen` sem body quando o usuário abrir ou confirmar a leitura do modal/painel de novidades.
- Use `max(lastChangelogSeenAt, createdAt)` (obtidos em [`GET /users/me`](../auth/get-me.md)) como data de corte para calcular entradas não lidas (`entry.publishedAt > cutoff`), garantindo que usuários recém-cadastrados (`lastChangelogSeenAt: null`) não vejam histórico anterior ao cadastro como não lido.
- Atualize o estado local do perfil com o `lastChangelogSeenAt` devolvido no `200` para sincronizar badge e UI imediatamente.
- Em cada entrada estática de changelog no frontend, declare `publishedAt` em UTC igual ou anterior ao horário real de publicação (nunca datas futuras).

## cURL

```bash
curl -X POST http://localhost:3000/users/me/changelog-seen -b cookies.txt
```
