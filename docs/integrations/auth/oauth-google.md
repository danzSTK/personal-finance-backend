# 🔐 OAuth Google

## GET /auth/google

Inicia login OAuth com Google.

- Público
- Status: `302` para consent screen do Google, com `state` aleatório, `code_challenge`
  e `code_challenge_method=S256` (PKCE)
- Define o cookie `googleOAuthState` (HttpOnly, `SameSite=Lax`, `Path=/auth/google/callback`,
  10 min) que prende o `state` ao navegador. O frontend deve iniciar o login com
  navegação (`window.location`), nunca com `fetch`/XHR, e o callback precisa chegar
  ao mesmo navegador. Se o login for iniciado duas vezes no mesmo navegador, só a
  última tentativa é válida.

## GET /auth/google/callback

Callback OAuth após consentimento.

- Público; aceito apenas com `state` de uso único (10 min) emitido por
  `GET /auth/google` e o cookie `googleOAuthState` do mesmo navegador (o callback é
  uma navegação GET, e o `state` é a proteção contra CSRF de login)
- Status: `302` para frontend em `/auth/callback` (sem token em query)
- Backend define cookies HttpOnly (`accessToken`, `refreshToken`)

```text
Location: <frontend_url>/auth/callback
Set-Cookie: accessToken=...; HttpOnly; Path=/; ...
Set-Cookie: refreshToken=...; HttpOnly; Path=/auth; ...
```

### Regras do login

- Identidade Google já vinculada a uma conta: autentica essa conta.
- Identidade nova com e-mail Google **verificado** sem conta: cria a conta
  (`PENDING_PROFILE`) e autentica.
- Identidade nova com e-mail que já pertence a uma conta: o login é recusado. O
  Google nunca é vinculado automaticamente por e-mail.
- Identidade nova sem e-mail verificado no Google: o login é recusado.

### Recusas

Recusas respondem `302` para `<frontend_url>/auth/callback?error=<code>` **sem**
cookies de sessão (o callback pode emitir `Set-Cookie` apenas para expirar o cookie
de `state`):

```text
Location: <frontend_url>/auth/callback?error=account_link_required
```

| `error`                     | Erro interno                       | Significado                                                                                                                                                                                                  | Ação sugerida no frontend                                                                                         |
| --------------------------- | ---------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------- |
| `account_link_required`     | `ACCOUNT_LINK_REQUIRED`            | Já existe conta com o e-mail do Google, sem o Google vinculado                                                                                                                                               | Explicar que a conta existe, orientar entrar com a senha e vincular o Google em `GET /auth/providers/link/google` |
| `google_email_not_verified` | `GOOGLE_EMAIL_NOT_VERIFIED`        | O Google não informou um e-mail verificado para essa identidade                                                                                                                                              | Orientar verificar o e-mail na conta Google ou usar outro método de acesso                                        |
| `google_oauth_failed`       | — (falha do OAuth, não de domínio) | `state` ou cookie de navegador ausente, diferente, expirado ou reutilizado; ou a troca do código OAuth falhou: código inválido, expirado ou reutilizado, consentimento negado ou falha ao falar com o Google | Exibir "não foi possível entrar com o Google" e oferecer tentar novamente (reiniciar em `GET /auth/google`)       |

Falhas de OAuth (`google_oauth_failed`) também respondem `302` sem cookies de sessão, nunca
`500`. Falhas inesperadas (ex.: indisponibilidade temporária) seguem o
[contrato de erros](../errors.md).

## Frontend

Na rota `/auth/callback`, trate primeiro o parâmetro `error`: com `account_link_required`,
`google_email_not_verified` ou `google_oauth_failed`, exiba a orientação correspondente
(use o código, não mensagens internas) e não tente carregar sessão. Para
`google_oauth_failed`, ofereça "tentar novamente" que reinicia em `GET /auth/google`
(não reutilize a URL do callback). Sem `error`, finalize carregando
sessão via `/users/me` com `credentials: include`.
Não capture token da URL e não armazene token em storage.

Quem já tem conta por senha deve entrar com `POST /auth/sign-in` e vincular o Google
uma vez pelo [link de providers](./link-providers.md); depois disso, "Entrar com
Google" autentica direto.
