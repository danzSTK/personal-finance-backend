---
area: auth
feature: cross-tab-session-refresh
type: spec-requirements
status: current
last_reviewed: 2026-12-10
related:
  - ./design.md
  - ./tasks.md
  - ./decisions.md
  - ../../../../auth/concepts/session-and-cookie-model.md
  - ../../../../auth/decisions/cross-tab-refresh-coordination.md
---

# Requisitos — refresh de sessão coordenado entre abas

Issue frontend: [danzSTK/personal-finance-frontend#18](https://github.com/danzSTK/personal-finance-frontend/issues/18). Issue backend relacionada: [danzSTK/personal-finance-backend#171](https://github.com/danzSTK/personal-finance-backend/issues/171).

## Objetivo e contexto

O `refreshToken` é um cookie HttpOnly compartilhado por todas as abas do mesmo navegador (ver [`DEC-AUTH-002`](../../../../auth/decisions/session-by-http-only-cookie.md)). O backend rotaciona o token a cada `POST /auth/refresh`. A issue backend #171 passará a tratar a reapresentação de um refresh token já rotacionado como `POTENTIAL_SESSION_HIJACKING`: responde `401` e **revoga todas as sessões do usuário**.

Hoje a serialização de refresh vive apenas dentro de uma aba (`isRefreshing` + fila em memória). Duas abas cujos access tokens expiram ao mesmo tempo disparam dois `POST /auth/refresh` com o **mesmo** refresh token; o segundo é um replay legítimo do ponto de vista do usuário, mas será lido como sequestro e causará logout global. Além disso, qualquer erro de refresh (rede, `5xx`, `429`) encerra a sessão em todas as abas.

Esta spec garante que haja **no máximo um `POST /auth/refresh` em voo entre todas as abas do navegador** e que apenas uma resposta `401` do próprio refresh seja tratada como fim de sessão.

## In Scope

- Mutex entre abas para `POST /auth/refresh` via Web Locks (`navigator.locks`).
- Verificação de "geração" para evitar refresh redundante quando outra aba já renovou a sessão depois que a requisição foi enviada.
- Notificação entre abas por `BroadcastChannel` (`session-refreshed` e `session-ended`).
- Falha terminal (logout + broadcast) somente quando o refresh responde HTTP `401`.
- Marcação `_retry = true` em toda requisição reexecutada após refresh.
- Migração do broadcast de logout de `localStorage` (`auth_logout`) para `BroadcastChannel`.
- Testes com `navigator.locks` e `BroadcastChannel` simulados.
- Atualização da documentação viva de `auth` e de `src/features/auth/AGENTS.md`.

## Out of Scope

- Qualquer mudança no backend (janela de tolerância para reuso de refresh token **não** foi solicitada; ver `DEC-001` em [decisions.md](./decisions.md)).
- Fallback por lease em `localStorage` quando `navigator.locks` não existe (`DEC-001`).
- Timeout de cliente no `POST /auth/refresh`.
- Coordenação entre navegadores ou dispositivos diferentes (cada um tem seu próprio cookie/sessão).
- Ordem de deploy frontend/backend (decisão do responsável pelo release; ressalva: o frontend deve ir antes ou junto do backend #171).
- Alterações em `useLogout`, troca de senha (`DEC-AUTH-011`) ou na hidratação via `GET /users/me`.

## Regras de negócio

- Refresh é uma operação de escrita sobre um cookie compartilhado: deve ser serializado globalmente, não por aba.
- O navegador confirma o `Set-Cookie` da resposta de refresh antes de entregar a resposta ao JavaScript; portanto, serializar as chamadas garante que a aba seguinte envie o token **novo**. A serialização por si só é suficiente para a correção; a verificação de geração é apenas otimização (refresh desnecessário é seguro, apenas custoso).
- Fim de sessão é decidido apenas pelo servidor: `401` na resposta de `POST /auth/refresh`.
- Quem reexecuta uma requisição após o refresh a marca com `_retry = true`, para que ela nunca dispare outro ciclo de refresh.

## Fluxos

### Principal — duas abas expiram juntas

1. Abas A e B enviam requisições protegidas; ambas recebem `401`.
2. A obtém o lock `danfy:auth:refresh`, executa `POST /auth/refresh`, avança sua geração e publica `session-refreshed` antes de liberar o lock.
3. B, que aguardava o lock, recebeu `session-refreshed` (geração mudou) e não executa novo refresh.
4. A e B reexecutam suas requisições originais com `_retry = true`.

### Alternativo — refresh retorna `401`

A executa `logout()`, que limpa o estado local e publica `session-ended`. As demais abas cancelam esperas de lock pendentes, limpam o estado e redirecionam para `/sign-in`. Nenhuma delas dispara novo refresh.

### Alternativo — refresh falha sem `401`

Erro de rede, `5xx`, `429` ou qualquer outro status: as requisições que aguardavam são rejeitadas com o erro, a sessão local é mantida e nada é publicado no canal. A próxima requisição `401` tentará um novo refresh.

### Alternativo — `navigator.locks` indisponível

Contextos não seguros (ex.: dev por HTTP em IP de LAN) não expõem `navigator.locks`. O frontend mantém single-flight por aba, sem mutex entre abas (`DEC-001`).

### Alternativo — logout explícito

`useLogout` e o sucesso terminal de troca de senha continuam limpando store e cache; `useAuthStore.logout()` publica `session-ended` para as outras abas.

## Estados e acessibilidade

Mudança sem UI nova. Para o usuário, o comportamento observável é: abas simultâneas continuam autenticadas após renovação; fim de sessão redireciona todas as abas para `/sign-in`. Falha transitória de refresh surfaça o erro da requisição original pelos mecanismos de erro existentes (`docs/architecture/api-error-handling.md`), sem derrubar a sessão.

## Casos de borda

- Aba sem `BroadcastChannel` (ex.: jsdom): coordenador funciona sem publicar/receber mensagens.
- Mesma aba entra novamente após `session-ended` (SPA sem reload): o refresh deve continuar funcionando; não existe flag permanente de "sessão encerrada".
- Aba já deslogada que falha o refresh (bootstrap em `/sign-in`): não anuncia `session-ended`, evitando laço de recargas entre abas (a limitação aceita: após um logout propagado, o bootstrap de cada aba redirecionada ainda envia um `POST /auth/refresh` sem cookie, que responde `401` simples, sem revogação nem broadcast).
- Aba ainda executando o bundle anterior ao deploy (sem lock) e respostas de refresh perdidas (fechar/recarregar/queda de rede no meio do refresh) permanecem como riscos residuais aceitos (`DEC-002`).

## Critérios de aceite

- WHEN duas ou mais abas recebem `401` simultaneamente THE SYSTEM SHALL emitir exatamente um `POST /auth/refresh` entre todas elas: a aba que encontra o lock de refresh ocupado por outra aba espera a liberação e reaproveita o resultado sem renovar, ainda que o `session-refreshed` não tenha chegado antes da concessão do lock.
- IF o lock já foi liberado mas o `session-refreshed` ainda não foi entregue THEN THE SYSTEM MAY executar um refresh extra, desde que serializado e com o cookie rotacionado (lacuna aceita, `DEC-008`).
- WHEN uma aba conclui um refresh THE SYSTEM SHALL publicar `session-refreshed` antes de liberar o lock, e as abas receptoras SHALL incrementar sua geração local.
- WHEN uma requisição foi enviada numa geração anterior à atual THE SYSTEM SHALL resolver o refresh sem chamar o backend e reexecutar a requisição.
- WHEN `POST /auth/refresh` responde `401` THE SYSTEM SHALL executar `logout()`, publicar `session-ended` (se a aba estava autenticada) e rejeitar as requisições pendentes, sem iniciar novos refreshes em nenhuma aba por causa desse encerramento.
- WHEN `POST /auth/refresh` falha por rede, `5xx`, `429` ou qualquer status diferente de `401` THE SYSTEM SHALL rejeitar as requisições pendentes com o erro, manter a sessão e NOT publicar `session-ended`.
- WHEN uma aba autenticada recebe `session-ended` THE SYSTEM SHALL abortar esperas de lock pendentes, limpar a sessão persistida e redirecionar para `/sign-in` (sem `clearAuth()`; ver `auth-error-contract-v2` `DEC-009`).
- WHEN uma aba recebe `session-ended` e depois autentica novamente sem recarregar THE SYSTEM SHALL permitir refresh normalmente.
- WHEN uma requisição é reexecutada após refresh (inclusive as que aguardavam outro refresh) THE SYSTEM SHALL marcá-la com `_retry = true`.
- IF `navigator.locks` não existe THEN THE SYSTEM SHALL usar single-flight por aba sem lease em `localStorage`.
- WHEN há apenas uma aba THE SYSTEM SHALL manter o comportamento atual: um único refresh compartilhado por todas as requisições `401` concorrentes, seguido de reexecução.
- WHEN `logout()` é chamado numa aba que NÃO estava autenticada (ex.: bootstrap em `/sign-in`: `GET /users/me` `401` → refresh `401` → `logout()`) THE SYSTEM SHALL limpar o estado local sem publicar `session-ended`.
- WHEN uma aba NÃO autenticada recebe `session-ended` THE SYSTEM SHALL ignorar a mensagem (sem recarregar nem redirecionar), preservando, por exemplo, um formulário de login parcialmente preenchido.
- A suíte de testes SHALL cobrir os critérios acima com `navigator.locks` e `BroadcastChannel` simulados.

## Validação em navegador real

Executada em Chromium com 3 abas, backend com a correção #171 e TTL do access token de 20 s:

| Cenário | Resultado |
| --- | --- |
| Recarga simultânea das 3 abas | 1 `POST /auth/refresh` (`201`) |
| Navegação simultânea nas 3 abas abertas | 1 refresh (`201`) após a regra de lock ocupado (`DEC-008`); antes dela, 2 refreshes serializados, ambos `201`, sem replay |
| Logout em uma aba | Todas as abas vão para `/sign-in`, sem laço de recargas |
| Falha de refresh (`401`) com 3 abas autenticadas | 1 refresh, todas as abas deslogadas, abas em espera não renovaram |
| Recarga total (Vite full reload) de todas as abas com refresh em voo | Backend detectou replay e revogou todas as sessões (`credential_version` incrementado): evidência do risco residual de resposta de refresh perdida (`DEC-002`) |
