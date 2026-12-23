---
area: auth
type: component
status: current
last_reviewed: 2026-12-10
related:
  - ../README.md
  - ../flows/oauth-google.md
  - ../decisions/callback-without-token-query.md
  - ../decisions/sign-in-notice-and-security-session-end.md
---

# Componentes de OAuth Google

- `SocialButton` (molecule) inicia o redirect usando endpoint constante e base
  configurada.
- `AuthCallbackPage` (template de rota) é dono da sincronização final, da
  tradução de `?error=` em `SignInNotice`, de store/cache e da navegação.
  Com `error`, grava o aviso e navega para `/sign-in` sem chamar `/users/me`.
- `useSignInNoticeStore` (`stores/signInNotice.store.ts`, Zustand +
  `sessionStorage`) guarda o aviso entre a navegação e a exibição.
- `SignInNoticeAlert` (molecule, `ui/alert` + `state-warning`) renderiza o aviso
  dentro de `SignInForm`, com botão "Fechar aviso".
- `api`, `AUTH_API_ENDPOINTS`, `AUTH_QUERY_KEYS`, `GOOGLE_CALLBACK_ERROR_NOTICES`,
  `SIGN_IN_NOTICE_COPY` e `resolvePostAuthRoute` compõem a integração sem expor
  tokens.
- `Toaster` apresenta apenas a falha de `/users/me` após um callback bem-sucedido;
  recusas de login não usam toast.

O callback de login é distinto de `LinkProviderCallbackPage`, que pertence ao
fluxo autenticado de providers e comunica resultado à janela de origem. Sem opener, volta a `/settings/security`.
