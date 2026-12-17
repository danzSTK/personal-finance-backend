---
area: auth
type: decision
status: current
last_reviewed: 2026-12-10
decision-id: DEC-AUTH-014
decision-status: accepted
supersedes: ./cookie-lifecycle-and-local-sync.md
related:
  - ../README.md
  - ../concepts/session-and-cookie-model.md
  - ../flows/session-lifecycle.md
  - ./cookie-lifecycle-and-local-sync.md
  - ./session-by-http-only-cookie.md
  - ../../specs/auth/cross-tab-session-refresh/specs/decisions.md
---

# DEC-AUTH-014: Refresh coordenado entre abas e falha terminal apenas com `401`

> Substitui parcialmente [`DEC-AUTH-007`](./cookie-lifecycle-and-local-sync.md): a parte de sincronização entre abas (`auth_logout`) e a regra "toda falha de refresh é terminal". O restante de `DEC-AUTH-007` (client Axios central, logout HTTP com limpeza em `onSettled`, change-password sem logout HTTP) permanece vigente.

## Problema

O `refreshToken` é um cookie HttpOnly compartilhado por todas as abas do navegador e o backend o rotaciona a cada `POST /auth/refresh`. A issue backend [#171](https://github.com/danzSTK/personal-finance-backend/issues/171) passa a tratar a reapresentação de um token já rotacionado como sequestro de sessão (`401` + revogação de todas as sessões do usuário). A serialização anterior (`isRefreshing` + fila em memória) valia apenas dentro de uma aba: duas abas com access token expirado enviavam o mesmo refresh token e causavam logout global. Além disso, qualquer erro do refresh (rede, `5xx`, `429`) encerrava a sessão em todas as abas via `localStorage` (`auth_logout`).

## Decisão

1. **Mutex entre abas por Web Locks:** o refresh roda em `navigator.locks.request(AUTH_TAB_SYNC.refreshLockName, …)` (`danfy:auth:refresh`). Como o navegador confirma o `Set-Cookie` antes de entregar a resposta ao JavaScript, a próxima aba a obter o lock envia o token novo. Sem `navigator.locks` (contextos não seguros), mantém-se o single-flight por aba, **sem** lease em `localStorage` (não atômico e sincronizado de forma assíncrona entre processos no Chrome: falsa segurança).
2. **Lock ocupado indica refresh recente; geração como otimização complementar:** a aba tenta primeiro `locks.request(…, { ifAvailable: true }, …)`. Com o lock livre, reavalia a geração (carimbada em cada requisição) e renova só se ela não mudou. Com o lock **ocupado por outra aba**, essa aba está renovando agora (refresh mais novo que a requisição que falhou): espera a liberação (abortável por `session-ended`) e reaproveita o resultado sem renovar e sem incrementar a geração local. A regra existe porque, em validação com Chromium, o lock pode ser concedido a quem espera antes de ele receber o `session-refreshed`, tornando a geração sozinha insuficiente. A correção depende apenas da serialização.
3. **`BroadcastChannel` `danfy:auth`:** mensagens tipadas `session-refreshed` (avança a geração das demais abas, publicada antes de liberar o lock) e `session-ended` (aborta esperas de lock pendentes; o store da aba autenticada limpa a sessão persistida com `persist.clearStorage()`, sem `clearAuth()`, e redireciona para `/sign-in` por `window.location.href`; ver [`DEC-AUTH-015`](./sign-in-notice-and-security-session-end.md)). `logout()` só publica `session-ended` quando a aba estava autenticada, e uma aba não autenticada ignora a mensagem recebida: sem isso o bootstrap em `/sign-in` (refresh `401` → `logout()`) gerava um laço de recargas entre abas. Substitui o broadcast por `localStorage` (`auth_logout`) em corte limpo. Não existe flag permanente de "sessão encerrada".
4. **Falha terminal somente com `401` no refresh:** apenas HTTP `401` em `POST /auth/refresh` executa `logout()` e publica `session-ended`. Rede, `5xx`, `429` e demais erros rejeitam as requisições pendentes e mantêm a sessão, sem broadcast.
5. **`_retry = true` em toda reexecução**, inclusive das requisições que aguardaram a promessa de refresh compartilhada.
6. **Sem timeout de cliente** em `POST /auth/refresh`: abortar uma chamada cujo servidor já rotacionou deixaria o navegador com o token antigo.

Alternativas descartadas: lease em `localStorage`, eleição de líder por `BroadcastChannel`, `SharedWorker`, janela de tolerância de reuso no backend (não solicitada), confiar na ordem de entrega do `BroadcastChannel` em relação ao lock (refutado em validação com Chromium), marcador em `localStorage` (visibilidade assíncrona entre processos) e sondar a requisição original dentro do lock (uma requisição extra por `401`). Detalhes em [`decisions.md` da spec](../../specs/auth/cross-tab-session-refresh/specs/decisions.md).

## Consequência

- No máximo um `POST /auth/refresh` em voo entre todas as abas em contextos seguros; nenhum replay de token rotacionado vindo de abas coordenadas. Lacuna aceita: se o lock já foi liberado e o `session-refreshed` ainda não chegou, uma aba pode fazer um refresh extra, serializado e com o cookie novo (não é replay).
- Quedas transitórias de rede ou do backend não derrubam mais a sessão; só um `401` do refresh a encerra.
- **Riscos residuais aceitos:** abas executando o bundle anterior ao deploy (sem lock) e respostas de refresh perdidas (recarregar/fechar a aba ou queda de rede durante o refresh deixam o navegador com o token antigo, e o próximo refresh vira replay e revoga todas as sessões). O frontend deve ser publicado antes ou junto da issue backend #171; a ordem final de deploy é decisão do responsável pelo release.
- **Evidência do risco de resposta perdida:** na validação, um Vite full reload de todas as abas com um refresh em voo fez o backend detectar replay e revogar todas as sessões (`credential_version` incrementado); o mesmo pode ocorrer com F5 ou fechamento de uma aba no meio de um refresh com outras abas abertas. Em desenvolvimento, editar código da API de auth dispara recargas completas que podem provocar isso.
- Em contextos não seguros (ex.: desenvolvimento via HTTP em IP de LAN) não há exclusão mútua entre abas.
- Navegadores sem `BroadcastChannel` não propagam logout entre abas.
- Validado em Chromium real (3 abas, backend #171, access TTL de 20 s): recarga ou navegação simultânea nas 3 abas gera 1 refresh; logout em uma aba leva todas a `/sign-in` sem laço; `401` no refresh com 3 abas autenticadas gera 1 refresh e desloga todas sem as abas em espera renovarem. Após um logout propagado, o bootstrap de cada aba redirecionada ainda envia um `POST /auth/refresh` sem cookie (`401` simples, sem revogação nem broadcast).
- Consumidores continuam usando apenas o client `api` compartilhado; nenhum fluxo de feature chama `POST /auth/refresh` diretamente.
