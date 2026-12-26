---
area: platform
type: operations
status: current
last_reviewed: 2026-12-24
related:
  - ../../specs/platform/release-automation/specs/design.md
  - ../../specs/platform/container-publication/specs/design.md
  - ../../specs/platform/production-deploy/specs/design.md
  - ../../specs/platform/runtime-image-hardening/specs/design.md
  - ../../specs/platform/repository-unification/specs/design.md
  - ../../architecture/compatibility.md
  - ../../deploy.md
  - ../../fiscal-notes/reference/sefaz-relay-contract-and-operations.md
  - ../../fiscal-notes/decisions/sefaz-br-relay-architecture.md
---

# Releases e entrega contínua

O fluxo de entrega separa preparação de versão, publicação do artefato e implantação. As fontes executáveis são `.github/workflows/release-please.yml` e `.github/workflows/backend-cd.yml`.

São três sistemas com deploy próprio: `sefaz-relay/` (Vercel), `api/` (API e worker na VM) e `web/` (Cloudflare Pages). A versão do produto é uma só, mas cada release publica somente os sistemas que mudaram desde o próprio último deploy. Por isso é normal a produção ter, por exemplo, o frontend em `v0.5.1` e a API em `v0.5.0`.

## Visão geral

```text
merge em main
    |
    v
Release Please atualiza a PR de release
    |
    v
maintainer revisa e faz merge
    |
    v
tag vX.Y.Z + GitHub Release
```

```mermaid
flowchart LR
  R[Release publicada] --> P[plan: compara cada sistema com o próprio último deploy]
  P -->|api mudou| B[Imagem: build, scan e manifest]
  P -->|web mudou| W[Build do frontend]
  B --> L[1. SEFAZ Relay]
  W --> L
  L -->|saudável ou sem mudança| A[2. API e worker]
  A -->|saudável ou sem mudança| F[3. Frontend]
```

Nada é publicado antes de todos os builds necessários terminarem. Se um deploy falhar ou estourar o tempo, os seguintes não executam.

## O que é publicado em cada release

O job `plan` executa `.github/scripts/detect-deploy.sh`, que decide sistema por sistema:

| Sistema | Pasta | Environment consultado |
| --- | --- | --- |
| SEFAZ Relay | `sefaz-relay/` | `sefaz-relay-production` |
| API e worker | `api/` | `production` |
| Frontend | `web/` | `web-production` |

1. Busca no GitHub o deploy mais recente daquele Environment que terminou com sucesso e veio de uma tag `vX.Y.Z`. Execuções de `Production connectivity`, que usam a branch `main`, são ignoradas.
2. Compara a pasta entre essa tag e a release nova.
3. Ignora o que não muda o produto (documentação, testes e instruções de agentes, na mesma lista do check `PR title`) e a troca do campo `version` em `package.json` e `package-lock.json`, que o Release Please altera em toda release.

A base é o último deploy com sucesso, não a release anterior: um deploy que falhou é refeito na release seguinte, mesmo que a pasta não mude de novo. Sem deploy anterior ou sem a tag no histórico, o sistema é publicado. Se a consulta ao GitHub falhar, o CD para e nada é publicado; execute o workflow de novo.

O resumo do job mostra a decisão e o motivo de cada sistema.

> **Rollback manual:** o GitHub não sabe quando alguém volta a versão direto na VM, na Vercel ou na Cloudflare, e a comparação continua partindo do deploy registrado. Depois de um rollback manual, publique uma correção na mesma pasta; uma release que não a altere não republica o sistema.

## 1. Preparação da release

Em cada push para `main`, o Release Please analisa Conventional Commits desde a última versão e cria ou atualiza uma PR de release.

Essa PR mantém:

- `CHANGELOG.md`;
- versão de `api/package.json` e `api/package-lock.json`;
- versão de `web/package.json` e `web/package-lock.json`;
- próxima tag SemVer.

O repositório é tratado como um único componente e as tags seguem `vX.Y.Z`. Não há merge automático: a PR passa por CI e revisão normal. Quando ela é mesclada, a automação publica a tag e a GitHub Release.

A branch padrão do repositório é `develop`, mas releases saem somente de `main`: o workflow fixa `target-branch: main`. Não crie release ou tag `v*` manualmente, porque a interface do GitHub e o `gh release create` partem da branch padrão e o Backend CD publicaria código não promovido. Workflows manuais que usam o Environment `production`, como `Production connectivity`, precisam ser executados com a branch `main` selecionada.

A autenticação usa uma GitHub App de curta duração. Isso permite que o evento da release inicie o workflow seguinte sem armazenar um personal access token.

## 2. Build e análise da imagem

Uma GitHub Release publicada e que não seja prerelease inicia o Backend CD. A tag é validada antes do build. A imagem só é construída quando `api/` mudou.

A imagem de runtime endurecida (`api/Dockerfile`, `#179`) usa três estágios (`builder`, `prod-deps`, `production`), fixa imagens base por digest multi-arquitetura (`@sha256:...`), mantém `/app/dist` e `/app/node_modules` somente leitura para o usuário não privilegiado `app` e remove `npm`, `npx`, `corepack` e `yarn` do estágio final.

Duas variantes são construídas em runners nativos:

- `linux/amd64`;
- `linux/arm64`.

Cada variante é enviada ao GHCR inicialmente apenas por digest e analisada pelo Trivy. As exceções do `.trivyignore` são temporárias: cada uma tem motivo e validade (`exp:`), e volta a bloquear quando vence. Vulnerabilidades corrigíveis `HIGH` ou `CRITICAL` em pacotes do sistema ou bibliotecas reprovam o job.

As tags oficiais só são criadas quando as duas arquiteturas passam. Isso impede que uma variante não analisada seja exposta como release válida.

## 3. Publicação no GHCR

Os dois digests aprovados formam um manifest OCI multi-arquitetura com:

```text
ghcr.io/danzstk/personal-finance-backend:vX.Y.Z
ghcr.io/danzstk/personal-finance-backend:sha-<7-caracteres>
```

Não existe tag `latest`. O workflow verifica que o manifest contém AMD64 e ARM64 e entrega ao deploy uma referência imutável:

```text
ghcr.io/danzstk/personal-finance-backend@sha256:<digest>
```

API e worker usam exatamente a mesma imagem.

## 3b. Deploy controlado do SEFAZ BR Relay

Quando `sefaz-relay/` mudou, o job `deploy-sefaz-relay` publica o micro-serviço na Vercel (`gru1`). Ele executa **após** todos os builds da release (imagem da API e frontend), usa o Environment dedicado `sefaz-relay-production` (evitando que o Environment `production` apareça como concluído com sucesso quando o build/scan da imagem ou o deploy da VPS falhar) e uma `concurrency` própria (`production-sefaz-relay-deploy`, sem cancelar execuções em andamento), sendo **pré-requisito** de `deploy-production`: se o relay falhar, a API não é publicada; se não mudou, o job é pulado e a API segue.

Passos do job:

1. valida a tag `vX.Y.Z` e a presença de `VERCEL_TOKEN`, `VERCEL_ORG_ID`, `VERCEL_PROJECT_ID` e da variable `SEFAZ_RELAY_PRODUCTION_URL` (`https://…`);
2. faz checkout da tag (`persist-credentials: false`), configura Node.js 24 sem cache de pacotes (`package-manager-cache: false`, evitando cache poisoning em release) e executa `npm ci` (em step sem segredos de deploy), `npm run typecheck` e `npm test` em `sefaz-relay/`;
3. executa a Vercel CLI fixada em `devDependencies` de `sefaz-relay/package.json` e verificada pelo `sefaz-relay/package-lock.json` via `npx --no-install vercel pull`, `npx --no-install vercel build --prod` e `npx --no-install vercel deploy --prebuilt --prod` com `working-directory: sefaz-relay` (sem `npm install --global`);
4. consulta `GET <SEFAZ_RELAY_PRODUCTION_URL>/api/v1/health` com retries e exige `ok`, `protocolVersion == v1` e as UFs `22` e `23` em `supportedUfs`.

O auto-deploy por push da Vercel deve permanecer desativado: toda publicação de produção do relay vem desta esteira. Se o job falhar, `deploy-production` não executa e a VPS permanece na versão anterior. Como o contrato `v1` do relay é estritamente aditivo, relay novo + API antiga (rollout ou rollback da API) é compatível. O rollback do relay é independente (promover o deployment anterior na Vercel). Setup inicial, segredos e runbook: [SEFAZ Relay: Contrato e Operação](../../fiscal-notes/reference/sefaz-relay-contract-and-operations.md).

## 4. Autorização e acesso à produção

O job `deploy-production` usa o GitHub Environment `production`. Esse Environment **não tem aprovadores**: ele só aplica uma política de branch/tag (`main`, `v*`) que limita quem acessa os secrets. A aprovação da publicação é o merge da PR de release; depois disso o deploy segue sem etapa manual.

Antes de conectar, o workflow valida:

- digest da imagem;
- versão SemVer;
- commit completo;
- host de produção;
- usuário remoto `deploy`;
- URL pública `https://api.danfy.app`.

O runner recebe identidade efêmera por OIDC, entra na rede Tailscale com `tag:github-deploy` e acessa o host sem chave SSH persistente ou porta SSH pública.

## 5. Deploy remoto

O workflow não manipula Docker diretamente no host. Ele chama o executor restrito:

```text
/usr/local/sbin/danfy-backend-deploy
```

O executor pertence ao repositório de infraestrutura e recebe imagem por digest, versão e commit. A credencial temporária do GHCR atravessa somente `stdin`.

No host, o executor é responsável por:

1. validar o artefato e seus metadados;
2. baixar a imagem;
3. executar migrations;
4. ativar API e worker;
5. verificar containers e health checks internos;
6. atualizar o estado implantado;
7. aplicar sua política interna de rollback em falha.

Deploys são serializados. Uma nova release espera a implantação em andamento terminar; ela não cancela uma migration ou ativação já iniciada.

> **⚠️ Pré-requisito obrigatório de rollout (`DEPLOY-COMPAT-001`, `#179`):** como a imagem endurecida remove `npm`, `npx`, `corepack` e `yarn`, o rollout segue ordem obrigatória em **dois passos** registrada em [`DEPLOY-COMPAT-001`](../../architecture/compatibility.md):
>
> 1. **`danfy-infra` primeiro (obrigatório antes de cortar a release do backend):** migrar `danfy-backend-deploy` e `compose.production.yml` para invocar `node` diretamente — migrations via `node node_modules/typeorm/cli.js migration:run -d dist/database/data-source.js` e healthcheck do worker via `node dist/worker-health.js` — e executar `provision-backend-host` na VM de produção.
> 2. **Release no `personal-finance-backend`:** publicar a release com a imagem sem `npm`. Os comandos `node` diretos já são compatíveis com as imagens `v0.4.x`, preservando deploy zero-downtime e rollback seguro.

## 6. Readiness e rollback

Depois do sucesso remoto, o runner consulta:

```text
https://api.danfy.app/health/readiness
```

O check usa TLS normal pela rota pública. Se apenas essa validação externa falhar, o workflow tenta:

```text
danfy-backend-deploy rollback previous
```

A falha original continua vermelha, mesmo que o rollback seja concluído. Migrations não são revertidas automaticamente; por isso alterações de banco devem ser compatíveis com a versão anterior durante a janela de rollback.

## 7. Deploy do frontend

Quando `web/` mudou, o job `deploy-web` publica o frontend no projeto `personal-finance-frontend` da Cloudflare Pages, sempre depois da API. Ele usa o Environment `web-production` e a `concurrency` `production-web-deploy`.

1. O job `build-web`, sem secrets, compila `web/` com `VITE_API_URL=https://api.danfy.app` e guarda o resultado como artefato.
2. O `deploy-web` publica esse mesmo artefato com o `wrangler` fixado em `web/package.json` (`wrangler pages deploy`).
3. O job abre `https://app.danfy.app` e confere se os arquivos servidos são iguais aos do build.

A troca na Cloudflare é atômica: se o envio falhar, o frontend anterior continua no ar. Para voltar uma versão já publicada, use **Workers & Pages → personal-finance-frontend → Deployments → Rollback**.

A interface anterior continua no ar enquanto a API nova é publicada, e abas abertas continuam usando a versão antiga depois disso. A API deve permanecer compatível com ela ([compatibilidade N/N+1](../../architecture/compatibility.md)).

O deploy automático por push da Cloudflare Pages deve permanecer desativado, para o frontend não sair antes da API.

## Diagnóstico

Após conectar ao Tailscale, o workflow tenta coletar o estado remoto em sucesso ou falha. Os artefatos temporários podem conter:

- `deploy.log`;
- `rollback.log`, quando aplicável;
- `deployment-status.json`.

A retenção atual é de sete dias. Tokens não devem aparecer nesses arquivos.

O workflow manual `production-connectivity.yml` valida separadamente identidade Tailscale, privilégios restritos e leitura do status do executor sem realizar deploy.

## Estado atual e limites

- somente releases estáveis disparam o CD;
- cada release publica somente os sistemas alterados, na ordem relay, API e frontend; não há staging do relay nem do frontend;
- não existe tag `latest`;
- o runtime usa digest imutável;
- não há reversão automática de migrations;
- não há atualmente um ambiente de staging automatizado neste repositório;
- o deploy real depende da configuração do Environment e do executor mantido no repositório de infraestrutura.

## Manutenção

Ao alterar o pipeline:

1. atualize requirements, design, tasks e decisions da spec afetada;
2. preserve a separação entre CI, release e CD;
3. mantenha todas as actions fixadas por SHA completo de 40 caracteres (com comentário de versão) e `persist-credentials: false` em todo `actions/checkout`;
4. mantenha permissões mínimas por job;
5. não exponha tokens em argumentos, arquivos ou logs;
6. preserve builds e scans das duas arquiteturas;
7. implante somente por digest;
8. valide migrations quanto à compatibilidade de rollback;
9. alinhe mudanças do workflow com o executor em `danfy-infra`;
10. execute o teste manual de conectividade quando identidade, ACLs ou privilégios mudarem;
11. atualize este documento e o [guia de deploy](../../deploy.md).

## Configuração necessária no GitHub

O fluxo depende, no mínimo, de:

- `RELEASE_APP_CLIENT_ID`;
- `RELEASE_APP_PRIVATE_KEY`;
- `TS_OAUTH_CLIENT_ID`;
- `TS_AUDIENCE`;
- `PRODUCTION_HOST`;
- `PRODUCTION_SSH_USER`;
- `PRODUCTION_URL`;
- `VERCEL_TOKEN`, `VERCEL_ORG_ID` e `VERCEL_PROJECT_ID` (secrets do Environment `sefaz-relay-production`, usados por `deploy-sefaz-relay`);
- `SEFAZ_RELAY_PRODUCTION_URL` (variable do Environment `sefaz-relay-production`, `https://…`);
- `CLOUDFLARE_API_TOKEN` (secret do Environment `web-production`, com a permissão **Account → Cloudflare Pages → Edit** e nenhuma outra);
- `CLOUDFLARE_ACCOUNT_ID`, `CLOUDFLARE_PAGES_PROJECT` e `WEB_PRODUCTION_URL` (variables do Environment `web-production`);
- política de branch/tag (`main`, `v*`) dos Environments `production`, `sefaz-relay-production` e `web-production`.

Os nomes e o local exato — variable ou secret — devem continuar coerentes com os workflows versionados.
