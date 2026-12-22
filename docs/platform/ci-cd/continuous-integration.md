---
area: platform
type: operations
status: current
last_reviewed: 2026-12-22
related:
  - ../specs/platform/backend-ci/specs/requirements.md
  - ../specs/platform/backend-ci/specs/design.md
  - ../commands.md
  - ../../fiscal-notes/reference/sefaz-relay-contract-and-operations.md
---

# Integração contínua

A CI do backend valida código, testes e o artefato implantável sem publicar imagens nem acessar produção. Sua fonte executável é `.github/workflows/backend-ci.yml`.

## Quando executa

O workflow roda:

- em pull requests destinados a `develop` ou `main` quando arquivos relevantes mudam;
- em pushes relevantes para `develop` ou `main`;
- manualmente por `workflow_dispatch`.

Mudanças somente em Markdown não iniciam a execução automática. Uma execução mais nova da mesma referência cancela a anterior.

Os caminhos observados incluem a API, o micro-serviço `sefaz-relay/`, os arquivos Compose, `.env.exemple`, `.github/dependabot.yml` e todos os workflows. Se um novo arquivo passar a influenciar build, teste ou execução, ele também deve entrar nesses filtros.

Pull requests criadas pelo Dependabot seguem a mesma pipeline. Isso cobre atualizações npm em `api/` e `sefaz-relay/`, imagens no Dockerfile ou Compose e qualquer Action usada em `.github/workflows/*.yml`. A rotina de triagem está em [Atualizações de dependências](./dependency-updates.md).

## Fluxo

```text
pull request | push | execução manual
                    |
   +----------------+----------------+------------------+------------------+------------------+
   |                |                |                  |                  |                  |
Quality       SEFAZ Relay       Unit + E2E         Integration      Container smoke    Workflow security
              quality                                                                  (zizmor)
```

Os seis jobs são independentes. Uma falha não esconde o resultado das outras categorias.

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

Job `workflow-security` (`Workflow security`), com `permissions: { contents: read }`. Executa análise estática de segurança com `zizmorcore/zizmor-action` (fixada por SHA completo, `online-audits: false`, `strict-collection: true`, `advanced-security: false`, `annotations: true`) sobre `.github/workflows/*.yml` e `.github/dependabot.yml`.

Resultado esperado: nenhuma violação de supply chain ou hardening — como actions referenciadas por tag móvel em vez de commit SHA (`unpinned-uses`), `actions/checkout` sem `persist-credentials: false` (`artipacked`), risco de `cache-poisoning` em workflows de release, template injection, excesso de permissões ou cooldown insuficiente no Dependabot.

## Como interpretar falhas

| Job                  | Investigue primeiro                                                                                                                          |
| -------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| Quality              | formatação, templates de e-mail, regra ESLint, erro TypeScript ou compilação                                                                 |
| SEFAZ Relay quality  | formatação, lint, tipos, build ou teste unitário em `sefaz-relay/`                                                                           |
| Unit and E2E tests   | suite e cenário indicados pelo Jest                                                                                                          |
| Integration tests    | Docker disponível, startup dos Testcontainers e logs da dependência                                                                          |
| Container smoke test | merge do Compose, portas fora de loopback, build da imagem, vulnerabilidades `HIGH`/`CRITICAL` corrigíveis no Trivy, migrations, logs de API/worker e health checks |
| Workflow security    | violações do `zizmor` em `.github/workflows/*.yml` ou `.github/dependabot.yml` (SHA, `persist-credentials`, cache, cooldown)                 |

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
- novos arquivos passarem a influenciar build ou deploy;
- scripts ou dependências de `sefaz-relay/package.json` mudarem;
- um novo manifest monitorado pelo Dependabot for adicionado.

Ao alterar o fluxo:

1. atualize a spec de backend CI;
2. preserve os jobs independentes quando não houver dependência real;
3. mantenha `npm ci` e o lockfile como fonte das dependências;
4. fixe 100% das actions por SHA completo de 40 caracteres e defina `persist-credentials: false` em todo `actions/checkout`;
5. use valores fictícios para configuração e nunca adicione secrets;
6. mantenha diagnóstico em falha e cleanup com `always()`;
7. valide YAML, expressões, comandos e auditoria `zizmor` antes do merge;
8. atualize este documento se o comportamento operacional mudar.
