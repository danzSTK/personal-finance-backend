---
area: auth
type: flow
status: current
endpoint: GET /auth/google
related:
  - ../concepts/auth-provider.md
  - ../concepts/cookie-based-auth.md
  - ../decisions/no-automatic-provider-link.md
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

1. `GET /auth/google` redireciona para consentimento Google.
2. Google retorna em `GET /auth/google/callback`.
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
   emitir tokens nem `Set-Cookie`.
9. Se o Google ou o Passport rejeitar a troca do código OAuth no passo 2 (código
   inválido, expirado ou reutilizado, consentimento negado, falha ao falar com o
   Google), o `GoogleAuthGuard` não deixa o erro virar `500`: redireciona para
   `${FRONTEND_URL}/auth/callback?error=google_oauth_failed`, também sem cookies.

## Recusas

| Código de redirect          | Quando                                                                           | Orientação ao usuário                                                   |
| --------------------------- | -------------------------------------------------------------------------------- | ----------------------------------------------------------------------- |
| `account_link_required`     | `googleId` não vinculado e e-mail verificado já pertence a uma conta             | Entrar com a senha e vincular o Google nas configurações                |
| `google_email_not_verified` | `googleId` não vinculado e o Google não informou e-mail verificado               | Verificar o e-mail na conta Google ou usar outro método de acesso       |
| `google_oauth_failed`       | A troca do código OAuth falhou (código inválido/expirado/reutilizado, consentimento negado, falha ao falar com o Google) | Exibir "não foi possível entrar com o Google" e oferecer tentar novamente (reiniciar em `GET /auth/google`) |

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
