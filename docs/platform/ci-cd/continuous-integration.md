---
area: platform
type: operations
status: current
last_reviewed: 2026-12-23
related:
  - ../../specs/platform/repository-unification/specs/design.md
  - ../specs/platform/backend-ci/specs/requirements.md
  - ../specs/platform/backend-ci/specs/design.md
  - ./continuous-delivery.md
  - ../standards/commits-and-versioning.md
  - ../commands.md
  - ../../fiscal-notes/reference/sefaz-relay-contract-and-operations.md
---

# Integração contínua

A CI valida o backend (`api/`), o relay (`sefaz-relay/`) e o frontend (`web/`): código, testes e o artefato implantável do backend, sem publicar imagens nem acessar produção. Sua fonte executável é `.github/workflows/backend-ci.yml`.

## Quando executa

O workflow `Backend CI` roda:

- em todo pull request destinado a `develop` ou `main`;
- em todo push para `develop` ou `main`;
- manualmente por `workflow_dispatch`.

O workflow não usa filtro `paths`. Ele sempre inicia, e o job `Detect changes` decide quais jobs executam pelos arquivos alterados. Assim o check agregado `CI` sempre reporta e pode ser exigido nas rulesets sem travar PRs somente de documentação. Uma execução mais nova da mesma referência cancela a anterior. O grupo de concorrência é `<workflow>-<ref>`: PRs (`refs/pull/N/merge`) e pushes (`refs/heads/develop`) têm grupos distintos e não se cancelam entre si.

Pull requests criadas pelo Dependabot seguem a mesma pipeline. Isso cobre atualizações npm em `api/`, `sefaz-relay/` e `web/`, imagens no Dockerfile ou Compose e qualquer Action usada em `.github/workflows/*.yml`. A rotina de triagem está em [Atualizações de dependências](./dependency-updates.md).

## Fluxo

```text
pull request | push | execução manual
                    |
             Detect changes  (outputs: api, relay, web)
                    |
   +---------+---------+---------+-----------+-------------+-------------------+
   |         |         |         |           |             |                   |
Quality   SEFAZ     Web       Unit + E2E  Integration  Container smoke   Workflow security
(api)     Relay     quality   (api)       (api)        (api)             (sempre)
          quality   (web)
          (relay)
   |         |         |         |           |             |                   |
   +---------+---------+---------+-----------+-------------+-------------------+
                    |
                   CI  (sempre reporta; agrega o resultado)
```

Os jobs de verificação são independentes entre si: uma falha não esconde o resultado das outras categorias. Só `Detect changes` precede os demais, e `CI` fecha o fluxo.

## O que dispara cada categoria

`.github/scripts/detect-changes.sh` compara os arquivos alterados e publica `api`, `relay` e `web` (`true` ou `false`):

| Arquivo alterado | Categorias |
| --- | --- |
| `*.md` (em qualquer pasta, inclusive `api/` e `web/`) | nenhuma |
| `.github/workflows/**`, `.github/scripts/**`, `.github/compose/**`, `.github/actions/**`, `.github/dependabot.yml` | `api`, `relay` e `web` |
| `api/.agents/**`, `api/.claude/**`, `web/.agents/**`, `web/.claude/**`, `web/.mcp.json`, `web/docs/**` | nenhuma |
| `api/**` | `api` |
| `sefaz-relay/**` | `relay` |
| `web/**` | `web` |
| `docker-compose*.yml`, `.env.exemple`, `.trivyignore` | `api` |
| qualquer outro caminho (`docs/`, `.agents/`, `LICENSE`, `release-please-config.json`, `.release-please-manifest.json`, `scripts/`, `sql/`) | nenhuma |

A base da comparação é o merge base com `base.sha` em pull requests e `before..after` em pushes. Renomeações contam origem e destino, e remoções contam. **Fail-safe:** em `workflow_dispatch`, `before` zerado ou ausente, commit desconhecido (por exemplo após force push) ou qualquer falha do git, todas as categorias ficam `true`.

Jobs que dependem de caminhos fora de `api/`, `sefaz-relay/` e `web/`: o smoke test lê `docker-compose.yml`, `docker-compose.dev.yml`, `.env.exemple` e `.github/compose/*`, e o Trivy lê `.trivyignore` (só exceções temporárias, com motivo e validade `exp:`). Todos estão na tabela acima.

## O check `CI`

O job `ci` (nome `CI`) roda com `if: always()` depois de todos os outros e é o **único check de status exigido** nas rulesets de `develop` e `main`, junto de `PR title`. Ele avalia `toJSON(needs)` com `.github/scripts/aggregate-ci.sh` e reprova quando:

- `Detect changes` não terminou com sucesso;
- algum job terminou em `failure` ou `cancelled`;
- um job foi pulado (`skipped`) embora a categoria dele esteja `true`.

Um job pulado porque a categoria não mudou conta como sucesso. `Workflow security` não tem categoria: sempre roda e é sempre obrigatório. O script imprime uma linha por job com o resultado e a categoria.

Os nomes dos jobs de verificação (`Quality`, `SEFAZ Relay quality`, `Web quality`, `Unit and E2E tests`, `Integration tests`, `Container smoke test`, `Workflow security`) não mudam: eles ainda aparecem como checks e, enquanto estiverem listados como obrigatórios na `main`, um job pulado por `if:` conta como sucesso para a ruleset. Ao ativar `CI` como único check, remova os individuais das rulesets.

### Checks exigidos nas rulesets

Em `develop` e `main`, configure como *required status checks* exatamente estes dois, ambos com origem no GitHub Actions:

| Check | Workflow |
| --- | --- |
| `CI` | `Backend CI` |
| `PR title` | `PR title` |

### Sincronia da `develop` depois da release

Depois de cada release, `develop` avança por push fast-forward até o commit de `main`. As rulesets só aceitam esse push se o commit já tiver `CI` e `PR title` aprovados. Por isso os dois workflows também rodam em push para `main`, onde `PR title` apenas reporta sucesso. Espere os dois terminarem antes de sincronizar:

```bash
git fetch origin && git push origin origin/main:develop
```

## PR title

O workflow `PR title` (`.github/workflows/pr-title.yml`, job `PR title`) roda em `pull_request` (`opened`, `edited`, `reopened`, `synchronize`) para `develop` e `main`, com `contents: read` e `pull-requests: read`. Não usa `pull_request_target`: roda sem secrets e com token somente de leitura. O script `.github/scripts/check-pr-title.sh` vem do checkout da própria PR, o que é aceito neste repositório de contribuidores confiáveis.

O merge em `develop` é squash, então o título vira o commit que o Release Please lê para calcular a versão do produto ([Tipo da mudança e versão](../standards/commits-and-versioning.md)). O check:

- exige `<tipo>(<escopo opcional>)!?: <descrição>`, com tipo em `feat fix perf revert refactor docs test build ci chore style`, escopo `[a-z0-9][a-z0-9-]*` (vários separados por vírgula ou barra) e descrição sem ponto final;
- reprova `feat`, `fix` e `perf` quando nenhum arquivo alterado é do produto. Não são do produto: `*.md`, `docs/**`, `.github/**`, `.agents/**`, `.claude/**`, `api/.agents/**`, `api/.claude/**`, `web/docs/**`, `web/.agents/**`, `web/.claude/**`, `web/.mcp.json`, `web/.env.example`, `.trivyignore`, `.env.exemple`, `docker-compose*.yml`, `.gitignore`, `.editorconfig`, `LICENSE`, `CHANGELOG.md`, `release-please-config.json`, `.release-please-manifest.json`, `api/test/**`, `sefaz-relay/test/**`, `web/src/tests/**`, testes (`*.spec.ts(x)`, `*.test.ts(x)`, `*.e2e-spec.ts`, `*.integration-spec.ts`) e `scripts/**`. Todo o resto é produto;
- reprova `feat`, `fix` e `perf` com escopo de trabalho fora do produto: `ci cd actions docs specs agents skills review test tests release repository`;
- apenas avisa (`::warning::`) quando `docs`, `test`, `ci` ou `style` alteram arquivos do produto (não geram versão sozinhos; `style` é formatação de código, não layout) e quando o título usa `!` (mudança incompatível exige confirmação explícita do usuário);
- aceita os títulos automáticos: `chore(main): release X.Y.Z` (Release Please), `chore(deps): bump ...` (Dependabot) e `chore(release): promove develop para main`;
- ao aprovar, imprime o efeito na versão: `patch` (`fix`, `perf`, `revert`), `minor` (`feat`; `!` enquanto a versão for `0.x`) ou `nenhuma versão`.

O título é tratado como entrada não confiável: chega ao script por variável de ambiente, caracteres de controle reprovam o título e `::` é neutralizado em tudo que é impresso.

## Testes dos scripts

`bash .github/scripts/tests/run.sh` cobre `detect-changes.sh` (em repositório git temporário), `check-pr-title.sh` (regras, títulos históricos e títulos maliciosos) `aggregate-ci.sh` (amostras de `needs`) e `detect-deploy.sh`, usado pelo CD (tags e respostas simuladas do GitHub), e roda ShellCheck quando disponível. O job `Workflow security` o executa a cada CI.

## Como adicionar uma pasta nova

O exemplo segue a categoria `web`, que já existe.

1. Em `.github/scripts/detect-changes.sh`, inclua a categoria em `CATEGORIES` e a regra `'web/*|web'` em `RULES`, antes das regras mais gerais. Se arquivos compartilhados passarem a afetá-la, acrescente a categoria às regras compartilhadas.
2. Em `.github/workflows/backend-ci.yml`, exponha o output no job `changes` (`web: ${{ steps.detect.outputs.web }}`) e crie os jobs com `needs: changes` e `if: ${{ needs.changes.outputs.web == 'true' }}`.
3. Inclua os jobs novos em `needs` do job `ci` e em `JOB_CATEGORIES` de `.github/scripts/aggregate-ci.sh` (job fora do mapa é sempre obrigatório).
4. Em `.github/scripts/non-product-paths.sh`, confirme que os arquivos de teste e configuração da pasta estão em `NON_PRODUCT_PATHS`; tudo que não está lá conta como produto. O check do título e a decisão de deploy do CD usam a mesma lista.
5. Acrescente os casos em `.github/scripts/tests/run.sh` e rode-o.

## 0. Detect changes

Job `changes` (`Detect changes`), com checkout de histórico completo (`fetch-depth: 0`). Executa `.github/scripts/detect-changes.sh` e expõe os outputs `api`, `relay` e `web`. Ver [O que dispara cada categoria](#o-que-dispara-cada-categoria).

## 1. Quality

O job usa Node.js 24, instala dependências com `npm ci` e executa:

```text
format:check -> email-templates:validate -> lint:check -> typecheck -> build
```

Resultado esperado: código formatado, templates de e-mail válidos, sem erros de lint ou tipos e compilável pelo NestJS.

## 1b. SEFAZ Relay quality

Job `sefaz-relay-quality` (`SEFAZ Relay quality`), com `working-directory: sefaz-relay`, Node.js 24 e cache em `sefaz-relay/package-lock.json`. Valida o micro-serviço independentemente da API:

```text
npm ci -> format:check -> lint:check -> typecheck -> build -> test
```

Resultado esperado: formatação, lint (`scripts/lint-check.mjs`), tipos e build limpos e testes unitários (`node --test`) aprovados: autenticação timing-safe, allowlist/anti-SSRF, timeout, limite de 1 MiB, health e envelopes de erro. Roda sem secrets; o deploy do relay não pertence à CI (ver [Continuous Delivery](./continuous-delivery.md)).

## 1c. Web quality

Job `web-quality` (`Web quality`), com `working-directory: web`, Node.js 24, cache em `web/package-lock.json` e timeout de 15 minutos. Valida o frontend independentemente da API:

```text
npm ci -> lint -> test -> build
```

Resultado esperado: ESLint sem avisos (`--max-warnings 0`), testes do Vitest aprovados em execução única (`vitest run`, nunca `test:watch`) e `tsc && vite build` limpos. Roda sem secrets; `VITE_API_URL` não é necessária (o código usa um valor padrão local). A publicação do frontend não pertence à CI (ver [Continuous Delivery](./continuous-delivery.md)).

## 2. Unit and E2E tests

O job fornece valores fictícios para as configurações obrigatórias e mantém provedores externos desabilitados. Depois executa:

```text
test:cov -> test:e2e
```

Resultado esperado: testes unitários e contratos HTTP aprovados, com resumo de cobertura nos logs. Não existe atualmente um percentual global de cobertura que reprove o job.

## 3. Integration tests

Executa `npm run test:integration`. Testcontainers provisiona PostgreSQL, Redis e Toxiproxy reais e descartáveis no próprio runner.

Resultado esperado: cenários que dependem do comportamento real das dependências, incluindo concorrência e recuperação de falhas, aprovados sem serviços persistentes configurados no GitHub Actions.

O catálogo de cada suíte, seus componentes reais, imagens e requisitos locais está
em [Testes do backend](../../tests/README.md). `npm run test:integration` é o comando
agregado e executa todos os arquivos `api/test/*.integration-spec.ts`; filtros por
arquivo são apenas atalhos de diagnóstico local.

## 4. Container smoke test

Este job verifica o mesmo tipo de artefato usado em produção:

1. valida o Compose base com o overlay exclusivo da CI;
2. valida o merge do Compose base com `docker-compose.dev.yml`;
3. executa `.github/compose/check-published-ports.sh`, que renderiza o Compose (`config --format json` + `jq`) e falha se alguma porta for publicada fora de `127.0.0.1` ou se o `bullmq-redis` publicar porta no Compose base;
4. constrói a imagem pelo `api/Dockerfile`;
5. analisa a imagem construída com Trivy (`aquasecurity/trivy-action`, vulnerabilidades corrigíveis `HIGH` e `CRITICAL` em pacotes do sistema operacional e bibliotecas, falhando o job se houver achados);
6. inicia PostgreSQL, Redis de cache e Redis dedicado do BullMQ;
7. executa migrations pela imagem construída;
8. inicia API e worker como processos separados;
9. valida liveness e readiness da API;
10. executa o health check do worker;
11. imprime status e logs quando há falha;
12. remove containers, redes e volumes em qualquer resultado.

O projeto Compose recebe um nome único por execução e a API usa porta efêmera, evitando colisões no runner.

## 5. Workflow security

Job `workflow-security` (`Workflow security`), com `permissions: { contents: read }`. Executa os testes dos scripts da CI (`.github/scripts/tests/run.sh`, com ShellCheck) e, em seguida, análise estática de segurança com `zizmorcore/zizmor-action` (fixada por SHA completo, `online-audits: false`, `strict-collection: true`, `advanced-security: false`, `annotations: true`) sobre `.github/workflows/*.yml` e `.github/dependabot.yml`.

Resultado esperado: nenhuma violação de supply chain ou hardening — como actions referenciadas por tag móvel em vez de commit SHA (`unpinned-uses`), `actions/checkout` sem `persist-credentials: false` (`artipacked`), risco de `cache-poisoning` em workflows de release, template injection, excesso de permissões ou cooldown insuficiente no Dependabot.

## 6. CI

Job agregador descrito em [O check `CI`](#o-check-ci). Faz checkout apenas de `.github/scripts` para executar `aggregate-ci.sh`.

## Como interpretar falhas

| Job                  | Investigue primeiro                                                                                                                          |
| -------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| Quality              | formatação, templates de e-mail, regra ESLint, erro TypeScript ou compilação                                                                 |
| SEFAZ Relay quality  | formatação, lint, tipos, build ou teste unitário em `sefaz-relay/`                                                                           |
| Web quality          | lint (ESLint), teste do Vitest ou `tsc`/`vite build` em `web/`                                                                               |
| Unit and E2E tests   | suite e cenário indicados pelo Jest                                                                                                          |
| Integration tests    | Docker disponível, startup dos Testcontainers e logs da dependência                                                                          |
| Container smoke test | merge do Compose, portas fora de loopback, build da imagem, vulnerabilidades `HIGH`/`CRITICAL` corrigíveis no Trivy, migrations, logs de API/worker e health checks |
| Workflow security    | falha nos testes ou no ShellCheck dos scripts da CI; violações do `zizmor` em `.github/workflows/*.yml` ou `.github/dependabot.yml` (SHA, `persist-credentials`, cache, cooldown) |
| Detect changes       | saída do script: base de comparação, arquivos alterados e categorias; em caso de dúvida todas ficam `true`                                   |
| CI                   | linha `FALHA` no resumo: job que falhou, foi cancelado ou foi pulado com categoria `true`                                                   |
| PR title             | mensagem do check: formato do título, tipo sem arquivo de produto ou escopo de trabalho fora do produto                                      |

Não reexecute repetidamente uma falha determinística. Reproduza o comando local, corrija a causa e envie uma nova alteração.

## Reprodução local

Os comandos equivalentes estão em [Comandos principais](../../commands.md). Para validar os arquivos de desenvolvimento:

```bash
docker compose --env-file .env \
  -f docker-compose.yml \
  -f docker-compose.dev.yml \
  config --quiet

.github/compose/check-published-ports.sh .env
```

A fixture e o overlay de container smoke pertencem à CI. Não os use como ambiente cotidiano.

## Segurança

- a CI possui somente permissão de leitura no repositório;
- todas as actions em `.github/workflows/*.yml` são fixadas por commit SHA completo de 40 caracteres (com comentário de versão);
- todos os steps `actions/checkout` definem `persist-credentials: false`;
- o job `Workflow security` (`zizmor`) falha a CI em regressões de supply chain nos workflows e em `.github/dependabot.yml`;
- os jobs não recebem secrets de produção;
- integrações externas usam valores fictícios ou providers inativos;
- publicação e deploy ficam em workflows separados;
- logs não devem receber conteúdo do `.env` local nem credenciais.

## Manutenção

Atualize a CI quando:

- um script chamado pelo workflow mudar em `api/package.json`;
- a versão suportada do Node.js mudar;
- o Dockerfile ou a composição dos processos mudar;
- uma nova dependência for necessária ao smoke test;
- uma suíte E2E ou de integração mudar dependências, provisionamento ou comando;
- novas variáveis obrigatórias forem adicionadas;
- novos arquivos passarem a influenciar build ou deploy (atualize as regras de `detect-changes.sh`);
- scripts ou dependências de `sefaz-relay/package.json` ou `web/package.json` mudarem;
- um novo manifest monitorado pelo Dependabot for adicionado.

Ao alterar o fluxo:

1. atualize a spec de backend CI;
2. preserve os jobs independentes quando não houver dependência real e mantenha ids e nomes dos jobs existentes (são checks);
3. mantenha `npm ci` e o lockfile como fonte das dependências;
4. fixe 100% das actions por SHA completo de 40 caracteres e defina `persist-credentials: false` em todo `actions/checkout`;
5. use valores fictícios para configuração e nunca adicione secrets;
6. mantenha diagnóstico em falha e cleanup com `always()`;
7. valide YAML, expressões, comandos e auditoria `zizmor` antes do merge;
8. atualize este documento se o comportamento operacional mudar.
