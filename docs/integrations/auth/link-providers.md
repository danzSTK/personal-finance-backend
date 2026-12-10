# 🔗 Link de providers

> Os dois endpoints de início exigem e-mail verificado: conta
> `PENDING_EMAIL_VERIFICATION` recebe `403 EMAIL_VERIFICATION_REQUIRED` em
> `POST /auth/providers/link/email` e `GET /auth/providers/link/google`. Oculte ou
> trate essas ações enquanto o e-mail estiver pendente e direcione ao
> [fluxo de verificação](./email-verification.md).

Este é o único caminho para vincular o Google a uma conta existente: o login
Google (`GET /auth/google/callback`) não vincula por e-mail e recusa com
`account_link_required` quando já existe conta com o e-mail do Google. Veja
[OAuth Google](./oauth-google.md).

## POST /auth/providers/link/email

Adiciona uma senha ao e-mail principal de uma conta já autenticada.

- Auth: cookie `accessToken` (HttpOnly)
- `Content-Type: application/json`
- Status: `200`

```json
{
  "password": "<strong-password>"
}
```

Durante uma versão de transição, o campo opcional `email` ainda é aceito, está
depreciado e é ignorado integralmente. Mesmo que seja diferente, inválido ou
nulo, o vínculo sempre usa o e-mail principal persistido da conta. Outros campos
extras continuam rejeitados.

`password` deve ter entre 6 e 50 caracteres e no máximo 72 bytes UTF-8. Excesso
de bytes retorna `400 VALIDATION_ERROR` associado ao campo. Veja o
[contrato de senhas locais](./passwords.md).

```bash
curl -X POST http://localhost:3000/auth/providers/link/email \
  -H "Content-Type: application/json" \
  -b cookies.txt \
  -d '{"password":"<strong-password>"}'
```

Resposta:

```json
{
  "object": "auth_provider.email_link",
  "message": "Email provider linked successfully"
}
```

O vínculo não altera o e-mail principal, status ou sessões e não dispara uma
nova verificação de e-mail.

## GET /auth/providers/link/google

Inicia fluxo OAuth para vincular Google à conta atual.

- Auth: cookie `accessToken` (HttpOnly)
- Status: `302` (redirect para Google, com `state`, `code_challenge` e
  `code_challenge_method=S256`)
- Define o cookie `googleLinkOAuthState` (HttpOnly, `Path` do callback, 10 min) que
  prende o `state` ao navegador; o frontend deve navegar com `window.location`
  (não via `fetch`) para que o cookie fique no navegador do usuário.

## GET /auth/providers/link/google/callback

Callback do Google para concluir vínculo.

- Público; protegido por `state` de uso único (10 min), cookie `googleLinkOAuthState`
  do mesmo navegador e sessão (`accessToken`) do mesmo usuário que iniciou o vínculo
- Status: `302`
  - sucesso: `<frontend>/auth/link?success=google`
  - erro: `<frontend>/auth/link?error=<code>`

Códigos de erro em `?error=`: `missing_state` (sem `state`), `invalid_state`
(`state` desconhecido, expirado ou reutilizado, cookie de navegador ausente ou
diferente, ou sessão ausente/de outro usuário), `google_provider_conflict` e
`google_oauth_failed`. O último indica que a troca do
código OAuth falhou (código inválido, expirado ou reutilizado, consentimento
negado, falha ao falar com o Google); nunca vira `500`. No frontend em `/auth/link`,
exiba "não foi possível vincular o Google" e ofereça tentar novamente,
reiniciando em `GET /auth/providers/link/google`.
