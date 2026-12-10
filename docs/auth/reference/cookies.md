---
area: auth
type: reference
status: current
related:
  - ../concepts/cookie-based-auth.md
  - ../decisions/use-http-only-cookies.md
---

# Cookies Auth

| Cookie                 | Path                                   | Uso                                                               |
| ---------------------- | -------------------------------------- | ----------------------------------------------------------------- |
| `accessToken`          | `/`                                    | Autenticar rotas protegidas                                       |
| `refreshToken`         | `/auth`                                | Renovar sessão e logout                                           |
| `googleOAuthState`     | `/auth/google/callback`                | Liga o `state` do login Google ao navegador que iniciou o fluxo   |
| `googleLinkOAuthState` | `/auth/providers/link/google/callback` | Liga o `state` do vínculo Google ao navegador que iniciou o fluxo |

Todos são HttpOnly e `SameSite=Lax`; `Secure` em produção. Os cookies
`googleOAuthState` e `googleLinkOAuthState` carregam um nonce aleatório (não é
credencial de sessão), duram 10 minutos, existem só entre o início do fluxo OAuth
e o callback e são limpos no callback. Ver
[State e PKCE do OAuth Google](../decisions/google-link-state-in-redis.md).

Clientes devem enviar cookies automaticamente:

- `fetch`: `credentials: 'include'`;
- Axios: `withCredentials: true`.
