---
area: users
type: integration
status: current
endpoint: PATCH /users/me
---

# Update User Profile

Atualiza os campos simples do perfil do usuário autenticado.

```http
PATCH /users/me
```

## Body

Envie pelo menos um campo:

```json
{
  "firstName": "Daniel",
  "lastName": "Silva"
}
```

| Campo       | Tipo             | Obrigatório | Regra                                                                                                  |
| ----------- | ---------------- | ----------: | ------------------------------------------------------------------------------------------------------ |
| `firstName` | `string \| null` |         não | 2 a 50 caracteres: letras Unicode separadas por espaço, hífen ou apóstrofo (ver abaixo); `null` remove |
| `lastName`  | `string \| null` |         não | Entre 2 e 255 caracteres; `null` remove                                                                |

`firstName` aparece na saudação de e-mails transacionais, então só aceita letras Unicode
(com marcas combinantes) separadas por um único espaço, hífen ou apóstrofo (`'` ou `’`),
após remover espaços externos. Dígitos, `<`, `>`, `/`, `:`, quebras de linha, pontuação e
as palavras `http`, `https` e `www` retornam `400 VALIDATION_ERROR`. `lastName` mantém a
regra de tamanho (2 a 255 caracteres), pois não é usado em e-mails.

Campos omitidos permanecem inalterados. O backend remove espaços externos antes de persistir.

## Resposta `200`

Retorna o perfil completo atualizado:

```json
{
  "id": "550e8400-e29b-41d4-a716-446655440000",
  "email": "daniel@example.com",
  "userName": "daniel",
  "firstName": "Daniel",
  "lastName": "Silva",
  "avatarUrl": "https://assets.example.com/users/550e8400-e29b-41d4-a716-446655440000/avatars/avatar-id.webp",
  "status": "ACTIVE",
  "lastChangelogSeenAt": null,
  "providers": [],
  "createdAt": "2026-06-01T10:00:00.000Z",
  "updatedAt": "2026-06-18T10:00:00.000Z"
}
```

`avatarUrl` pode ser `null` quando o usuário não tiver avatar pronto.

## Erros

| Status | Code                     | Quando                                                             |
| -----: | ------------------------ | ------------------------------------------------------------------ |
|  `400` | `VALIDATION_ERROR`       | Campo enviado falha na validação do DTO                            |
|  `400` | `USER_UPDATE_INPUT_VOID` | Nenhum campo editável foi informado                                |
|  `400` | `INVALID_USER`           | Nome viola regra do domínio (inclusive a allowlist de `firstName`) |
|  `401` | `UNAUTHORIZED`           | Sessão ausente ou inválida                                         |

O frontend deve usar `code`, não `message`, para decidir o comportamento.

## Regras Para O Frontend

- Não envie `userId`.
- Não envie `username` nem `email` nesta rota.
- Envie somente os campos alterados.
- Use `null` quando o usuário quiser remover `firstName` ou `lastName`.
- Atualize o cache local do perfil com o response `200`.
