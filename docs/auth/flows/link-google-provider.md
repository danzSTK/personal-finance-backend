---
area: auth
type: flow
status: current
endpoint: GET /auth/providers/link/google
related:
  - ../concepts/auth-provider.md
  - ../decisions/google-link-state-in-redis.md
  - ../decisions/no-automatic-provider-link.md
  - ../reference/cookies.md
  - ../reference/redis-keys.md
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
2. `GoogleLinkInitAuthGuard` exige o usuário autenticado e aciona a strategy
   `google-link`, cujo `GoogleOAuthStateStore` gera `state` aleatório e PKCE
   (`code_verifier` S256).
3. Guarda `state -> { code_verifier, hash(nonce), userId }` no Redis com TTL de
   10 minutos e entrega o `nonce` no cookie `googleLinkOAuthState` (`HttpOnly`,
   `SameSite=Lax`, `Path=/auth/providers/link/google/callback`, 10 minutos).
4. Redireciona para OAuth Google com `state`, `code_challenge` e
   `code_challenge_method=S256`.

## Callback

1. Google retorna em `/auth/providers/link/google/callback`.
2. `GoogleLinkAuthGuard` resolve a sessão do cookie `accessToken` (JWT completo:
   assinatura, expiração, blacklist e `credentialVersion`) sem rejeitar o callback
   público; sem sessão válida o principal é "nenhum".
3. Antes de trocar o `code`, o state store consome o `state` (uso único, atômico) e
   exige, nesta ordem: o cookie `googleLinkOAuthState` correspondente ao `nonce`
   guardado e a sessão do callback igual ao `userId` associado ao `state`. Falhou:
   redireciona com `error=missing_state` (sem `state`) ou `error=invalid_state`
   (`state` desconhecido, expirado, reutilizado, navegador divergente, sem sessão ou
   sessão de outro usuário), sem trocar o código e sem vincular nada.
4. Se a troca do código OAuth falhar (código inválido, expirado ou reutilizado,
   consentimento negado, falha ao falar com o Google), o `GoogleLinkAuthGuard`
   redireciona com `error=google_oauth_failed` e o fluxo termina aqui.
5. `GoogleLinkStrategy` recebe o `userId` já validado pelo state store e executa
   `LinkGoogleProviderUseCase`.
6. Controller redireciona para o frontend.

## Redirects

- Sucesso: `${FRONTEND_URL}/auth/link?success=google`.
- Erro: `${FRONTEND_URL}/auth/link?error=<errorCode>`.

## Falhas

- `google_oauth_failed`: a troca do código OAuth falhou. Redireciona para
  `${FRONTEND_URL}/auth/link?error=google_oauth_failed`, sem erro `500` e sem
  alerta operacional; registrada em log `warn` (`GOOGLE_OAUTH_CALLBACK_FAILED`,
  sem PII). Nada é vinculado e o `state` já foi consumido (uso único). O usuário pode tentar novamente reiniciando em
  `GET /auth/providers/link/google`.
- `missing_state` / `invalid_state`: ver passo 3 do callback. O motivo exato
  (`MissingState`, `InvalidState`, `BrowserMismatch`, `SessionMismatch`) só aparece
  no log `warn` `GOOGLE_OAUTH_CALLBACK_FAILED`.
- `google_provider_conflict`: Google já vinculado à mesma conta ou a outra conta.
