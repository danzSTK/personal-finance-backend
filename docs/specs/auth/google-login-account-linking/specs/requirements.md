---
area: auth
feature: google-login-account-linking
type: spec-requirements
status: current
issue: https://github.com/danzSTK/personal-finance-backend/issues/90
related:
  - ../../../../auth/flows/google-login.md
  - ../../../../auth/flows/link-google-provider.md
  - ../../../../auth/decisions/no-automatic-provider-link.md
  - ../../../../auth/concepts/auth-provider.md
  - ../../../../integrations/auth/oauth-google.md
  - ../../../../integrations/auth/link-providers.md
  - ../../../../security/README.md
---

# Requirements - Login Google Sem Vínculo Automático Por E-mail

## Estado De Aprovação

Plano aprovado pelo responsável pelo produto em 2026-12-10, com implementação
autorizada. A redefinição de senha ("esqueci minha senha") ficou fora desta
entrega e é tratada na issue
[#190](https://github.com/danzSTK/personal-finance-backend/issues/190).

## Objetivo

Garantir que o login com Google (`GET /auth/google/callback`) só autentique a
conta que já possui aquela identidade Google vinculada, ou crie uma conta nova
quando o e-mail verificado ainda não existe. O vínculo do Google a uma conta
existente passa a acontecer exclusivamente pelo fluxo autenticado
`GET /auth/providers/link/google`.

## Contexto

Até a versão `0.4.1`, o callback de login vincula a identidade Google a qualquer
conta local com o mesmo e-mail e emite sessão dela, sem considerar quem criou a
senha dessa conta nem o atributo `verified` do e-mail no perfil Google. Isso
contraria `docs/security/README.md` ("vínculos de provedor nunca fazem auto-link
silencioso") e `docs/auth/decisions/no-automatic-provider-link.md`.

A confirmação de e-mail (`POST /auth/email-verification/confirm`) é pública e
usa apenas o token do link. Por isso, status `ACTIVE` prova que o dono da caixa
de entrada clicou no link, mas não que foi ele quem definiu a senha da conta.

## Em Escopo

- Remover o vínculo automático por e-mail do callback de login Google.
- Rejeitar identidade Google sem e-mail verificado quando o e-mail for usado
  para localizar ou criar conta (resolve a issue #90).
- Redirecionar falhas do callback de login ao frontend com código estável, sem
  cookies de sessão.
- Restringir `@AllowPendingEmailVerification()` aos endpoints que uma conta
  pendente realmente precisa.
- Atualizar testes, documentação de fluxo, integração, erros e segurança.

## Fora De Escopo

- Redefinição de senha e recuperação de conta (#190).
- Desvincular providers.
- Revogar sessões ou credenciais ao confirmar e-mail.
- Exigir e-mail verificado no fluxo autenticado de vínculo
  (`/auth/providers/link/google`): a autoridade ali é a sessão do usuário.
- Verificação própria da Danfy para e-mails Google não verificados.

## Regras De Negócio

- RN-01: WHEN o callback de login recebe um `googleId` já vinculado a um usuário,
  THE SYSTEM SHALL autenticar esse usuário, independentemente do e-mail do perfil.
- RN-02: WHEN o `googleId` não está vinculado, THE SYSTEM SHALL usar somente o
  primeiro e-mail do perfil com `verified === true`; IF nenhum existir (inclusive
  perfil sem e-mail), THEN o login é recusado com `google_email_not_verified`.
- RN-03: WHEN o `googleId` não está vinculado e o e-mail verificado pertence a uma
  conta existente (qualquer status), THE SYSTEM SHALL recusar o login com
  `account_link_required`, sem adicionar provider, persistir alteração, gravar
  evento, emitir tokens ou definir cookies.
- RN-04: WHEN o `googleId` não está vinculado e o e-mail verificado não pertence a
  nenhuma conta, THE SYSTEM SHALL criar a conta `PENDING_PROFILE` com provider
  `GOOGLE`, como hoje.
- RN-05: Recusas do callback de login redirecionam para
  `${FRONTEND_URL}/auth/callback?error=<código>` sem `Set-Cookie` de sessão.
- RN-06: Conta `PENDING_EMAIL_VERIFICATION` recebe `403 EMAIL_VERIFICATION_REQUIRED`
  em `GET /auth/providers/link/google`, `POST /auth/providers/link/email`,
  `POST /auth/password/change` e `GET /auth/password/change/status`.
- RN-07: Conta `PENDING_EMAIL_VERIFICATION` continua com acesso a
  `GET /auth/sessions`, `DELETE /auth/sessions/:jti`, `POST /auth/logout`,
  `POST /auth/email-verification/resend` e
  `GET /auth/email-verification/resend/status`. Endpoints públicos (`sign-up`,
  `sign-in`, `refresh`, `google`, callbacks e `email-verification/confirm`)
  não mudam.
- RN-08: WHEN o Google ou o Passport rejeita a troca do código OAuth em
  `GET /auth/google/callback` ou `GET /auth/providers/link/google/callback`
  (código inválido, expirado ou reutilizado, consentimento negado, falha na
  chamada ao Google), THE SYSTEM SHALL redirecionar para
  `${FRONTEND_URL}/auth/callback?error=google_oauth_failed` (login) ou
  `${FRONTEND_URL}/auth/link?error=google_oauth_failed` (vínculo), sem cookies de
  sessão (o callback pode emitir `Set-Cookie` apenas para expirar o cookie de
  `state`), sem resposta `500` e sem alerta operacional `CRITICAL`; o evento é
  registrado em log `warn` sem código OAuth, query string ou dado pessoal. A mesma
  rejeição vale para `state` ausente, desconhecido, expirado ou reutilizado, cookie
  de navegador ausente ou divergente e, no vínculo, sessão ausente ou de outro
  usuário (motivos de log `MissingState`, `InvalidState`, `BrowserMismatch`,
  `SessionMismatch`); no vínculo o redirect é `missing_state` ou `invalid_state`
  (issue #170).

## Fluxo Do Usuário Com Conta Por Senha

1. Clica "Entrar com Google" e é redirecionado a
   `/auth/callback?error=account_link_required`.
2. O frontend explica que já existe conta com esse e-mail e orienta entrar com a
   senha e vincular o Google nas configurações.
3. Após `POST /auth/sign-in`, usa `GET /auth/providers/link/google`.
4. A partir daí, "Entrar com Google" autentica direto pela RN-01.

## Casos De Borda

- Conta `PENDING_EMAIL_VERIFICATION` criada por terceiro com o e-mail da vítima:
  login Google da vítima é recusado (RN-03); a conta fica ocupada até a #190.
- Conta `ACTIVE` cuja confirmação foi feita pela vítima sobre senha de terceiro:
  mesmo tratamento; nenhum dado da conta é exposto à vítima.
- Google vinculado pelo fluxo autenticado com e-mail não verificado: login continua
  funcionando pela RN-01.
- Perfil com vários e-mails: o primeiro verificado é o elegível.
- Erros não mapeados que não vêm do OAuth (ex.: banco indisponível) continuam
  seguindo o tratamento global de erros.

## Critérios De Aceitação

- [x] Dado um usuário existente sem provider `GOOGLE`, quando chega callback de
  login com o mesmo e-mail verificado, então nenhum provider é adicionado, nada é
  persistido e a resposta é `302` para `/auth/callback?error=account_link_required`
  sem cookies de sessão.
- [x] Dado um perfil Google sem e-mail verificado e `googleId` não vinculado, quando
  o callback é processado, então nada é persistido e a resposta é `302` para
  `/auth/callback?error=google_email_not_verified` sem cookies.
- [x] Dado um `googleId` já vinculado, quando o callback chega com e-mail não
  verificado ou ausente, então o usuário é autenticado.
- [x] Dado um e-mail verificado sem conta, quando o callback é processado, então a
  conta `PENDING_PROFILE` é criada e a sessão emitida, como hoje.
- [x] Dado o cadastro por senha de um e-mail seguido do callback Google com o mesmo
  e-mail, quando processado contra PostgreSQL real, então `auth_providers` da conta
  não ganha `GOOGLE`.
- [x] Dado um usuário `PENDING_EMAIL_VERIFICATION`, quando chama os endpoints da
  RN-06, então recebe `403 EMAIL_VERIFICATION_REQUIRED`; os da RN-07 seguem
  acessíveis.
- [x] Dado um callback de login ou de vínculo com código OAuth inválido ou com
  `error=access_denied`, quando processado, então a resposta é `302` para o
  frontend com `error=google_oauth_failed`, sem cookies e sem alerta `CRITICAL`.
- [x] `docs/auth/flows/google-login.md`, `docs/integrations/auth/oauth-google.md`,
  `docs/integrations/auth/link-providers.md`, `docs/security/README.md` e a
  documentação de erros refletem o novo comportamento.

## Expectativas Do Frontend

- Tratar `error` em `/auth/callback` com os códigos `account_link_required`,
  `google_email_not_verified` e `google_oauth_failed`, e em `/auth/link` com
  `google_oauth_failed`, exibindo orientação sem depender de mensagem interna.
- Ocultar ou tratar `403 EMAIL_VERIFICATION_REQUIRED` nas ações de vincular provider
  e trocar senha enquanto o e-mail estiver pendente.
