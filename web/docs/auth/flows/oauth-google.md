---
area: auth
type: flow
status: current
last_reviewed: 2026-12-24
related:
  - ../README.md
  - ../decisions/callback-without-token-query.md
  - ../decisions/sign-in-notice-and-security-session-end.md
  - ../decisions/profile-and-google-start-guards.md
  - ../components/oauth-callback.md
  - ./sign-in.md
  - ./link-providers.md
  - ../../specs/auth/auth-error-contract-v2/specs/requirements.md
  - ../../specs/shared/service-unavailable-handling/specs/requirements.md
---

# Login com Google

## Fluxo principal

1. `SocialButton` navega para `GET /auth/google`.
2. Backend/Google executam consentimento e callback do servidor.
3. Backend define cookies HttpOnly e redireciona para `/auth/callback`.
4. `AuthCallbackPage` carrega `/users/me`, preenche auth/cache e navega conforme
   status de verificação.

A página pedida antes do login atravessa o redirecionamento no `sessionStorage`
(`auth:google-sign-in-destination`): `SocialButton` a grava no clique, ou apaga a de
uma tentativa anterior, e `AuthCallbackPage` a usa no sucesso ou a devolve a
`/sign-in` na recusa.

O estado visual “Finalizando login” permanece durante a sincronização. Se
`GET /users/me` falhar após um callback sem `error`:

- Em indisponibilidade temporária da plataforma (sem resposta, `429` ou `5xx`,
  detectados por `isPlatformServiceUnavailableError`),
  `AuthCallbackPage` **não** encerra a sessão, **não** exibe toast genérico e
  **não** redireciona para `/sign-in`: preserva a URL `/auth/callback` e
  renderiza `ServiceUnavailableScreen` *in-place* com opção de tentar novamente
  (respeitando `Retry-After` quando presente) para reexecutar a finalização da
  sessão.
- Nas demais falhas ao carregar `/users/me`, exibe o erro pelo toast central
  (`showApiErrorToast`) e leva a `/sign-in`.

## Uma largada por vez (`state` ligado ao navegador)

O backend (#170) amarra o `state` do OAuth ao navegador: iniciar `GET /auth/google`
(ou `GET /auth/providers/link/google`) de novo no mesmo navegador invalida a
largada anterior, cujo callback volta com `error=google_oauth_failed`. Por isso
"Continuar com Google" (`SocialButton`, em `/sign-in` e `/sign-up`) fica
`disabled` a partir do primeiro clique e só é reabilitado quando a página é
restaurada do bfcache (evento `pageshow` com `persisted === true`, por exemplo ao
voltar do consentimento sem concluí-lo). Duas abas do mesmo navegador
iniciando OAuth em paralelo continuam invalidando uma à outra e terminam no
aviso `google-oauth-failed` abaixo, recuperável por "tentar de novo"
([DEC-AUTH-016](../decisions/profile-and-google-start-guards.md)).

## Recusas no callback (`?error=`)

O backend **não vincula** o Google automaticamente a uma conta existente com o
mesmo e-mail. Uma recusa redireciona para `/auth/callback?error=<código>` **sem
cookies de sessão**. Com `error` presente, `AuthCallbackPage` não consulta
`/users/me`: grava um `SignInNotice` em `useSignInNoticeStore`
(`sessionStorage`) e navega com `replace` para `/sign-in`, onde `SignInForm`
exibe o aviso inline ([DEC-AUTH-015](../decisions/sign-in-notice-and-security-session-end.md)).
`error_description` nunca é exibido.

| `error` | Aviso (`SignInNotice`) | Título | Orientação |
| --- | --- | --- | --- |
| `account_link_required` | `google-account-link-required` | Entre com e-mail e senha | Depois, vincule o Google em Configurações > Segurança. |
| `google_email_not_verified` | `google-email-not-verified` | E-mail do Google não verificado | Seu e-mail do Google não está verificado. Verifique-o no Google ou entre com e-mail e senha. |
| `google_oauth_failed` | `google-oauth-failed` | Falha no login com Google | Não foi possível concluir o login com Google. Tente novamente. |
| qualquer outro valor | `google-sign-in-failed` | Falha no login com Google | Não foi possível concluir o acesso. Tente novamente. |

O mapa vive em `GOOGLE_CALLBACK_ERROR_NOTICES` e a copy em
`SIGN_IN_NOTICE_COPY` (`src/features/auth/constants/auth.constants.ts`). Não há
pré-preenchimento de e-mail: o redirect do backend não o carrega. Quem já tem
conta por senha entra com `POST /auth/sign-in`, vincula o Google uma vez em
Configurações > Segurança ([link-providers](./link-providers.md)) e depois "Entrar
com Google" autentica direto. "Tentar novamente" reinicia em `GET /auth/google`
pelo botão da própria página de sign-in (a URL do callback não é reutilizada).

## Backend consumido

| Operação | Autenticação | Contrato relevante | Efeito/cache | Erros e recuperação | Fonte |
| --- | --- | --- | --- | --- | --- |
| `GET /auth/google` | Público | redirect 302 | inicia OAuth | falha: voltar ao sign-in | `../docs/integrations/auth/oauth-google.md` |
| `GET /auth/google/callback` | Público/state | cookies + redirect sem token; recusa: `302` para `/auth/callback?error=` sem `Set-Cookie` | cria sessão (ou aviso de sign-in) | `account_link_required`, `google_email_not_verified`, `google_oauth_failed`: aviso inline no sign-in | mesma fonte |
| `GET /users/me` | cookies HttpOnly | perfil/status | Zustand + query `user` | sem resposta, `429` ou `5xx`: `ServiceUnavailableScreen` *in-place* com retry respeitando `Retry-After` (sem redirect); demais falhas: toast + `/sign-in` | `../docs/integrations/auth/get-me.md` |

## Desenvolvimento local (proxy do Vite)

O backend redireciona o navegador para `FRONTEND_URL/auth/callback` (login) e
`FRONTEND_URL/auth/link` (vínculo), que são **rotas da SPA** e compartilham o
prefixo `/auth` com endpoints da API. Em `vite.config.ts` (`server.proxy` e
`preview.proxy`, porta `3001` em dev) todas as entradas, incluindo `/auth` e
`/users`, usam `htmlBypass`: requisições com `Accept: text/html` devolvem
`/index.html` (SPA) e as demais seguem para o backend (`localhost:3000`). Sem o
bypass, a navegação para `/auth/callback` ou `/auth/link` era proxiada ao backend
e mostrava um JSON `404` em desenvolvimento local. O botão do Google e o vínculo
navegam para a URL base configurada da API (`VITE_API_URL`), não para um caminho
relativo ([DEC-011](../../specs/auth/auth-error-contract-v2/specs/decisions.md)).
