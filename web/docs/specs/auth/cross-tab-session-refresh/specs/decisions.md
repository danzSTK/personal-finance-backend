---
area: auth
feature: cross-tab-session-refresh
type: spec-decisions
status: current
last_reviewed: 2026-12-10
related:
  - ./requirements.md
  - ./design.md
  - ./tasks.md
  - ../../../../auth/decisions/cross-tab-refresh-coordination.md
---

# Decisões — refresh de sessão coordenado entre abas

## DEC-001 — Mutex entre abas por Web Locks, sem fallback por `localStorage`

Status: accepted

Problem:
O refresh token (cookie HttpOnly) é compartilhado por todas as abas e o backend (#171) tratará replay de token rotacionado como sequestro de sessão com revogação global. É preciso garantir no máximo um `POST /auth/refresh` em voo entre abas. A issue danzSTK/personal-finance-frontend#18 sugeria, para navegadores sem Web Locks, um lock com expiração em `localStorage`.

Decision:
Serializar o refresh com `navigator.locks.request(AUTH_TAB_SYNC.refreshLockName, { signal }, cb)`. Quando `navigator.locks` não existe (somente contextos não seguros, como dev por HTTP em IP de LAN), manter o single-flight por aba atual, sem lease em `localStorage`.

Alternativas descartadas:

- **Lease/lock em `localStorage`:** a escrita e a verificação não são atômicas, e o Chrome sincroniza `localStorage` entre processos de renderização de forma assíncrona; duas abas podem ver o lease livre ao mesmo tempo. Daria falsa sensação de segurança.
- **Eleição de líder por `BroadcastChannel`:** exige protocolo de eleição/heartbeat, tem condições de corrida e não tolera bem abas congeladas ou descarregadas.
- **`SharedWorker`:** suporte e ciclo de vida inconsistentes, e a requisição precisaria sair do worker para manter cookies e CORS iguais.
- **Janela de tolerância de reuso no backend:** não foi solicitada; o backend #171 permanece como está (ver `DEC-002`).

Consequences:
Correção garantida em contextos seguros pelo navegador. Em contextos não seguros a proteção entre abas não existe (cenário de desenvolvimento). A serialização basta para correção porque o navegador confirma o `Set-Cookie` antes de entregar a resposta ao JS.

## DEC-002 — Riscos residuais aceitos

Status: accepted

Problem:
Mesmo com lock entre abas, existem cenários que o frontend não consegue eliminar.

Decision:
Aceitar explicitamente:

1. **Abas com o bundle anterior ao deploy:** não conhecem o lock e continuam refrescando de forma independente; também só escutam `auth_logout` e não recebem `session-ended` de uma aba nova até recarregar.
2. **Resposta de refresh perdida:** recarregar/fechar a aba ou queda de rede no meio do refresh pode deixar o servidor com o token rotacionado e o navegador com o token antigo; o refresh seguinte é replay e revoga todas as sessões.

O `POST /auth/refresh` permanece **sem timeout de cliente** para não criar artificialmente o segundo caso. O backend #171 permanece como está: nenhuma janela de tolerância de reuso foi solicitada.

Consequences:
Janela de risco limitada ao rollout (aba antiga) e a falhas de infraestrutura/usuário durante um refresh. Mitigação de rollout: publicar o frontend antes ou junto do backend #171 (ordem final de deploy é do responsável pelo release). Se o risco se mostrar relevante em produção, a mitigação correta seria uma janela de tolerância de reuso no backend (como o *reuse interval* do Auth0 ou o *grace period* do Okta), fora do escopo desta spec.

Evidência de validação: em Chromium real com 3 abas e backend #171, uma recarga completa (Vite full reload) de todas as abas com um refresh em voo fez o backend detectar replay e revogar todas as sessões (`credential_version` incrementado). É o mesmo efeito que um F5 ou o fechamento de uma aba no meio de um refresh pode causar com outras abas abertas. Nota de desenvolvimento: editar código da API de auth em dev dispara recargas completas que podem provocar isso.

## DEC-003 — Logout entre abas por `BroadcastChannel`

Status: accepted

Problem:
O broadcast por `localStorage` (`auth_logout` gravado e removido, ouvido via evento `storage`) usava um efeito colateral de armazenamento como mensageria, não carregava tipo de mensagem e não comportava o novo sinal `session-refreshed`.

Decision:
Substituir por `BroadcastChannel` `danfy:auth` com mensagens tipadas (`session-refreshed`, `session-ended`), em corte limpo: sem listener `storage` nem chave `auth_logout`. Quando `BroadcastChannel` não existe (ex.: jsdom), o canal é `null` e as operações viram no-op.

Alternativas descartadas:

- **Manter `auth_logout` e adicionar um segundo canal:** duas mecânicas para o mesmo propósito.
- **Evento `storage` para `session-refreshed`:** herda a assincronia e a falta de garantias de entrega do `localStorage`.

Consequences:
Uma única infraestrutura de mensageria entre abas, tipada e validada por `parseAuthTabMessage`. `BroadcastChannel` não entrega mensagens ao emissor, então a aba que emite já trata seu próprio estado localmente. Navegadores sem `BroadcastChannel` não propagam logout entre abas (aceitável: suporte é universal nos navegadores-alvo).

## DEC-004 — Falha terminal somente com `401` no refresh

Status: accepted

Problem:
Qualquer erro do refresh (rede, `5xx`, `429`) encerrava a sessão em todas as abas, ainda que o servidor não tivesse invalidado nada.

Decision:
Logout + broadcast apenas quando o `POST /auth/refresh` responde HTTP `401`. Outros erros rejeitam as requisições pendentes com o erro e preservam a sessão, sem broadcast.

Consequences:
Quedas transitórias não deslogam o usuário. Uma sessão realmente inválida continua sendo encerrada na primeira resposta `401` do refresh. O próximo `401` de requisição protegida tenta renovar de novo.

## DEC-005 — `_retry = true` em toda requisição reexecutada

Status: accepted

Problem:
Requisições que aguardavam um refresh em andamento eram reexecutadas sem `_retry`, podendo disparar outro refresh se voltassem a receber `401`.

Decision:
Toda reexecução pós-refresh, inclusive de seguidores, carrega `_retry = true`.

Consequences:
No máximo um ciclo de refresh por requisição original; elimina laços de refresh.

## DEC-006 — Geração em memória como otimização, não como garantia

Status: accepted

Problem:
Dentro do lock, a aba precisa saber se outra aba já renovou desde que a requisição foi enviada, para evitar refresh redundante.

Decision:
Contador de geração em memória por aba, avançado pelo refresh local e por `session-refreshed`, com cada requisição carimbada com o valor do envio. O lock garante a correção; o contador só economiza chamadas.

Consequences:
Se o aviso `session-refreshed` chegar depois da concessão do lock, ocorre um refresh extra com o token novo, o que é uma troca legítima e segura.

Alternativas descartadas:

- **Repetir a requisição original antes de renovar:** uma requisição extra em toda renovação, inclusive com uma aba só, mudando o comportamento atual.
- **Contador em `localStorage`:** mesma falta de garantia de visibilidade entre processos.
- **Contador em IndexedDB:** visibilidade garantida, mas complexidade desproporcional para evitar um refresh que já é seguro.

## DEC-007 — Coordenador como fábrica com dependências injetadas

Status: accepted

Problem:
O estado do interceptor era um singleton de módulo e não permitia simular várias abas no mesmo processo de teste.

Decision:
`createSessionRefreshCoordinator({ locks, channel, performRefresh })`; `auth.api.ts` cria a instância real com `navigator.locks` (ou `null`) e `authTabChannel`.

Consequences:
Os testes criam várias instâncias com lock, canal e `performRefresh` simulados, representando abas distintas.

## DEC-008 — Lock ocupado indica refresh recente (`ifAvailable`), sem depender da ordem do `BroadcastChannel`

Status: accepted

Problem:
Validação em navegador real (Chromium) mostrou que o Web Lock pode ser concedido a uma aba em espera **antes** de ela receber o `session-refreshed` do `BroadcastChannel`. Com apenas a checagem de geração dentro do lock (`DEC-006`), a aba em espera via a geração ainda desatualizada e executava um segundo refresh. Era seguro (serializado, com o cookie novo, sem replay), mas desnecessário e contrário ao critério "um único refresh entre abas".

Decision:
No caminho com `navigator.locks`, a aba primeiro chama `locks.request(AUTH_TAB_SYNC.refreshLockName, { ifAvailable: true }, cb)`:

- **Lock livre:** reavalia a geração dentro do lock e renova somente se ela não mudou (comportamento anterior).
- **Lock ocupado por outra aba (`cb` recebe `null`):** a outra aba está renovando agora, ou seja, há um refresh mais novo que a requisição que falhou. A aba espera a liberação com `locks.request(AUTH_TAB_SYNC.refreshLockName, { signal }, noop)` (continua abortável por `session-ended`) e reaproveita o resultado **sem renovar** e **sem incrementar a geração local**; quem a incrementa é o `session-refreshed` recebido.

Alternativas descartadas:

- **Confiar na ordem do `BroadcastChannel`:** não há garantia de ordem entre a mensagem do canal e a concessão do Web Lock; foi exatamente o que a validação refutou.
- **Marcador em `localStorage`:** a visibilidade entre processos de renderização é assíncrona no Chrome (mesma objeção de `DEC-001`), e o marcador reintroduziria uma mecânica que já descartamos.
- **Sondar a requisição original dentro do lock:** uma requisição extra em toda renovação, inclusive em cenário de uma única aba, mudando o comportamento atual.

Consequences:
Na disputa simultânea de duas ou mais abas, apenas uma renova. Resta uma lacuna aceita: se o lock já foi liberado e o `session-refreshed` ainda não foi entregue, a aba vê lock livre e geração inalterada e faz **um** refresh extra serializado, que usa o cookie novo e portanto não é replay. A correção continua dependendo apenas da serialização; a regra de lock ocupado e a geração são otimizações. Os testes do coordenador precisam de um `locks` simulado que suporte `ifAvailable` (callback com `null` quando ocupado).

## DEC-009 — `session-ended` só é anunciado e aplicado por abas autenticadas

Status: accepted

Problem:
Em validação com Chromium, uma aba já deslogada (ex.: bootstrap em `/sign-in`: `GET /users/me` `401` → refresh `401` → `logout()`) também publicava `session-ended`. As demais abas o recebiam, recarregavam em `/sign-in`, refaziam o bootstrap, falhavam o refresh e publicavam de volta: um laço de recargas entre abas, interrompido apenas pelo throttle do refresh no backend (5/min, `429`). O problema já existia com o evento `storage` de `auth_logout`.

Decision:
- `logout()` captura `get().isAuthenticated` antes de limpar e só publica `session-ended` quando a aba **estava autenticada**.
- O receptor de `session-ended` ignora a mensagem quando a aba **não** está autenticada (sem recarregar nem redirecionar), preservando, por exemplo, um formulário de login parcialmente preenchido.

Consequences:
Fim do laço de recargas. Limitação aceita: após um logout propagado, o bootstrap de cada aba redirecionada ainda envia um `POST /auth/refresh` sem cookie, que responde `401` simples, sem revogação e sem broadcast (porque a aba já está deslogada).
