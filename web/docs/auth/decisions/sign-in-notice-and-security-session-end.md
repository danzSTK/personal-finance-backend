---
area: auth
type: decision
status: current
last_reviewed: 2026-12-10
decision-id: DEC-AUTH-015
decision-status: accepted
related:
  - ../README.md
  - ../flows/oauth-google.md
  - ../flows/session-lifecycle.md
  - ../flows/link-providers.md
  - ../components/oauth-callback.md
  - ../components/security-provider-controls.md
  - ./cross-tab-refresh-coordination.md
  - ./callback-without-token-query.md
  - ./pending-session-capability.md
  - ../../specs/auth/auth-error-contract-v2/specs/decisions.md
---

# DEC-AUTH-015: Aviso de sign-in persistido e gate de conta pendente

## Problema

O backend deixou de vincular o Google automaticamente a contas existentes (`/auth/callback?error=account_link_required|google_email_not_verified|google_oauth_failed`), passou a distinguir `INVALID_REFRESH_TOKEN` de `POTENTIAL_SESSION_HIJACKING` no refresh e passou a responder `403 EMAIL_VERIFICATION_REQUIRED` em vincular providers e alterar senha para contas `PENDING_EMAIL_VERIFICATION`. O toast genérico do callback não orienta a recuperação, some rapidamente e é perdido em recarga; o aviso de sessão encerrada precisa atravessar um `window.location.href` em outras abas; e o vínculo Google é uma **navegação**, então o interceptor Axios não vê o `403` e o usuário cairia num JSON bruto.

## Decisão

1. **Aviso inline na página de sign-in, não toast.** Erros de callback e fim de sessão por segurança viram um `SignInNotice` (`session-ended-security`, `google-account-link-required`, `google-email-not-verified`, `google-oauth-failed`, `google-sign-in-failed`) com título/descrição fixos (`SIGN_IN_NOTICE_COPY`), renderizado por `SignInNoticeAlert` dentro de `SignInForm`.
2. **Um único mecanismo: `useSignInNoticeStore` persistido em `sessionStorage`**, em vez de parâmetro de URL. Callback, aba que detectou o hijacking e abas receptoras de `session-ended` apenas chamam `setNotice`; `SignInForm` faz `consumeNotice` na montagem. Código desconhecido em `?error=` cai em `google-sign-in-failed`.
3. **Motivo entre abas no `BroadcastChannel`.** `session-ended` ganha `reason?: 'security'`. `logout('security')` grava o aviso localmente e publica `reason: 'security'` (só se a aba estava autenticada); a aba autenticada receptora grava o aviso, limpa só a sessão persistida (`useAuthStore.persist.clearStorage()`) e redireciona por `window.location.href`, **sem** `clearAuth()`: observado em navegador real, `clearAuth()` re-renderizava a página que estava saindo até `/sign-in`, e o `SignInForm` consumia o aviso antes de a recarga ser efetivada, então a aba recarregada não mostrava aviso. O refresh `401` com `POTENTIAL_SESSION_HIJACKING` chama `logout('security')`; `INVALID_REFRESH_TOKEN` e demais `401` mantêm `logout()` (DEC-AUTH-014 inalterada quanto a "só `401` é terminal").
4. **Sem pré-preenchimento de e-mail** em `account_link_required`: o redirect não carrega o e-mail.
5. **Conta pendente: ocultar, não desabilitar.** `SecuritySettings` não renderiza vincular Google, vincular e-mail/senha nem alterar senha para `PENDING_EMAIL_VERIFICATION`; mostra a orientação com ação "Verificar e-mail" para `AUTH_ROUTES.emailVerificationPending`. Sessões ativas continuam disponíveis.
6. `/auth/link?error=google_oauth_failed` entra em `GOOGLE_LINK_ERROR_MESSAGES`.

Alternativas descartadas: toast com copy específica, rota dedicada de erro de callback, parâmetro `?notice=` (forjável por link, vaza em histórico), `localStorage` (compartilhado entre abas), estado em memória (perdido na recarga), desabilitar em vez de ocultar ações. Detalhes em [`decisions.md` da spec](../../specs/auth/auth-error-contract-v2/specs/decisions.md).

## Consequência

- O usuário que tenta "Entrar com Google" com e-mail já existente vê a instrução de entrar com a senha e vincular o Google; depois do vínculo, o login Google autentica direto.
- O aviso é exibido uma única vez; um aviso nunca exibido some com a aba (`sessionStorage`). Abas no bundle anterior ignoram `reason` e redirecionam sem o aviso (risco de rollout já aceito em DEC-AUTH-014).
- Conta pendente nunca dispara a navegação para o vínculo Google; se o backend liberar essas ações para pendentes, o gate da UI precisa ser revisto.
- O receptor de `session-ended` não usa `clearAuth()` (só `persist.clearStorage()` + redirecionamento por recarga), pois a aba recarrega e o estado em memória é descartado de qualquer forma.
- Nenhum token ou dado do usuário entra no storage do aviso.
