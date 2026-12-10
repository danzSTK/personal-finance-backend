---
area: auth
type: flow
status: current
endpoint: GET /auth/google
related:
  - ../concepts/auth-provider.md
  - ../concepts/cookie-based-auth.md
  - ../decisions/no-automatic-provider-link.md
  - ../decisions/google-link-state-in-redis.md
  - ../reference/cookies.md
  - ../reference/redis-keys.md
  - ./link-google-provider.md
  - ../reference/error-codes.md
  - ../../integrations/auth/oauth-google.md
  - ../../specs/auth/google-login-account-linking/specs/requirements.md
---

# Google Login

Login social com Google OAuth. O login nunca vincula o Google a uma conta
existente: ele autentica quem já tem aquela identidade vinculada ou cria uma
conta nova.

## Fluxo

1. `GET /auth/google` gera um `state` aleatório de uso único e um PKCE
   (`code_verifier` S256) pelo `GoogleOAuthStateStore`, guarda `state ->
{ code_verifier, hash(nonce) }` no Redis (TTL de 10 minutos), entrega o `nonce`
   ao navegador no cookie `googleOAuthState` (`HttpOnly`, `SameSite=Lax`,
   `Path=/auth/google/callback`, 10 minutos) e redireciona para o consentimento
   Google com `state`, `code_challenge` e `code_challenge_method=S256`.
2. Google retorna em `GET /auth/google/callback`. Antes de trocar o `code`, o
   state store consome o `state` (uso único, atômico) e exige o cookie
   `googleOAuthState` correspondente ao `nonce` guardado; só então o
   `code_verifier` acompanha a troca do código. Sem cookie, com cookie diferente,
   ou com `state` ausente, desconhecido, expirado ou já usado, o callback é
   rejeitado como `google_oauth_failed` (passo 9) sem trocar o código, sem sessão
   e sem `Set-Cookie` de sessão. O cookie `googleOAuthState` é limpo no callback.
3. `GoogleStrategy` normaliza os e-mails do profile; só conta como verificado o
   e-mail com `verified === true`.
4. `OAuthCallbackUseCase` procura provider `GOOGLE` pelo `googleId`.
5. Se existir provider, autentica esse usuário, independentemente do e-mail do
   profile (inclusive ausente ou não verificado).
6. Se não existir, usa somente o primeiro e-mail verificado do profile:
   - nenhum e-mail verificado: recusa com `google_email_not_verified`;
   - e-mail pertence a uma conta existente, em qualquer status: recusa com
     `account_link_required`, sem adicionar provider nem persistir nada;
   - e-mail sem conta: cria usuário `PENDING_PROFILE` com provider `GOOGLE`.
7. Em sucesso, a API gera tokens próprios, seta cookies HttpOnly e redireciona
   para `${FRONTEND_URL}/auth/callback`.
8. Em recusa, redireciona para `${FRONTEND_URL}/auth/callback?error=<code>` sem
   emitir tokens nem cookies de sessão (pode haver `Set-Cookie` apenas para expirar o
   cookie `googleOAuthState`).
9. Se o `state`/cookie for rejeitado, ou se o Google ou o Passport rejeitar a
   troca do código OAuth no passo 2 (código inválido, expirado ou reutilizado,
   consentimento negado, falha ao falar com o Google), o `GoogleAuthGuard` não deixa o erro virar `500`: redireciona para
   `${FRONTEND_URL}/auth/callback?error=google_oauth_failed`, também sem cookies.

## Recusas

| Código de redirect          | Quando                                                                                                                                                                                                | Orientação ao usuário                                                                                       |
| --------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| `account_link_required`     | `googleId` não vinculado e e-mail verificado já pertence a uma conta                                                                                                                                  | Entrar com a senha e vincular o Google nas configurações                                                    |
| `google_email_not_verified` | `googleId` não vinculado e o Google não informou e-mail verificado                                                                                                                                    | Verificar o e-mail na conta Google ou usar outro método de acesso                                           |
| `google_oauth_failed`       | `state`/cookie de navegador ausente, divergente, expirado ou reutilizado; ou a troca do código OAuth falhou (código inválido/expirado/reutilizado, consentimento negado, falha ao falar com o Google) | Exibir "não foi possível entrar com o Google" e oferecer tentar novamente (reiniciar em `GET /auth/google`) |

O motivo da rejeição do `state` (`MissingState`, `InvalidState`, `BrowserMismatch`)
vai apenas para o log; o usuário sempre vê `google_oauth_failed`.

Erros não mapeados (por exemplo, banco indisponível) seguem o tratamento global
de erros. Falha OAuth (`google_oauth_failed`) **não** é um deles: nunca responde
`500` nem dispara alerta operacional `CRITICAL`; é registrada em log `warn`
(`GOOGLE_OAUTH_CALLBACK_FAILED`, sem código OAuth, query string ou dado pessoal).

## Usuário Que Já Tem Conta Por Senha

1. Clica em "Entrar com Google" e chega em `/auth/callback?error=account_link_required`.
2. O frontend explica que já existe conta com esse e-mail e orienta entrar com a senha.
3. Após `POST /auth/sign-in`, o usuário usa `GET /auth/providers/link/google`
   ([Link GOOGLE provider](./link-google-provider.md)).
4. A partir daí, "Entrar com Google" autentica direto pelo `googleId` vinculado.

## Proteção Contra CSRF De Login

O callback é uma navegação GET pública. O `state` só é aceito no mesmo navegador
que iniciou o fluxo: sem o cookie `googleOAuthState` entregue em `GET /auth/google`,
uma URL de callback com `code` válido (por exemplo, obtida por um atacante com a
própria conta Google) não abre sessão para a vítima. Se o mesmo navegador iniciar
o login duas vezes, só o último `state` é válido (o cookie é sobrescrito); o
usuário deve reiniciar em `GET /auth/google`. Decisão em
[State e PKCE do OAuth Google](../decisions/google-link-state-in-redis.md).

## Regra Atual

O callback não deve expor token na URL. A sessão chega ao frontend por cookies
HttpOnly. O vínculo do Google a uma conta existente acontece somente pelo fluxo
autenticado de link; veja [Não vincular providers automaticamente](../decisions/no-automatic-provider-link.md).

## Falhas E Idempotência

- Recusas não alteram estado: nada é persistido, nenhum evento é gravado e a
  transação é revertida. Repetir o callback produz o mesmo resultado.
- Callback repetido de um `googleId` já vinculado apenas emite nova sessão.
- A conta fica ocupada para o e-mail enquanto existir (ex.: cadastro por senha de
  terceiro); a recuperação depende de redefinição de senha, tratada fora deste fluxo.
- `google_oauth_failed` não altera estado e é seguro repetir: o código OAuth é de
  uso único, então o usuário deve reiniciar o login em `GET /auth/google` em vez
  de recarregar a URL do callback.
