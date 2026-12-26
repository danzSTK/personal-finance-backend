# Backend CI — Design

## Arquitetura

A CI fica em um workflow separado do CD. O arquivo `.github/workflows/backend-ci.yml` contem:

0. `changes` (`Detect changes`): decide as categorias `api`, `relay` e `web` pelos arquivos alterados.
1. `quality`: formatacao, lint, typecheck e build (`api`).
1b. `sefaz-relay-quality`: qualidade e testes do micro-servico (`relay`).
1c. `web-quality`: lint, testes em execucao unica e build do frontend, com `working-directory: web`, cache em `web/package-lock.json` e timeout de 15 minutos (`web`).
2. `tests`: testes unitarios com cobertura e teste E2E (`api`).
3. `integration`: testes com PostgreSQL, Redis e Toxiproxy gerenciados por Testcontainers (`api`).
4. `container-smoke`: validacao do Compose, build da imagem, migrations e startup real de API e worker (`api`).
5. `workflow-security`: testes e ShellCheck dos scripts da CI e auditoria `zizmor` (sempre).
6. `ci` (`CI`): agregador; `if: always()`, depende de todos e reporta o resultado final.

O workflow `.github/workflows/pr-title.yml` (`PR title`) valida o titulo da PR separadamente.

## Runner E Dependencias

- Runner: `ubuntu-24.04`, necessario para Docker/Testcontainers.
- Runtime da aplicacao: Node.js 24.
- Instalacao deterministica: `npm ci` com `api/package-lock.json`.
- Cache: downloads do npm configurados por `actions/setup-node`.
- Diretorio de execucao dos comandos: `api/`; `sefaz-relay/` e `web/` nos jobs proprios, cada um com o lockfile da pasta.

Cada job instala suas proprias dependencias. Isso repete `npm ci`, mas preserva isolamento e permite paralelismo.

## Fluxo

```text
pull_request | push | workflow_dispatch
                    |
                 changes
                    |
   +--------+-------+-------+-------+-------------+-------------------+
   |        |       |       |       |             |                   |
quality  sefaz-   web-    tests  integration  container-smoke   workflow-security
         relay-   quality                                       (sem needs)
         quality
   |        |       |       |       |             |                   |
   +--------+-------+-------+-------+-------------+-------------------+
                    |
                   ci
```

Os jobs de verificacao dependem apenas de `changes`, portanto uma falha nao impede as demais validacoes de produzirem resultado. `workflow-security` nao tem `needs` e sempre roda.

## Seguranca

- `permissions.contents` permanece como `read`.
- A CI nao recebe secrets e pode executar codigo de pull requests.
- Build/publicacao de imagem e deploy ficarao em workflow separado com permissoes e gatilhos proprios.
- Actions oficiais sao usadas para checkout e configuracao do Node.js.

## Cobertura

`npm run test:cov` gera o relatorio e mostra o resumo nos logs. Nesta fase nao existe `coverageThreshold`; os alvos por camada devem ser definidos em trabalho posterior, sem aplicar 90% como limite global indiscriminado.

O job `tests` declara valores ficticios para as variaveis obrigatorias do `ConfigModule`. Isso e necessario porque a coleta de cobertura analisa arquivos fora do caminho executado pelas suites e aciona a validacao Joi. Os valores existem somente no runner, nao sao secrets e mantem provedores externos desabilitados.

## Testes De Integracao

O script `test:integration` executa build e Jest em modo sequencial. Testcontainers controla imagens, portas e limpeza de PostgreSQL, Redis e Toxiproxy; nao sao declarados `services` duplicados no GitHub Actions.

## Smoke Test De Containers

O job `container-smoke` usa o `api/Dockerfile` e o `docker-compose.yml` de producao para API, worker, Redis de cache e Redis de BullMQ. O Compose base referencia somente a imagem publicada, portanto o overlay exclusivo da CI restaura a configuracao de build e usa uma tag descartavel. Como o PostgreSQL de producao e externo, o overlay tambem adiciona um PostgreSQL descartavel somente para o smoke test. O `docker-compose.dev.yml`, exclusivo do desenvolvimento local, e validado pelo Compose, mas nao participa do smoke test.

O fluxo valida o Compose, constroi a imagem, aguarda as dependencias, executa migrations pela imagem, inicia API e worker e verifica:

- health check de liveness da API dentro do container;
- endpoint de readiness da API contra PostgreSQL e Redis;
- comando `health:worker` contra PostgreSQL, cache Redis, BullMQ Redis e heartbeat.

O overlay exclusivo da CI remove nomes fixos, remove publicacoes desnecessarias das dependencias, publica a API em porta efemera e conecta API e worker ao PostgreSQL descartavel. O nome do projeto Compose inclui a execucao do GitHub para isolar recursos. Em falha, status e logs sao impressos; o cleanup com volumes e orfaos executa sempre.

## Deteccao De Mudancas

O workflow nao usa `paths`. `.github/scripts/detect-changes.sh` recebe `EVENT_NAME`, `BASE_SHA` e `HEAD_SHA` e escreve `api=`, `relay=` e `web=` em `GITHUB_OUTPUT`:

- base: merge base com `base.sha` em PR; `before..after` em push; qualquer outro caso, `before` zerado ou desconhecido e falha do git resultam em todas as categorias `true`;
- `git diff --name-only --no-renames -z` lista origem e destino de renomeacoes e remocoes;
- regras em ordem (primeira que casa vence): `*.md` nenhuma; `.github/{workflows,scripts,compose,actions}/*` e `.github/dependabot.yml` todas; `api/.agents/*`, `api/.claude/*`, `web/.agents/*`, `web/.claude/*`, `web/.mcp.json` e `web/docs/*` nenhuma; `api/*` api; `sefaz-relay/*` relay; `web/*` web; `docker-compose*.yml`, `.env.exemple`, `.trivyignore` api; qualquer outro caminho nenhuma;
- uma pasta nova entra em `CATEGORIES` e `RULES` do script, no `if:` dos seus jobs, em `needs` do `ci` e em `JOB_CATEGORIES` de `aggregate-ci.sh`.

Dependencias fora de `api/`, `sefaz-relay/` e `web/`: o smoke test usa `docker-compose.yml`, `docker-compose.dev.yml`, `.env.exemple` e `.github/compose/*`; o Trivy da CI nao usa `.trivyignore` hoje. Todos estao nas regras.

## Check Agregado `CI`

`.github/scripts/aggregate-ci.sh` recebe `toJSON(needs)` por `NEEDS_JSON` (nunca interpolado em `run:`) e avalia com `jq`: `changes` deve ser `success`; `failure` e `cancelled` reprovam; `skipped` so passa se a categoria do job estiver `false`; job conhecido ausente de `needs`, categoria sem saida e job nao mapeado contam como obrigatorios. O job faz sparse checkout de `.github/scripts` apenas para obter o script.

## PR Title

`.github/scripts/check-pr-title.sh` recebe o titulo por `PR_TITLE` e a lista de arquivos (`gh api --paginate .../pulls/N/files`) por arquivo. O workflow usa `pull_request` (nao `pull_request_target`), `contents: read`, `pull-requests: read` e grupo de concorrencia proprio com cancelamento. Regras: formato `<tipo>(<escopo>)!?: <descricao>`; `feat`/`fix`/`perf` exigem arquivo de produto e escopo de produto; `docs`/`test`/`ci`/`style` com produto e `!` apenas avisam. Arquivos de `web/` que nao sao produto: `web/docs/*`, instrucoes e skills de agentes, `web/.mcp.json`, `web/.env.example` e `web/src/tests/*` (setup de testes); o resto de `web/` e produto. Todo texto vindo do titulo e neutralizado (controle e `::`) antes de ser impresso. O efeito impresso e `patch` (`fix`, `perf`, `revert`), `minor` (`feat`, e `!` em `0.x`) ou `nenhuma versao`.

## Concorrencia

O grupo `<workflow>-<ref>` separa PR (`refs/pull/N/merge`) de push (`refs/heads/develop`): um nao cancela o outro. Em pushes sucessivos para a mesma branch a execucao antiga e cancelada; como `changes` compara `before..after`, a execucao mais nova nao reexamina commits do push cancelado. Os PRs ja passaram pelo `CI` antes do merge, entao o risco e aceito.

## Impactos

- Banco de dados: nenhum.
- Migrations: nenhuma.
- API/contratos HTTP: nenhum.
- Codigo de producao: nenhum; o Compose recebe health check operacional da API.
- Documentacao: exemplo didatico, `docs/platform/ci-cd/continuous-integration.md` e especificacao desta fase.
