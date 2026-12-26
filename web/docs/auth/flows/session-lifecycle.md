---
area: auth
type: flow
status: current
last_reviewed: 2026-12-24
related:
  - ../README.md
  - ../decisions/cookie-lifecycle-and-local-sync.md
  - ../components/session-controls.md
  - ../decisions/terminal-success.md
  - ../decisions/cross-tab-refresh-coordination.md
  - ../concepts/session-and-cookie-model.md
  - ../decisions/sign-in-notice-and-security-session-end.md
  - ./sign-in.md
  - ../../specs/auth/auth-error-contract-v2/specs/requirements.md
  - ../../specs/shared/service-unavailable-handling/specs/requirements.md
---

# Ciclo de sessão

## Refresh e logout

Uma resposta 401 protegida dispara refresh central. Em contextos seguros o
refresh é serializado entre todas as abas por `navigator.locks`
(`danfy:auth:refresh`), com checagem de geração e espera (sem renovar) quando o lock está ocupado, para pular refresh já feito por
outra aba e `BroadcastChannel` `danfy:auth` (`session-refreshed`,
`session-ended`). Sucesso repete a request original com `_retry = true`. Só um
`401` na resposta do refresh limpa auth (logout local + `session-ended` para as
demais abas); rede, `5xx` (incluindo `503 DATABASE_UNAVAILABLE`) ou `429`
rejeitam a request mantendo a sessão e sem publicar `session-ended`. Sem
`navigator.locks` (contexto não seguro) há apenas single-flight por aba. Logout
chama o backend e, em `onSettled`, limpa store/cache mesmo se a rede falhar,
propagando `session-ended`, e vai a `/sign-in` sem guardar destino: o próximo login
pode ser de outra pessoa. Detalhes em
[session-and-cookie-model](../concepts/session-and-cookie-model.md) e
[DEC-AUTH-014](../decisions/cross-tab-refresh-coordination.md).

## Indisponibilidade temporária no boot e na revalidação

Só um `401` prova que a sessão acabou. Quando `GET /users/me` (direto ou via
`POST /auth/refresh`) fica sem resposta ou recebe `429` ou `5xx`
(`isPlatformServiceUnavailableError`) durante o boot da aplicação (`AppRoutes`)
ou na revalidação disparada por `auth:email-verification-required`
(`handleEmailVerificationRequired`):

- A aplicação **não** chama `clearAuth()` nem `logout()`, **não** publica
  `session-ended` e **não** redireciona para `/sign-in`.
- O estado de autenticação e a URL atual (incluindo query string) permanecem
  intactos, e `AppRoutes` renderiza `ServiceUnavailableScreen` *in-place* com
  opção de tentar novamente (respeitando `Retry-After` na contagem regressiva
  quando presente).

## Fim de sessão por segurança

Se o `POST /auth/refresh` responde `401 POTENTIAL_SESSION_HIJACKING` (refresh token
já rotacionado reapresentado; o backend revoga todas as sessões), o interceptor de
`auth.api.ts` chama `useAuthStore.getState().logout('security')`: limpa o estado
local, grava o aviso `session-ended-security` em `useSignInNoticeStore` e, se a aba
estava autenticada, publica `session-ended` com `reason: 'security'`. As demais
abas **autenticadas** gravam o mesmo aviso no próprio `sessionStorage`, limpam só a
sessão persistida (`useAuthStore.persist.clearStorage()`, sem `clearAuth()`, para a
página que está saindo não re-renderizar em `/sign-in` e consumir o aviso antes da
recarga) e redirecionam por `window.location.href` para `/sign-in`; abas não
autenticadas ignoram a mensagem. A página
de sign-in mostra "Sua sessão foi encerrada por segurança" / "Entre novamente para
continuar.". `INVALID_REFRESH_TOKEN` (e qualquer outro `401` do refresh) mantém
`logout()` simples, sem aviso de segurança
([DEC-AUTH-015](../decisions/sign-in-notice-and-security-session-end.md)).

## Gerenciamento em settings

`SecuritySettings` lista sessões, coloca a atual primeiro e permite revogar por
`jti`. Loading, vazio e erro têm superfícies próprias; revogação invalida a
menor query de sessions.
`SESSION_NOT_FOUND` orienta atualizar a lista; tokens inválidos encerram a sessão
local. Conta `PENDING_EMAIL_VERIFICATION` continua listando e revogando sessões
(liberadas no backend).

## Backend consumido

| Operação | Autenticação | Contrato relevante | Efeito/cache | Erros e recuperação | Fonte |
| --- | --- | --- | --- | --- | --- |
| `POST /auth/refresh` | refresh cookie | rotaciona cookies; reapresentar token rotacionado revoga todas as sessões (backend #171) | um único refresh entre abas (Web Locks), requests repetidas com `_retry = true` | só `401` no refresh encerra a sessão (logout + `session-ended`; `POTENTIAL_SESSION_HIJACKING` usa `logout('security')` com aviso); `503 DATABASE_UNAVAILABLE` e demais erros rejeitam sem logout (no boot, `AppRoutes` exibe `ServiceUnavailableScreen` *in-place* com retry respeitando `Retry-After`) | `../docs/integrations/auth/refresh-tokens.md` |
| `POST /auth/logout` | cookies | sem body | limpa auth/cache em settled | rede não preserva estado local | `../docs/integrations/auth/logout.md` |
| `GET /auth/sessions` | access cookie | array de sessões | query `sessions` | alert + refetch | `../docs/integrations/auth/sessions.md` |
| `DELETE /auth/sessions/:jti` | access cookie | 204 | invalida sessions | toast seguro/atualizar | mesma fonte |
