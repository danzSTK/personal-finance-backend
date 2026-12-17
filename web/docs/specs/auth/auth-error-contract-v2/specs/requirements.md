---
area: auth
feature: auth-error-contract-v2
type: spec-requirements
status: current
last_reviewed: 2026-12-10
related:
  - ./design.md
  - ./tasks.md
  - ./decisions.md
  - ../../../../auth/flows/oauth-google.md
  - ../../../../auth/flows/link-providers.md
  - ../../../../auth/flows/session-lifecycle.md
  - ../../../../auth/reference/api-and-routes.md
  - ../../../../architecture/api-error-handling.md
  - ../../cross-tab-session-refresh/specs/requirements.md
---

# Requisitos — adaptação ao contrato de erros de auth v2

Issue frontend: [danzSTK/personal-finance-frontend#19](https://github.com/danzSTK/personal-finance-frontend/issues/19) (inclui o [comentário de acompanhamento](https://github.com/danzSTK/personal-finance-frontend/issues/19#issuecomment-7600974116) sobre `firstName`, `userName` e o botão Google). Issues backend relacionadas: [#90](https://github.com/danzSTK/personal-finance-backend/issues/90), [#170](https://github.com/danzSTK/personal-finance-backend/issues/170), [#171](https://github.com/danzSTK/personal-finance-backend/issues/171), [#174](https://github.com/danzSTK/personal-finance-backend/issues/174), [#180](https://github.com/danzSTK/personal-finance-backend/issues/180), [#186](https://github.com/danzSTK/personal-finance-backend/issues/186) e [#187](https://github.com/danzSTK/personal-finance-backend/issues/187). Complementa [`cross-tab-session-refresh`](../../cross-tab-session-refresh/specs/requirements.md) (issue #18), que precisa ir junto.

Contratos backend consumidos: `personal-finance-backend:docs/integrations/errors.md`, `personal-finance-backend:docs/integrations/auth/oauth-google.md`, `personal-finance-backend:docs/integrations/auth/link-providers.md`, `personal-finance-backend:docs/integrations/auth/sign-in.md`, `personal-finance-backend:docs/integrations/auth/sign-up.md`, `personal-finance-backend:docs/integrations/users/update-user-profile.md`, `personal-finance-backend:docs/integrations/auth/refresh-tokens.md` e, para os novos `400`, `personal-finance-backend:docs/integrations/{accounts,categories,transactions,fiscal-notes}/`. As constantes de validação de nome/username (#180) vivem em `api/src/common/models/constants/user.constants.ts` no backend.

## Objetivo e contexto

A branch de correções de segurança do backend mudou contratos de autenticação e de validação de entrada. O frontend precisa reagir a cada código novo com mensagem e ação específicas, sem depender de `message`/`code` do backend na interface, e impedir que contas `PENDING_EMAIL_VERIFICATION` cheguem a telas que agora respondem `403`.

Hoje `AuthCallbackPage` mostra a mesma mensagem genérica para qualquer `?error=` e volta ao login; `GOOGLE_LINK_ERROR_MESSAGES` só conhece `missing_state`, `invalid_state` e `google_provider_conflict`. Com o backend novo, quem já tem conta por senha e tenta "Entrar com Google" passa a ser recusado (o Google nunca é vinculado automaticamente por e-mail) e ficaria sem saber que precisa vincular o Google antes.

## In Scope

- Mapeamento dos erros de `/auth/callback?error=` para avisos específicos (`account_link_required`, `google_email_not_verified`, `google_oauth_failed` e código desconhecido), exibidos inline na página de sign-in.
- Inclusão de `google_oauth_failed` em `/auth/link?error=` (`GOOGLE_LINK_ERROR_MESSAGES` e `LinkProviderCallbackParams`).
- Aviso de sessão encerrada por segurança quando o refresh responde `401 POTENTIAL_SESSION_HIJACKING`, na aba que detectou e nas demais abas autenticadas.
- `SecuritySettings` sem vincular Google, vincular e-mail/senha e alterar senha para `PENDING_EMAIL_VERIFICATION`, com orientação para verificar o e-mail.
- Sign-in aplicando `400 VALIDATION_ERROR` (`details.fields`) nos campos, mantendo o payload `{ email, password }`.
- `PAYLOAD_TOO_LARGE` (`413`) com copy genérica, novos `UNSUPPORTED_MEDIA_TYPE` (`415`) e `BAD_REQUEST` (`400` antes do roteamento) em `src/shared/errors`; o avatar mantém a copy própria de `AVATAR_FILE_TOO_LARGE`.
- `VALIDATION_ERROR` sem `details.fields` em contextos de leitura (listas, detalhes, resumos) resolvendo para a copy de falha de carregamento do contexto, e não para "Corrija os campos destacados".
- Limite de `page` (`<= 10000`) nos parsers de URL de transações e notas fiscais (a listagem de categorias usa estado local e não é afetada); limite de `sortOrder` (`<= 2147483647`) em categorias.
- Validação de `firstName` (cadastro e perfil) alinhada ao backend #180: schema Zod compartilhado que espelha no cliente a regex do servidor, com mensagem de campo antes do envio; `lastName` inalterado (2–255); `userName` do cadastro com 3–50 caracteres e `[a-zA-Z0-9_-]`.
- Botões "Continuar com Google" (login/cadastro) e "Vincular Google" (`/settings/security`) desabilitados após o clique, porque o backend #170 vincula o `state` do OAuth ao navegador e uma segunda largada invalida a primeira.
- Testes de cada mapeamento e atualização da documentação viva de `auth`, `architecture` e dos `AGENTS.md` afetados.

## Out of Scope

- Alterar a validação de `lastName`, do `userName` fora do cadastro (`PUT /users/me/username` mantém `updateUsernameSchema`) ou da política de senha.
- Migrar ou corrigir automaticamente `firstName` inválido de contas antigas: elas continuam funcionando e o usuário corrige o campo ao salvar o perfil.
- Alterar o texto de `/auth/link?error=invalid_state`: a mensagem existente permanece.
- Qualquer mudança no backend.
- Pré-preencher o e-mail no login a partir de `account_link_required`: o redirect do backend não carrega o e-mail (ver `DEC-003` em [decisions.md](./decisions.md)).
- Nova rota ou tela dedicada para erros de callback.
- Reintroduzir toast como superfície dos avisos de callback/sessão encerrada.
- Tratar `:id` não UUID (`400`) como caso especial: as telas obtêm IDs do backend e a rota inexistente continua no tratamento genérico de `VALIDATION_ERROR`/`BAD_REQUEST`.
- Alterar o envio de `email` no vínculo de e-mail: o campo já não é enviado pelo frontend e o backend o ignora na versão de transição.
- Tratar o `429` do bootstrap anônimo (`GET /users/me` → `POST /auth/refresh` consumindo o throttle de 5/min por IP): limitação anterior observada na validação (ver [tasks.md](./tasks.md)).

## Regras de negócio

- O frontend decide por **código** (`error` do redirect, `code` da API), nunca pelo texto de `message`, e nunca exibe códigos ou mensagens técnicas ao usuário.
- `GET /auth/google/callback` recusado redireciona sem `Set-Cookie`: a página não tenta carregar sessão via `/users/me` quando há `error`.
- O vínculo de Google a uma conta existente só acontece pelo fluxo autenticado de providers (`GET /auth/providers/link/google`); o login Google nunca vincula por e-mail.
- Conta `PENDING_EMAIL_VERIFICATION` recebe `403 EMAIL_VERIFICATION_REQUIRED` em `GET /auth/providers/link/google`, `POST /auth/providers/link/email`, `POST /auth/password/change` e `GET /auth/password/change/status`. O vínculo Google é aberto por **navegação**, então o interceptor Axios não intercepta o `403` e o usuário veria o JSON bruto: as ações devem ser ocultadas, não apenas desabilitadas (`DEC-004`).
- `firstName` (após `trim`) tem 2–50 caracteres e casa exatamente com `/^(?!.*\b(?:https?|www)\b)[\p{L}\p{M}]+(?:[ '’-][\p{L}\p{M}]+)*$/iu` (letras/marcas Unicode; palavras separadas por **um** espaço, hífen, `'` ou `’`; sem as palavras `http`, `https` ou `www`). O frontend **espelha** a regra no schema Zod (`DEC-012`) e continua exibindo o `400 VALIDATION_ERROR` do servidor por `applyApiFieldErrors` como rede de segurança. Em `POST /auth/sign-up` o `firstName` segue opcional (vazio não é enviado); em `PATCH /users/me` só é enviado quando alterado.
- `lastName` mantém 2–255 caracteres. `userName` no cadastro tem 3–50 caracteres e casa com `/^[a-zA-Z0-9_-]+$/`.
- Conta antiga com `firstName` fora da regra continua autenticando e operando; o valor atual vem preenchido no formulário de perfil e o usuário só vê o erro de campo ao tentar salvá-lo sem corrigir.
- O backend #170 amarra o `state` do OAuth (login e vínculo Google) ao navegador: uma nova largada (`GET /auth/google` ou `GET /auth/providers/link/google`) no mesmo navegador invalida a anterior, que termina em `error=google_oauth_failed`. Por isso os botões ficam desabilitados após o clique e só são reabilitados quando a página volta do bfcache (`pageshow` com `persisted`) (`DEC-013`).
- Continuam liberados para conta pendente: sessões (listar/revogar), logout, reenvio e status de verificação de e-mail e refresh.
- `INVALID_REFRESH_TOKEN` mantém o comportamento de sessão encerrada simples; apenas `POTENTIAL_SESSION_HIJACKING` exibe o aviso de segurança.

## Copy (pt-BR, verbatim)

| Situação | Título | Descrição |
| --- | --- | --- |
| Sessão encerrada por segurança (`POTENTIAL_SESSION_HIJACKING`) | Sua sessão foi encerrada por segurança | Entre novamente para continuar. |
| `/auth/callback?error=account_link_required` | Entre com e-mail e senha | Depois, vincule o Google em Configurações > Segurança. |
| `/auth/callback?error=google_email_not_verified` | E-mail do Google não verificado | Seu e-mail do Google não está verificado. Verifique-o no Google ou entre com e-mail e senha. |
| `/auth/callback?error=google_oauth_failed` | Falha no login com Google | Não foi possível concluir o login com Google. Tente novamente. |
| `/auth/callback?error=<desconhecido>` | Falha no login com Google | Não foi possível concluir o acesso. Tente novamente. |
| `/auth/link?error=google_oauth_failed` | — (mensagem de `GOOGLE_LINK_ERROR_MESSAGES`) | Não foi possível concluir o vínculo com o Google. Tente novamente. |
| Conta pendente em `/settings/security` | — | Confirme seu e-mail para vincular métodos de login ou alterar a senha. (ação: **Verificar e-mail** → `AUTH_ROUTES.emailVerificationPending`) |
| `PAYLOAD_TOO_LARGE` (genérico) | Conteúdo grande demais | Os dados enviados passam do limite permitido. Reduza o conteúdo e tente novamente. |
| `UNSUPPORTED_MEDIA_TYPE` | Não foi possível enviar estes dados | Atualize a página e tente novamente. |
| `BAD_REQUEST` (`400`, request malformada rejeitada antes do roteamento, `details: null`) | Não foi possível enviar estes dados | Atualize a página e tente novamente. (mesma copy de `UNSUPPORTED_MEDIA_TYPE`) |
| `/auth/link?error=invalid_state` | — (mensagem existente de `GOOGLE_LINK_ERROR_MESSAGES`, inalterada) | Mantém a copy atual de estado inválido do vínculo. |
| `firstName` inválido (cadastro e perfil) | — (erro de campo) | Use apenas letras, espaços, hífen ou apóstrofo, até 50 caracteres |

## Limites de validação

| Campo | Limite backend | Comportamento no frontend |
| --- | --- | --- |
| `firstName` (`POST /auth/sign-up`, `PATCH /users/me`) | `trim`, 2–50 e a regex acima | Schema compartilhado (cadastro e perfil) com `trim`, mínimo 2, máximo 50 e a mesma regex; a mensagem de padrão/tamanho máximo é "Use apenas letras, espaços, hífen ou apóstrofo, até 50 caracteres". |
| `lastName` | 2–255 | Inalterado. |
| `userName` (`POST /auth/sign-up`) | 3–50, `/^[a-zA-Z0-9_-]+$/` | `signUpSchema` limita a 3–50 e aceita letras, números, `_` e `-` (antes: máximo 100 e sem hífen). |
| `page` (transactions, fiscal-notes, categories) | `<= 10000` (acima disso: `400`) | Os parsers de URL de `transactions` e `fiscal-notes` ignoram valores acima do limite e caem no padrão (`page = 1`), como já fazem com valores inválidos; um patch de URL com `page` acima do limite mantém a página atual. A listagem de `categories` não lê `page` da URL (estado local derivado da paginação do servidor) e fica inalterada. |
| `sortOrder` (categories) | `<= 2147483647` (acima disso: `400`) | `categoryFormSchema` rejeita acima do limite com mensagem de campo antes de enviar. |

## Fluxos

### Principal — login Google recusado por conta existente

1. Usuário com conta por senha clica em "Entrar com Google"; o backend recusa e redireciona para `/auth/callback?error=account_link_required` sem cookies.
2. `AuthCallbackPage` interpreta o código, grava o aviso `google-account-link-required` no store de avisos de sign-in e navega para `/sign-in`.
3. A página de sign-in mostra o aviso inline (título e descrição acima) e o formulário de e-mail e senha.
4. O usuário entra com a senha e vincula o Google em **Configurações > Segurança**; depois disso "Entrar com Google" autentica direto.

### Alternativo — outros erros do callback

`google_email_not_verified`, `google_oauth_failed` e códigos desconhecidos seguem o mesmo caminho (aviso persistido + navegação para `/sign-in`) com o aviso correspondente (`google-email-not-verified`, `google-oauth-failed`, `google-sign-in-failed`). Sem `?error=`, o fluxo existente de `/users/me` permanece.

### Alternativo — sessão encerrada por segurança

1. Uma aba recebe `401 POTENTIAL_SESSION_HIJACKING` no `POST /auth/refresh`. O backend já revogou todas as sessões.
2. A aba executa `logout('security')`: limpa o estado local, grava o aviso `session-ended-security` e publica `session-ended` com `reason: 'security'`.
3. As demais abas **autenticadas** recebem a mensagem, gravam o mesmo aviso e redirecionam para `/sign-in`.
4. A página de sign-in mostra "Sua sessão foi encerrada por segurança" com a orientação de entrar novamente.

`401 INVALID_REFRESH_TOKEN` (ou qualquer `401` do refresh sem esse código) mantém `logout()` sem aviso de segurança.

### Alternativo — vínculo Google falhou (`/auth/link?error=google_oauth_failed`)

`LinkProviderCallbackPage` resolve a mensagem em `GOOGLE_LINK_ERROR_MESSAGES` e a comunica à janela de origem (`auth:google-link-error`) ou mostra na própria página quando não há opener, permitindo tentar de novo a partir de `/settings/security`.

### Alternativo — conta pendente em `/settings/security`

`SecuritySettings` oculta os controles de vincular Google, vincular e-mail/senha e alterar senha, mostrando a orientação "Confirme seu e-mail…" com a ação **Verificar e-mail**. A listagem e a revogação de sessões continuam disponíveis.

### Alternativo — sign-in com `400 VALIDATION_ERROR`

`details.fields` é aplicado aos campos `email`/`password` por `applyApiFieldErrors`, preservando os valores; campos desconhecidos viram `ApiErrorAlert` genérico. `401` continua com a copy genérica de credencial inválida.

### Alternativo — `413`, `415` e `400` pré-roteamento genéricos

`PAYLOAD_TOO_LARGE`, `UNSUPPORTED_MEDIA_TYPE` e `BAD_REQUEST` passam por `resolveApiError` com as cópias acima. No upload de avatar, `AVATAR_FILE_TOO_LARGE` continua com a copy específica de 5 MB; `PAYLOAD_TOO_LARGE` genérico não a substitui.

### Alternativo — `firstName` inválido no cadastro ou no perfil

1. O usuário digita um `firstName` fora da regra (por exemplo `Ana  Maria`, `João123`, `www`, `https`, `-Ana` ou 51 caracteres). Após `trim`, o schema compartilhado bloqueia o envio e mostra o erro de campo (padrão e tamanho máximo: "Use apenas letras, espaços, hífen ou apóstrofo, até 50 caracteres").
2. Em conta antiga cujo `firstName` salvo já viola a regra, `/settings/account` abre normalmente com o valor atual preenchido; o erro de campo aparece quando o usuário tenta salvar o perfil, e o envio só é liberado depois de corrigir o `firstName` (o schema valida o formulário inteiro, inclusive um valor que não foi editado).
3. Se, ainda assim, o servidor responder `400 VALIDATION_ERROR` com `details.fields.firstName`, `applyApiFieldErrors` aplica a mensagem ao campo, sem perder os valores digitados.

### Alternativo — segunda largada do OAuth Google no mesmo navegador

1. O usuário clica em "Continuar com Google" (ou "Vincular Google"). O botão fica desabilitado imediatamente, impedindo uma segunda largada que invalidaria o `state` da primeira (`error=google_oauth_failed`, backend #170).
2. Se o navegador restaurar a página do bfcache (botão Voltar após abrir o Google), o evento `pageshow` com `persisted === true` reabilita o botão, pois a navegação anterior não foi concluída.
3. `/auth/link?error=invalid_state` mantém a mensagem existente de `GOOGLE_LINK_ERROR_MESSAGES`.

## Estados e acessibilidade

- O aviso de sign-in é um alerta inline (`ui/alert`), exibido uma única vez pelo `SignInForm` (consumido do store), dispensável pelo botão "Fechar aviso" (rótulo acessível) e removido ao enviar o formulário; não depende só de cor (ícone + título + descrição) e é anunciado a leitores de tela (`role="alert"`/`status` conforme o componente).
- O aviso sobrevive a redirecionamento completo e a recarga antes de ser exibido (`sessionStorage`) e é limpo ao ser consumido.
- O alerta de conta pendente em `/settings/security` usa o componente de alerta padrão com ação de teclado acessível; os controles ocultos não ficam focáveis.
- Mobile-first: o alerta e a ação ocupam largura total do card.
- Os botões "Continuar com Google" e "Vincular Google" ficam desabilitados (`disabled`) após o clique, sem depender só de cor, e retornam ao estado normal quando a página é restaurada do bfcache.

## Casos de borda

- Vários avisos em sequência: vale o mais recente (um único aviso ativo).
- Aba já na página de sign-in recebendo `session-ended` com `reason: 'security'`: abas não autenticadas continuam ignorando a mensagem (comportamento de [`cross-tab-session-refresh`](../../cross-tab-session-refresh/specs/requirements.md)); o aviso só é gravado em abas autenticadas.
- `?error=` vazio ou com valor fora do catálogo: aviso `google-sign-in-failed` (copy genérica).
- Usuário `PENDING_EMAIL_VERIFICATION` que ainda assim chega a `/settings/security`: nenhuma navegação para `/auth/providers/link/google` é disparável pela UI.
- `page` acima do limite na URL: a listagem abre na primeira página, sem erro e sem `400`.
- `firstName` com espaços nas extremidades: o `trim` é aplicado antes de validar e enviar; `"  Ana  "` é válido, `"Ana  Maria"` (dois espaços internos) não é.
- `firstName` com apóstrofo tipográfico (`’`), acentos e letras de outros alfabetos: válido; `"O'Neil"`, `"Jean-Luc"` e `"Ana Maria"` são válidos; `"ana www"` e `"HTTPS"` (case-insensitive) são rejeitados.
- `userName` com `-` (`"ana-silva"`) é válido no cadastro; com 2 ou 51 caracteres, ou com `.`/espaço, é rejeitado.
- Clique duplo em "Continuar com Google": apenas a primeira largada acontece. Duas abas do mesmo navegador iniciando OAuth ao mesmo tempo continuam invalidando uma à outra; o frontend não coordena isso entre abas e exibe o `google_oauth_failed` já tratado.

## Critérios de aceite

- WHEN `/auth/callback?error=account_link_required` é aberto THE SYSTEM SHALL não consultar `/users/me`, navegar para `/sign-in` e mostrar inline "Entre com e-mail e senha" com a orientação de vincular o Google em Configurações > Segurança, sem afirmar que existe conta com o e-mail.
- WHEN `/auth/callback?error=google_email_not_verified` ou `google_oauth_failed` é aberto THE SYSTEM SHALL mostrar na página de sign-in o aviso com a copy específica correspondente.
- WHEN `/auth/callback?error=<código desconhecido>` é aberto THE SYSTEM SHALL mostrar "Falha no login com Google" com a descrição genérica "Não foi possível concluir o acesso. Tente novamente.".
- WHEN há um aviso pendente e a página de sign-in é aberta (inclusive após redirecionamento completo ou recarga antes da exibição) THE SYSTEM SHALL exibi-lo uma única vez e limpá-lo do store.
- WHEN `/auth/link?error=google_oauth_failed` é aberto THE SYSTEM SHALL mostrar "Não foi possível concluir o vínculo com o Google. Tente novamente.".
- IF o usuário está `PENDING_EMAIL_VERIFICATION` THEN `SecuritySettings` SHALL não renderizar as ações de vincular Google, vincular e-mail/senha nem alterar senha, e SHALL mostrar "Confirme seu e-mail para vincular métodos de login ou alterar a senha." com a ação "Verificar e-mail" para `AUTH_ROUTES.emailVerificationPending`.
- IF o usuário está `PENDING_EMAIL_VERIFICATION` THEN THE SYSTEM SHALL não consultar `GET /auth/password/change/status`.
- WHEN `POST /auth/refresh` responde `401 POTENTIAL_SESSION_HIJACKING` THE SYSTEM SHALL executar `logout('security')`, gravar o aviso `session-ended-security` na aba atual e publicar `session-ended` com `reason: 'security'`.
- WHEN uma aba autenticada recebe `session-ended` com `reason: 'security'` THE SYSTEM SHALL gravar o aviso `session-ended-security` antes de redirecionar para `/sign-in`, e a página de sign-in SHALL mostrar "Sua sessão foi encerrada por segurança".
- WHEN `POST /auth/refresh` responde `401 INVALID_REFRESH_TOKEN` THE SYSTEM SHALL manter o `logout()` sem o aviso de segurança.
- WHEN `POST /auth/sign-in` responde `400 VALIDATION_ERROR` com `details.fields` THE SYSTEM SHALL aplicar as mensagens aos campos e preservar os valores digitados; o corpo enviado SHALL conter somente `email` e `password`.
- WHEN a API responde `413 PAYLOAD_TOO_LARGE` fora do avatar THE SYSTEM SHALL mostrar "Conteúdo grande demais"; WHEN responde `415 UNSUPPORTED_MEDIA_TYPE` THE SYSTEM SHALL mostrar "Não foi possível enviar estes dados" (mesma copy para `400 BAD_REQUEST` pré-roteamento).
- WHEN o upload de avatar responde `AVATAR_FILE_TOO_LARGE` THE SYSTEM SHALL manter a copy específica de avatar.
- WHEN uma query de leitura (`*.list`, `*.detail`, `*.get`, `*.overview`, `accounts.summary`, `accounts.templates`, `categories.metadata`, `auth.sessions.list`, `transactions.attachments.list`) responde `400 VALIDATION_ERROR` sem `details.fields` THE SYSTEM SHALL mostrar a copy de falha de carregamento do contexto; contextos de formulário mantêm "Corrija os campos destacados".
- WHEN a URL de `/transactions` ou `/fiscal-notes` traz `page > 10000` THE SYSTEM SHALL ignorar o valor e usar a primeira página; WHEN um patch de URL pede `page > 10000` THE SYSTEM SHALL manter a página atual.
- WHEN `sortOrder > 2147483647` é digitado em categorias THE SYSTEM SHALL bloquear o envio com erro de campo.
- WHEN o usuário envia `firstName` (após `trim`) com menos de 2 ou mais de 50 caracteres, ou fora da regex do backend (palavras separadas por mais de um separador, separador no início/fim, dígitos, símbolos, `http`/`https`/`www`) em `/sign-up` ou em `/settings/account` THE SYSTEM SHALL bloquear o envio e mostrar "Use apenas letras, espaços, hífen ou apóstrofo, até 50 caracteres" (ou a mensagem de tamanho mínimo) no campo.
- WHEN `firstName` é válido por `"Ana"`, `"Jean-Luc"`, `"O'Neil"`, `"O’Neil"` ou `"José Maria"` THE SYSTEM SHALL permitir o envio e enviar o valor já aparado.
- WHEN o `lastName` tem de 2 a 255 caracteres THE SYSTEM SHALL aceitá-lo como antes (sem a regex do `firstName`).
- WHEN `userName` do cadastro tem de 3 a 50 caracteres, com letras, números, `_` ou `-` THE SYSTEM SHALL aceitá-lo; fora disso SHALL bloquear o envio com erro de campo.
- IF uma conta antiga tem `firstName` inválido THEN THE SYSTEM SHALL permitir a navegação e o uso normal, e SHALL mostrar o erro de campo de `firstName` apenas ao salvar o perfil com esse valor.
- WHEN o usuário clica em "Continuar com Google" ou "Vincular Google" THE SYSTEM SHALL desabilitar o botão e SHALL reabilitá-lo apenas quando `pageshow` indicar restauração do bfcache (`persisted`).
- WHEN `/auth/link?error=invalid_state` é aberto THE SYSTEM SHALL manter a mensagem existente de estado inválido.
- A suíte de testes SHALL cobrir cada mapeamento de código/aviso acima.

## Rollout

Publicar o frontend **antes ou junto** do deploy do backend. Sem isso, usuários com conta por senha que usam "Entrar com Google" veem apenas um erro genérico, e contas pendentes podem cair numa página JSON ao tentar vincular o Google. A serialização de refresh entre abas ([`cross-tab-session-refresh`](../../cross-tab-session-refresh/specs/requirements.md)) precisa ir na mesma janela, pois `POTENTIAL_SESSION_HIJACKING` revoga todas as sessões.

## Validação sugerida

Com o backend local da branch de correções: entrar com Google usando e-mail que já tem conta por senha e conferir o aviso; entrar com senha e vincular o Google em Configurações > Segurança; repetir o login com Google e confirmar que entra direto; abrir `/settings/security` com conta pendente e confirmar ausência das ações.

Também: no cadastro, tentar `firstName` `Ana  Maria`/`João1` e `userName` com 51 caracteres e conferir os erros de campo; em conta antiga com `firstName` inválido (ex.: `User1`), abrir `/settings/account`, alterar o nome e conferir o erro; clicar em "Continuar com Google" e conferir o botão desabilitado, voltar pelo botão Voltar do navegador e conferir que ele reabilita; repetir em "Vincular Google" em `/settings/security`.
