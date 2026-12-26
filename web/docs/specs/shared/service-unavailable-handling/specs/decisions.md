---
area: shared
feature: service-unavailable-handling
type: spec-decisions
status: current
last_reviewed: 2026-12-17
related:
  - ./requirements.md
  - ./design.md
  - ./tasks.md
---

# Decisões — tratamento de `503 DATABASE_UNAVAILABLE` e indisponibilidade temporária da plataforma

## DEC-001 — Página dedicada 503 renderizada *in-place* apenas no boot e no callback (sem redirecionar para `/503`)

Status: accepted

Problem:
Quando `GET /users/me` falha com `503 DATABASE_UNAVAILABLE` durante o boot da aplicação ou no callback do Google, não existe shell autenticado carregado para exibir um alerta inline; porém redirecionar para uma rota `/503` descartaria o caminho e os filtros de URL que o usuário abriu (ex.: `/budgets?month=2026-12`) e faria F5 recarregar `/503` indefinidamente. Já dentro de telas carregadas (especialmente formulários), substituir a página inteira por uma tela 503 destruiria dados digitados pelo usuário.

Decision:
Adotar estratégia híbrida:
1. Renderizar `ServiceUnavailableScreen` *in-place* (sem alterar `location.pathname`/`search`) no boot de `AppRoutes` e no `GET /users/me` de `AuthCallbackPage` quando ocorrer `isPlatformServiceUnavailableError(error)`.
2. Manter erros `503` inline (`ApiErrorAlert` + preservação de formulário e navegação) em todas as telas já carregadas.

Consequences:
Preserva integralmente a URL original no boot (tanto clicar em "Tentar novamente" quanto dar F5 retomam o destino esperado) e protege dados digitados em formulários durante quedas transitórias do banco.

## DEC-002 — Distinguir indisponibilidade de plataforma de códigos `503` de subsistemas específicos

Status: accepted

Problem:
O backend também retorna HTTP `503` para falhas isoladas de subsistemas que não impedem o uso geral do Danfy (`SEFAZ_TEMPORARILY_UNAVAILABLE`, `AVATAR_UPLOAD_FAILED`, `EMAIL_VERIFICATION_STATE_UNAVAILABLE`, `PASSWORD_CHANGE_STATE_UNAVAILABLE`). Tratar qualquer status `503` como queda da plataforma sobrescreveria a copy específica desses recursos e poderia acionar a tela cheia indevidamente.

Decision:
Criar `isPlatformServiceUnavailableError(error)` verificando explicitamente `DATABASE_UNAVAILABLE`, `SERVICE_UNAVAILABLE` ou status `503` sem código de subsistema conhecido, mantendo inalterada a resolução de `SEFAZ_TEMPORARILY_UNAVAILABLE`, `AVATAR_UPLOAD_FAILED`, `EMAIL_VERIFICATION_STATE_UNAVAILABLE` e `PASSWORD_CHANGE_STATE_UNAVAILABLE`.

Consequences:
Cada subsistema preserva sua UX e copy própria, enquanto quedas do PostgreSQL ou do proxy (`503` genérico) recebem o tratamento dedicado de indisponibilidade da plataforma.

## DEC-003 — Política centralizada de retry de queries com teto de 1 retentativa e espera mínima `Retry-After`

Status: accepted

Problem:
O `QueryClient` padrão usa backoff de ~1s (menor que `Retry-After: 5`), e 11 queries de features sobrescrevem `retry: (failureCount) => failureCount < 2`. Sem centralização, uma queda curta do banco geraria 2 retentativas precipitadas antes da janela indicada pelo backend.

Decision:
Centralizar a decisão em `src/shared/errors/queryRetry.ts` (`shouldRetryApiQuery` e `getApiQueryRetryDelay`), aplicando `retryDelay` globalmente no `QueryProvider`, garantindo no máximo 1 retentativa automática em `503` com atraso `>= Retry-After * 1000 ms` (fallback `5000 ms`, sem auto-retry se `Retry-After > 30s`), `mutations.retry: false` explícito, e migrar os overrides das features para delegarem a `shouldRetryApiQuery(failureCount, error, 2)`.

Consequences:
Nenhuma query repete antes de `Retry-After` em `503`, `500 INTERNAL_SERVER_ERROR` mantém exatamente o comportamento anterior (incluindo `failureCount < 2` nas features) e mutations nunca repetem sozinhas.

## DEC-004 — Contagem regressiva curta baseada em `Retry-After` na `ServiceUnavailableScreen` sem expor detalhes técnicos

Status: accepted

Problem:
Expor o status `503`, `DATABASE_UNAVAILABLE` ou mensagens técnicas viola as regras de UX e segurança do produto; por outro lado, liberar cliques repetidos imediatos durante a janela de `Retry-After` gera tráfego desnecessário enquanto o banco se recupera.

Decision:
Exibir copy humana e neutra ("Serviço temporariamente indisponível" / "Não foi possível carregar o Danfy agora. Aguarde alguns instantes e tente novamente.") e, quando o header `Retry-After` estiver presente, desabilitar o botão de ação por essa janela curta (`Aguarde Xs`) antes de liberar `Tentar novamente`, reiniciando o contador via `attemptKey` se uma nova tentativa também retornar `503`.

Consequences:
Comunicação clara e sem vazamento de detalhes internos, aliada a proteção natural contra tempestade de cliques durante indisponibilidade transitória.

## DEC-005 — Composição full-canvas sem card e emblema concêntrico calmo na `ServiceUnavailableScreen`

Status: accepted

Problem:
A primeira versão da `ServiceUnavailableScreen` encapsulava toda a página dentro de um card com borda e sombra pesada (`bg-card border shadow-xl`) e utilizava um badge quadrado vermelho (`bg-destructive/15 text-destructive`). Em revisão visual real, o resultado ficou visualmente pesado, redundante com os demais cards da interface e visualmente agressivo para uma pausa transitória do serviço.

Decision:
Remover completamente o wrapper de card e renderizar o estado diretamente sobre o canvas Danfy Dark (`bg-app-bg`) com cabeçalho discreto da marca (`BrandLogo`), conteúdo centralizado com respiro generoso, emblema circular concêntrico com tokens semânticos (`border-app-border`, `bg-app-surface`, `bg-app-panel`) e ponto de status sutil em `bg-state-warning`, botão primário com `numeric` (`tabular-nums`) e altura reservada para o texto de contagem regressiva evitando salto de layout.

Consequences:
A tela de indisponibilidade ganha identidade editorial limpa alinhada ao Apple HIG e ao Danfy Dark, quebra a fadiga visual de cards em estados de página inteira e mantém todos os requisitos de acessibilidade, `Retry-After` e ocultação de detalhes técnicos.

## DEC-006 — Tratar falta de resposta, `429` e `5xx` como indisponibilidade no boot

Status: accepted

Problem:
A primeira versão cobria só `503`. Com a API fora do ar ou reiniciando em um deploy, o navegador não recebe resposta com CORS e o Axios reporta erro de rede; o boot chamava `clearAuth()` e mostrava o login, como se a sessão tivesse acabado. O mesmo valia para `500`, `502` e `429`.

Decision:
`isPlatformServiceUnavailableError` passa a cobrir falta de resposta, `429` e `5xx`, mantendo de fora os códigos de subsistemas da DEC-002. No boot, na revalidação e no callback do Google, só as demais respostas, como `401`, encerram a sessão. Substitui o item de "Out of Scope" que mantinha `500` e `429` como estavam nesses três pontos.

Consequences:
Quem abre o Danfy com a API fora do ar vê a tela de indisponibilidade na URL que pediu e continua conectado quando o serviço volta. Quem não tem sessão também vê essa tela, em vez de um login que não funcionaria. Retentativas de queries e erros em telas já carregadas não mudam.
