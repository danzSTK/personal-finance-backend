---
area: auth
type: flow
status: current
endpoint: GET /auth/providers/link/google
related:
  - ../concepts/auth-provider.md
  - ../decisions/google-link-state-in-redis.md
  - ../decisions/no-automatic-provider-link.md
  - ./google-login.md
  - ../../integrations/auth/link-providers.md
---

# Link GOOGLE Provider

Vincula uma conta Google ao usuário autenticado. É o único caminho para adicionar
o provider `GOOGLE` a uma conta existente: o [login Google](./google-login.md) não
vincula por e-mail e recusa com `account_link_required` quando o e-mail já tem conta.

## Início

1. Usuário precisa estar autenticado por JWT e com e-mail verificado; conta
   `PENDING_EMAIL_VERIFICATION` recebe `403 EMAIL_VERIFICATION_REQUIRED`.
2. `GoogleLinkInitAuthGuard` cria `state` com UUID.
3. Guarda `state -> userId` no Redis com TTL de 10 minutos.
4. Redireciona para OAuth Google com esse `state`.

## Callback

1. Google retorna em `/auth/providers/link/google/callback`.
2. Se a troca do código OAuth falhar (código inválido, expirado ou reutilizado,
   consentimento negado, falha ao falar com o Google), o `GoogleLinkAuthGuard`
   redireciona com `error=google_oauth_failed` e o fluxo termina aqui.
3. `GoogleLinkStrategy` valida `state`.
4. Executa `LinkGoogleProviderUseCase`.
5. Controller redireciona para o frontend.

## Redirects

- Sucesso: `${FRONTEND_URL}/auth/link?success=google`.
- Erro: `${FRONTEND_URL}/auth/link?error=<errorCode>`.

## Falhas

- `google_oauth_failed`: a troca do código OAuth falhou. Redireciona para
  `${FRONTEND_URL}/auth/link?error=google_oauth_failed`, sem erro `500` e sem
  alerta operacional; registrada em log `warn` (`GOOGLE_OAUTH_CALLBACK_FAILED`,
  sem PII). Nada é vinculado e o `state` no Redis expira pelo TTL (só é consumido
  na validação da strategy). O usuário pode tentar novamente reiniciando em
  `GET /auth/providers/link/google`.
