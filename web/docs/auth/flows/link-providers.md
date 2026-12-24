---
area: auth
type: flow
status: current
last_reviewed: 2026-12-24
related:
  - ../README.md
  - ../decisions/provider-derived-capability.md
  - ../components/security-provider-controls.md
  - ../decisions/sign-in-notice-and-security-session-end.md
  - ../decisions/profile-and-google-start-guards.md
  - ./oauth-google.md
  - ../../specs/auth/auth-error-contract-v2/specs/requirements.md
---

# Vincular métodos de acesso

## Conta pendente

Para `PENDING_EMAIL_VERIFICATION` o backend responde `403 EMAIL_VERIFICATION_REQUIRED` em `POST /auth/providers/link/email` e `GET /auth/providers/link/google`. Como o vínculo Google é uma **navegação**, o interceptor Axios não captura o `403` e o usuário veria o JSON bruto. Por isso `SecuritySettings` **oculta** vincular Google, vincular e-mail/senha e alterar senha enquanto o e-mail está pendente e mostra "Confirme seu e-mail para vincular métodos de login ou alterar a senha." com a ação **Verificar e-mail** (`AUTH_ROUTES.emailVerificationPending`); o handler de vínculo Google também retorna cedo. Sessões ativas continuam disponíveis ([DEC-AUTH-015](../decisions/sign-in-notice-and-security-session-end.md)). Na prática o guard do shell já redireciona conta pendente de `/settings/security` para `/email-verification-pending`; o gate no organismo é defesa em profundidade para qualquer caminho que o renderize e evita que a navegação Google seja disparável.

## Email e senha

Sem provider `EMAIL`, `LinkEmailProviderForm` valida email e senha centralizada,
envia o vínculo e invalida o usuário. O formulário preserva valores em falha e
aplica field errors.

## Google

Sem provider `GOOGLE`, a ação "Vincular Google" navega para o endpoint autenticado de vínculo e fica `disabled` após o clique, porque o `state` do OAuth é ligado ao navegador (backend #170) e uma segunda largada invalidaria a primeira com `error=google_oauth_failed`; o botão é reabilitado quando a página é restaurada do bfcache (`pageshow` com `persisted === true`) ([DEC-AUTH-016](../decisions/profile-and-google-start-guards.md)). O
backend conclui OAuth e redireciona para `/auth/link`. A página comunica
sucesso/erro à janela de origem por `postMessage` com mesma origin (e fecha a
janela) ou, quando não existe opener, mostra um toast (sucesso ou a mensagem de
`GOOGLE_LINK_ERROR_MESSAGES`; código desconhecido recebe uma mensagem genérica, e o
valor de `?error=` nunca é exibido) e volta com `replace` a `/settings/security`
(`AUTH_ROUTES.settingsSecurity`) — também sem parâmetros —, pois o vínculo começa
em Segurança e `/settings` cairia em Conta.

`AUTH_PROVIDER_ALREADY_LINKED` encerra sem repetir; provider ligado a outra
conta e `google_provider_conflict` orientam usar outro método. Estados OAuth
`missing_state`/`invalid_state` pedem reinício do vínculo (a mensagem existente de `invalid_state` não mudou). `google_oauth_failed`
(troca do código OAuth falhou: código inválido/expirado/reutilizado,
consentimento negado ou falha ao falar com o Google) mostra "Não foi possível
concluir o vínculo com o Google. Tente novamente." (`GOOGLE_LINK_ERROR_MESSAGES`) e
permite reiniciar o vínculo em Configurações > Segurança.

Este é o **único** caminho para vincular o Google a uma conta existente: o login
Google recusa com `account_link_required` ([oauth-google](./oauth-google.md)).

## Backend consumido

| Operação | Autenticação | Contrato relevante | Efeito/cache | Erros e recuperação | Fonte |
| --- | --- | --- | --- | --- | --- |
| `GET /users/me` | cookie | `providers[]` | define capacidades | erro: alert/retry sem ações | `../docs/integrations/auth/get-me.md` |
| `POST /auth/providers/link/email` | cookie | email/password | invalida usuário | validação/conflito: corrigir | `../docs/integrations/auth/link-providers.md` |
| `GET /auth/providers/link/google` | cookie | redirect 302 | inicia vínculo | falha: manter método atual | mesma fonte |
| callback Google | state público | `/auth/link?success|error` (`missing_state`, `invalid_state`, `google_provider_conflict`, `google_oauth_failed`) | mensagem entre janelas e invalidação | código conhecido recebe copy segura | mesma fonte |
