---
area: auth
feature: google-login-account-linking
type: spec-decisions
status: current
issue: https://github.com/danzSTK/personal-finance-backend/issues/90
related:
  - ./requirements.md
  - ./design.md
  - ./tasks.md
---

# Decisions - Login Google Sem Vínculo Automático Por E-mail

## DEC-001 - Login Google Nunca Vincula Conta Existente Por E-mail

Status: accepted

Decision:
O callback de login recusa com `account_link_required` qualquer conta existente
que ainda não tenha o `googleId`, em qualquer status.

Alternativa rejeitada:
Vincular automaticamente quando a conta está `ACTIVE` e o e-mail Google é
verificado. `POST /auth/email-verification/confirm` é público e usa só o token:
quem cadastrou a senha pode ser outra pessoa e a vítima ainda assim confirmar o
e-mail ao clicar no link recebido. `ACTIVE` não prova autoria da senha.

Consequence:
Quem tem conta por senha faz o vínculo uma vez pelo fluxo autenticado.

## DEC-002 - Verificação Do E-mail Só Quando O E-mail É Usado

Status: accepted

Decision:
`verified` só é exigido quando o `googleId` não está vinculado. Login por `googleId`
já vinculado não depende do e-mail do perfil.

Reason:
O fluxo autenticado de vínculo não exige e-mail verificado; exigir no login
trancaria contas legitimamente vinculadas.

## DEC-003 - E-mail Google Não Verificado É Rejeitado

Status: accepted

Decision:
A issue #90 é resolvida pela rejeição (`google_email_not_verified`), sem verificação
própria da Danfy. Evita modelar perfil pendente e e-mail pendente ao mesmo tempo.

## DEC-004 - Códigos De Redirect Em Minúsculas E Centralizados

Status: accepted

Decision:
O login usa `/auth/callback?error=<código>` em `snake_case` minúsculo, mesmo padrão
de `/auth/link?error=<código>`. Os códigos dos dois fluxos ficam em uma constante
`as const` única da infraestrutura de auth.

## DEC-005 - Confirmação De E-mail Não Revoga Credenciais

Status: accepted

Decision:
Confirmar e-mail continua sem incrementar `credential_version`. Sem vínculo
automático, a vítima nunca recebe sessão da conta criada por terceiro, e revogar
derrubaria a sessão de quem acabou de se cadastrar legitimamente.

Residual risk:
Um terceiro ainda pode ocupar um e-mail alheio com cadastro por senha. A retomada
depende de redefinição de senha, issue
[#190](https://github.com/danzSTK/personal-finance-backend/issues/190).

## DEC-006 - Exceção De E-mail Pendente Por Método

Status: accepted

Decision:
`@AllowPendingEmailVerification()` sai da classe `AuthController` e é aplicado só
aos endpoints de sessão, logout e reenvio de verificação. Vincular provider e
trocar senha exigem e-mail verificado.

## DEC-007 - Falha OAuth Vira Redirect, Não 500

Status: accepted

Decision:
Erros de `passport-oauth2` (`TokenError`, `AuthorizationError`,
`InternalOAuthError`) e a rejeição sem erro (`strategy.fail()`, ex.:
consentimento negado) nos dois callbacks Google viram redirect com
`google_oauth_failed` e log `warn`, tratados nos guards de rota do Google.

Reason:
São falhas de entrada do cliente ou do provedor, alcançáveis sem autenticação.
Responder `500` com alerta `CRITICAL` permite inundar o canal de alertas e deixa o
usuário numa página JSON. Tratar no guard mantém o `AppExceptionFilter` genérico e
o callback continuando a ser uma navegação de navegador.

Alternative rejected:
Mapear as classes do Passport no `AppExceptionFilter` como `4xx`: o usuário ainda
veria JSON no meio do fluxo OAuth.

Update (#170):
A rejeição sem erro também inclui a rejeição de `state`, cookie de navegador e
sessão do `GoogleOAuthStateStore` (`MissingState`, `InvalidState`, `BrowserMismatch`,
`SessionMismatch`), antes da troca do `code`. No login vira `google_oauth_failed`;
no vínculo, `missing_state`/`invalid_state`. O `state` é consumido no `verify` e
queima mesmo se a troca do `code` falhar depois.
