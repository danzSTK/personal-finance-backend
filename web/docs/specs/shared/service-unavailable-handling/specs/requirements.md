---
area: shared
feature: service-unavailable-handling
type: spec-requirements
status: current
last_reviewed: 2026-12-17
related:
  - ./design.md
  - ./tasks.md
  - ./decisions.md
  - ../../../../architecture/api-error-handling.md
  - ../../../../auth/flows/session-lifecycle.md
  - ../../../../auth/flows/oauth-google.md
---

# Requisitos — tratamento de `503 DATABASE_UNAVAILABLE` e indisponibilidade temporária da plataforma

Issue frontend: [danzSTK/personal-finance-frontend#20](https://github.com/danzSTK/personal-finance-frontend/issues/20).
Issues backend relacionadas: [danzSTK/personal-finance-backend#36](https://github.com/danzSTK/personal-finance-backend/issues/36) e [danzSTK/personal-finance-backend#178](https://github.com/danzSTK/personal-finance-backend/issues/178).
Contrato backend consumido: `personal-finance-backend:docs/integrations/errors.md`.

## Objetivo e contexto

O backend passou a diferenciar indisponibilidade temporária do PostgreSQL de erros internos inesperados (`500 INTERNAL_SERVER_ERROR`). Qualquer rota dependente do banco pode responder:

- HTTP `503 Service Unavailable`
- Header `Retry-After: <segundos>` (ex.: `5`, já exposto em `Access-Control-Expose-Headers`)
- Envelope JSON com `code: "DATABASE_UNAVAILABLE"`, `message: "Service temporarily unavailable."`, `details: null` (ou `SERVICE_UNAVAILABLE` para `ServiceUnavailableException`).

Hoje o frontend apresenta lacunas importantes nesse cenário:
1. O boot de sessão (`GET /users/me` em `AppRoutes`) e o callback de OAuth (`AuthCallbackPage`) tratam qualquer erro como ausência de sessão, chamando `clearAuth()` e redirecionando para `/sign-in` mesmo em `503`.
2. `QueryClient` usa `retry: 1` com atraso padrão (~1s, menor que `Retry-After`), e diversas queries de features sobrescrevem `retry` com `failureCount < 2` (2 retentativas automáticas).
3. `DATABASE_UNAVAILABLE` e `SERVICE_UNAVAILABLE` ainda não estão registrados no catálogo central `API_ERROR_CODES`.

## In Scope

- Registro de `DATABASE_UNAVAILABLE` e `SERVICE_UNAVAILABLE` no bloco global de `API_ERROR_CODES` (`src/shared/errors/apiErrorCodes.ts`) e classificação de erro de indisponibilidade de plataforma (`isPlatformServiceUnavailableError`), distinguindo-o de códigos `503` de subsistemas específicos (`SEFAZ_TEMPORARILY_UNAVAILABLE`, `AVATAR_UPLOAD_FAILED`, `EMAIL_VERIFICATION_STATE_UNAVAILABLE`, `PASSWORD_CHANGE_STATE_UNAVAILABLE`).
- Mapeamento em `resolveApiError.ts` para copy clara em português de indisponibilidade temporária, sem detalhes técnicos e com `recovery: 'retry'`, preservando `500 INTERNAL_SERVER_ERROR` inalterado.
- Política centralizada de retentativa de queries (`src/shared/errors/queryRetry.ts`) aplicada em `QueryProvider.tsx` e nas queries das features: em `503`, no máximo 1 retentativa automática e nunca antes de `Retry-After` segundos; mutations nunca repetem automaticamente (`mutations: { retry: false }`).
- Tela dedicada de indisponibilidade temporária (`ServiceUnavailableScreen`, em `src/shared/components/organisms/`) renderizada *in-place* (sem redirecionar para `/503`) quando o boot da aplicação (`GET /users/me` ou o `POST /auth/refresh` disparado por ele) ou a finalização de login em `AuthCallbackPage` falhar por indisponibilidade de plataforma (`503`), preservando sessão, URL e query string.
- Preservação do comportamento inline em telas já carregadas (queries exibem `ApiErrorAlert` com "Tentar novamente"; formulários/mutations mantêm todos os dados digitados e exibem o erro inline sem desmontar a tela).
- Testes unitários e de integração cobrindo catálogo/copy, política de retry com `Retry-After`, tela dedicada 503, boot da sessão, refresh `503` e preservação de formulários.
- Atualização da documentação viva em `docs/architecture/api-error-handling.md`, `docs/auth/*`, `docs/README.md`, `src/shared/AGENTS.md` e `src/features/auth/AGENTS.md`.

## Out of Scope

- Criar rota navegável `/503` com redirecionamento que descarte a URL original do usuário.
- Substituir erros `503` em formulários ou painéis internos por tela cheia (destruiria dados digitados e contexto já carregado).
- Alterar o tratamento de `500 INTERNAL_SERVER_ERROR`, `401`, `429` ou dos códigos `503` específicos de subsistemas (`SEFAZ_TEMPORARILY_UNAVAILABLE`, `AVATAR_UPLOAD_FAILED`, `EMAIL_VERIFICATION_STATE_UNAVAILABLE`, `PASSWORD_CHANGE_STATE_UNAVAILABLE`).
- Consultar `GET /health/readiness` a partir do frontend.
- Alterar código do backend.

## Regras de negócio e UX

- O frontend decide exclusivamente pelo contrato `code` (com fallback por `status === 503` apenas quando não há código específico de subsistema) e **nunca** exibe `message` do backend, código HTTP (`503`), código interno (`DATABASE_UNAVAILABLE`), nem termos técnicos ("PostgreSQL", "banco de dados", "servidor", stack traces ou caminhos internos).
- `503 DATABASE_UNAVAILABLE` (ou `503` de plataforma) em `GET /users/me` ou `POST /auth/refresh` **não** significa sessão encerrada: não chama `clearAuth()`, não chama `logout()`, não publica `session-ended` entre abas e não redireciona para `/sign-in`.
- Na tela dedicada `ServiceUnavailableScreen`, a URL atual (incluindo query string) permanece intacta para que "Tentar novamente" ou F5 retome o destino original assim que o serviço voltar.
- Se o erro `503` trouxer header `Retry-After` válido (segundos inteiros positivos), a tela dedicada aguarda esse intervalo curto antes de liberar o clique em "Tentar novamente" (exibindo contagem regressiva discreta, ex.: `Aguarde 5s`) para evitar tempestade de requisições durante a recuperação; sem `Retry-After`, o botão fica disponível imediatamente.
- Em queries TanStack Query:
  - Em `503`, ocorre no máximo **1 retentativa automática** e o atraso (`retryDelay`) é **pelo menos `Retry-After * 1000` ms** (fallback de `5000 ms` se o header não vier).
  - Se `Retry-After` exceder `30` segundos, não há retentativa automática em segundo plano (a UI exibe o erro com ação manual imediatamente).
  - Para `500 INTERNAL_SERVER_ERROR` e erros de rede, o comportamento atual de retentativas e backoff permanece inalterado.
- Em mutations TanStack Query: **nenhuma** retentativa automática (`retry: false`); o formulário/sheet/dialog permanece aberto com todos os dados preenchidos e permite que o usuário tente novamente manualmente.

## Copy (pt-BR, sem detalhes técnicos)

| Superfície | Título | Descrição | Ação |
| --- | --- | --- | --- |
| Inline (`resolveApiError` para `DATABASE_UNAVAILABLE`, `SERVICE_UNAVAILABLE` e fallback `503`) | Serviço temporariamente indisponível | Aguarde alguns instantes e tente novamente. Seus dados continuam nesta tela. | `Tentar novamente` (`recovery: 'retry'`) |
| Tela dedicada (`ServiceUnavailableScreen` no boot / callback) | Serviço temporariamente indisponível | Não foi possível carregar o Danfy agora. Aguarde alguns instantes e tente novamente. | `Tentar novamente` (ou `Aguarde Xs` durante `Retry-After`; `Tentando novamente...` enquanto pendente) |
| `500 INTERNAL_SERVER_ERROR` (inalterado) | Serviço indisponível no momento | Não foi possível concluir esta ação agora. Seus dados continuam nesta tela. | `Tentar novamente` (`recovery: 'retry'`) |

## Fluxos

### Principal 1 — Boot da sessão com `503 DATABASE_UNAVAILABLE`
1. O usuário abre ou recarrega qualquer rota (ex.: `/budgets?month=2026-12`) enquanto o banco está indisponível.
2. `AppRoutes` chama `GET /users/me` (que pode receber `503` direto ou `401` seguido de `POST /auth/refresh` com `503`).
3. O interceptor de `auth.api.ts` não encerra a sessão porque o erro não é `401` e propaga o erro `503`.
4. `AppRoutes` detecta `isPlatformServiceUnavailableError(error)`, mantém o estado de autenticação e a URL intactos e renderiza `ServiceUnavailableScreen` *in-place*.
5. Após `Retry-After` segundos (ex.: 5s), o botão `Tentar novamente` é habilitado.
6. O usuário clica em `Tentar novamente`:
   - Se o backend voltou e a sessão é válida (`200`), a tela solicitada monta normalmente preservando URL/filtros.
   - Se o backend voltou e não há sessão (`401`), `clearAuth()` é executado e o fluxo normal leva a `/sign-in`.
   - Se ainda responder `503`, a tela permanece visível e reinicia a contagem regressiva com o novo `Retry-After`.

### Principal 2 — Query em tela já carregada com `503 DATABASE_UNAVAILABLE`
1. Usuário já autenticado navega para `/transactions`, `/accounts`, `/budgets`, `/categories` ou `/fiscal-notes` e uma query recebe `503 DATABASE_UNAVAILABLE` com `Retry-After: 5`.
2. TanStack Query agenda no máximo 1 retentativa automática com atraso `>= 5000 ms`.
3. Se a retentativa também falhar com `503`, o painel afetado exibe `ApiErrorAlert` ("Serviço temporariamente indisponível") com botão `Tentar novamente` ligado ao `refetch()`, mantendo o shell de navegação visível.

### Principal 3 — Mutation / formulário com `503 DATABASE_UNAVAILABLE`
1. Usuário preenche um formulário (ex.: criar/editar orçamento, transação, conta, categoria ou perfil) e envia.
2. A API responde `503 DATABASE_UNAVAILABLE`.
3. TanStack Query **não** repete a mutation automaticamente.
4. O formulário/sheet permanece aberto com todos os dados preenchidos e exibe `ApiErrorAlert` com a copy de indisponibilidade temporária; o usuário pode reenviar manualmente quando desejar.

### Alternativo — Callback Google (`AuthCallbackPage`) com `503 DATABASE_UNAVAILABLE`
1. Após o retorno bem-sucedido do Google (`/auth/callback` sem `?error=`), `GET /users/me` falha com `503 DATABASE_UNAVAILABLE`.
2. `AuthCallbackPage` não exibe toast genérico nem redireciona para `/sign-in`; renderiza `ServiceUnavailableScreen` *in-place* com botão `Tentar novamente` que reexecuta a finalização da sessão.

### Alternativo — Revalidação após `403 EMAIL_VERIFICATION_REQUIRED` com `503`
1. `AppRoutes` recebe `auth:email-verification-required` e chama `fetchCurrentUser()`, que responde `503 DATABASE_UNAVAILABLE`.
2. `AppRoutes` não chama `clearAuth()` nem redireciona para `/sign-in`; renderiza `ServiceUnavailableScreen` *in-place*.

## Estados e acessibilidade

- **Loading/Retrying:** botão `Tentar novamente` fica desabilitado com spinner (`Loader2`) e rótulo `Tentando novamente...`, preservando dimensões estáveis.
- **Countdown (`Retry-After`):** botão desabilitado exibindo `Aguarde Xs` e aviso acessível em região `aria-live="polite"`; ao zerar, habilita `Tentar novamente` sem perder foco de teclado.
- **Error surface:** `ServiceUnavailableScreen` usa tokens Danfy Dark (`bg-background`, `bg-card`, `border-border`, `text-foreground`, `text-muted-foreground`, acento `destructive` discreto no badge do ícone — nunca `state-expense`), ícone `CloudOff` com `aria-hidden="true"`, `role="alert"` no bloco de mensagem e `document.title` atualizado para `Danfy | Serviço indisponível`.
- **Mobile-first:** card centralizado `max-w-xl`, espaçamento confortável e botão com altura mínima `h-11` (`44px`).

## Casos de borda

- `503` sem header `Retry-After`: query usa fallback `5000 ms`; `ServiceUnavailableScreen` libera o botão `Tentar novamente` imediatamente.
- `503` com `Retry-After` inválido (`"0"`, `"-1"`, `"abc"`): ignorado por `parseRetryAfterSeconds` (retorna `null`), caindo no comportamento sem header.
- `503` com `Retry-After > 30`s: query não faz retry automático; UI mostra o erro imediatamente.
- `503` repetido em cliques sucessivos de `Tentar novamente` com o mesmo `Retry-After: 5`: o contador reinicia a cada nova tentativa fracassada (`attemptKey`).
- `503 SEFAZ_TEMPORARILY_UNAVAILABLE`, `AVATAR_UPLOAD_FAILED`, `EMAIL_VERIFICATION_STATE_UNAVAILABLE`, `PASSWORD_CHANGE_STATE_UNAVAILABLE`: mantêm suas copies próprias e não acionam `ServiceUnavailableScreen`.
- `500 INTERNAL_SERVER_ERROR`: mantém copy `"Serviço indisponível no momento"` e política de retry/backoff existente.

## Critérios de aceite

- WHEN qualquer tela recebe `503 DATABASE_UNAVAILABLE` THE SYSTEM SHALL exibir copy de indisponibilidade temporária em português sem detalhes técnicos (`503`, `DATABASE_UNAVAILABLE`, `message` do backend, "banco de dados" ou "PostgreSQL") e com ação de tentar novamente.
- WHEN uma query recebe `503` com `Retry-After: N` (`1 <= N <= 30`) THE SYSTEM SHALL executar no máximo 1 retentativa automática e SHALL aguardar pelo menos `N * 1000 ms` antes de repetir.
- WHEN uma query recebe `503` com `Retry-After > 30` THE SYSTEM SHALL não executar retentativa automática.
- WHEN uma mutation recebe `503 DATABASE_UNAVAILABLE` THE SYSTEM SHALL não repetir automaticamente e SHALL preservar o formulário aberto com os dados digitados.
- WHEN `GET /users/me` no boot da sessão ou `POST /auth/refresh` responde `503 DATABASE_UNAVAILABLE` THE SYSTEM SHALL não chamar `clearAuth()`/`logout()`, SHALL não redirecionar para `/sign-in`, SHALL preservar a URL atual e SHALL exibir `ServiceUnavailableScreen` com opção de tentar novamente.
- WHEN `GET /users/me` em `AuthCallbackPage` responde `503 DATABASE_UNAVAILABLE` THE SYSTEM SHALL exibir `ServiceUnavailableScreen` com opção de tentar novamente em vez de redirecionar para `/sign-in`.
- WHEN a API responde `500 INTERNAL_SERVER_ERROR` THE SYSTEM SHALL preservar integralmente a copy e o comportamento de retry atuais.
