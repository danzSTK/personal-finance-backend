# 🔄 POST /auth/refresh

Renova a sessão usando `refreshToken` cookie (HttpOnly) e rotaciona tokens.

## Request

```http
POST /auth/refresh
```

Sem body. O cookie é enviado automaticamente.

## Success (`200`)

- `Set-Cookie: accessToken=...` (novo)
- `Set-Cookie: refreshToken=...` (novo)
- Body:

```json
{
  "message": "Tokens refreshed successfully"
}
```

## Erros (`401`)

- `INVALID_REFRESH_TOKEN` ou `UNAUTHORIZED`: refresh token ausente, expirado, encerrado por logout ou revogado. Redirecione para login.
- `POTENTIAL_SESSION_HIJACKING`: o refresh token já havia sido rotacionado (qualquer token anterior da cadeia, mesmo depois de várias rotações). O backend revoga **todas** as sessões do usuário e invalida os access tokens vivos; é necessário novo login.

Cada refresh token vale para uma única rotação e não há janela de tolerância: **serialize as chamadas de `POST /auth/refresh`** (por exemplo, com lock entre abas) e reutilize o resultado para as requisições que aguardam. Duas chamadas concorrentes com o mesmo cookie derrubam a sessão. O contrato HTTP não muda com a família do token (claim interno `fid`): o cookie continua opaco para o cliente.

## Frontend

Em erro `401` de rota protegida, chame refresh e repita a request original:

```ts
await axios.post('/auth/refresh', {}, { withCredentials: true });
```

Sem ler token do response, sem `localStorage`, sem header Bearer.
