---
area: platform
type: operations
status: current
last_reviewed: 2026-12-24
related:
  - ../../specs/platform/repository-unification/specs/design.md
  - ../../specs/platform/dependency-updates/specs/requirements.md
  - ../../specs/platform/dependency-updates/specs/design.md
  - ./continuous-integration.md
---

# Atualizações de dependências

O Dependabot monitora semanalmente as dependências npm (`api/`, `sefaz-relay/` e `web/`), GitHub Actions e imagens Docker do Danfy. A configuração executável está em [`.github/dependabot.yml`](../../../.github/dependabot.yml).

O serviço propõe alterações por pull request; ele não aprova nem faz merge automaticamente.

## Rotina semanal

As verificações acontecem às segundas-feiras em `America/Fortaleza`, com `cooldown.default-days: 7` em todas as entradas:

| Horário | Ecossistema       | Manifestos                                               | Limite |
| ------- | ----------------- | -------------------------------------------------------- | ------ |
| 09:00   | npm (`/api`)      | `api/package.json` e `api/package-lock.json`             | 2 PRs  |
| 09:15   | npm (`/sefaz-relay`) | `sefaz-relay/package.json` e `sefaz-relay/package-lock.json` | 2 PRs  |
| 09:20   | npm (`/web`)      | `web/package.json` e `web/package-lock.json`             | 2 PRs  |
| 09:30   | GitHub Actions    | `.github/workflows/*.yml`                                | 2 PRs  |
| 10:00   | Docker            | `api/Dockerfile`                                         | 2 PRs  |
| 10:30   | Docker Compose    | `docker-compose.yml` e demais Compose versionados        | 2 PRs  |

```text
segunda-feira
      |
      v
Dependabot consulta os registries
      |
      v
identifica atualizações
      |
      v
abre pull requests
      |
      v
Backend CI valida as mudanças
      |
      v
maintainer revisa changelogs e testes
      |
      v
merge, ajuste, adiamento ou fechamento
```

Atualizações minor e patch são reunidas em grupos dedicados (`npm-minor-and-patch` em `/api`, `sefaz-relay-npm-minor-and-patch` em `/sefaz-relay` — incluindo a Vercel CLI e demais devDependencies do relay —, `web-npm-minor-and-patch` em `/web`, `actions-minor-and-patch` para Actions e `compose-minor-and-patch` para Docker Compose). Atualizações `semver-major` são ignoradas nas version updates automáticas para receberem revisão e planejamento manual.

Em `/web`, dois pacotes também ficam fora das atualizações de rotina, porque um único conflito de versão reprova o grupo inteiro no `npm ci`:

| Pacote                        | Motivo                                             | Quando remover a exceção            |
| ----------------------------- | -------------------------------------------------- | ----------------------------------- |
| `eslint-plugin-react-refresh` | a partir da 0.5 exige ESLint 9; o frontend usa o 8 | na migração para o ESLint 9         |
| `@vitejs/plugin-react`        | conflita com o Babel 7 trazido pelo `shadcn`       | quando o `shadcn` aceitar o Babel 8 |

As exceções usam `update-types`, que só afeta version updates: security updates desses pacotes continuam chegando.

Imagens do `api/Dockerfile` permanecem em PRs individuais. Uma mudança de imagem pode afetar o build, o runtime ou o smoke test mesmo quando a tag parece pequena.

Todas as entradas definem explicitamente um cooldown de sete dias (`cooldown.default-days: 7`, acima do padrão de três dias do GitHub) para version updates recém-publicadas, reduzindo a exposição a pacotes comprometidos logo após a publicação. Esse cooldown não se aplica a security updates.

## Vulnerabilidades

Dependabot Security Updates não aguarda a janela semanal. Quando o dependency graph associa um advisory a uma dependência vulnerável e encontra uma versão corrigida, o GitHub tenta criar uma PR de segurança.

```text
GitHub Advisory publicado
      |
      v
Dependabot Alert
      |
      v
Security Update tenta criar uma PR
      |
      v
Backend CI valida a correção
      |
      v
revisão e merge prioritário
```

Se nenhuma atualização compatível estiver disponível, o alert pode permanecer aberto sem uma PR automática. Nesse caso, avalie atualização major, substituição da dependência, mitigação temporária ou aceitação documentada do risco.

Os valores de `open-pull-requests-limit` configurados para cada ecossistema controlam version updates. Security updates usam um limite interno separado do GitHub.

Não publique detalhes exploráveis da vulnerabilidade em uma issue. Siga a [Política de Segurança](../../../SECURITY.md).

## Como revisar uma PR

1. Confirme se a PR é uma version update ou security update.
2. Leia os changelogs de todas as dependências incluídas.
3. Procure breaking changes, migrations, mudanças de configuração e requisitos de runtime.
4. Verifique a origem do pacote, da imagem ou da Action e a versão proposta.
5. Aguarde todos os jobs da Backend CI.
6. Para Docker e Actions, revise também alterações de supply chain e permissões.
7. Faça merge somente quando o escopo estiver compreendido.

CI verde confirma o comportamento coberto pelos testes, mas não substitui a leitura do changelog nem a análise operacional.

## Atualizações Acopladas Ao Runtime

O runtime suportado atualmente é Node.js 24 LTS. Uma dependência que eleve seu engine mínimo não deve ser integrada enquanto desenvolvimento local, `package.json`, CI e imagem de produção permanecerem em uma major anterior.

```text
dependência exige nova major do Node.js
                  |
                  v
escolher uma linha LTS suportada
                  |
                  v
alinhar .nvmrc + engines + CI + Docker
                  |
                  v
regenerar o lockfile nessa major
                  |
                  v
validar testes + integração + container smoke
```

Quando não existir estado intermediário instalável, substitua as PRs automáticas isoladas por uma única PR manual baseada em `develop`. A mudança deve:

- preferir uma linha Active LTS a uma linha Current para o runtime de produção;
- atualizar os três estágios do Dockerfile (`builder`, `prod-deps`, `production`), a Backend CI, `.nvmrc` e o engine npm;
- regenerar o lockfile com a nova major ativa;
- revisar breaking changes e proveniência das dependências resolvidas;
- preservar e testar os adapters que encapsulam bibliotecas externas;
- atualizar a documentação operacional e as specs de plataforma afetadas.

A migração de Node.js 22 para Node.js 24 foi realizada junto de `geoip-lite` 2.0.3 porque essa versão exige Node.js `>=24.0.0`. O lockfile resolveu `ip-address` 10.5.0, versão corrigida e com proveniência verificada. Node.js 26 foi rejeitado enquanto permanecia na fase Current.

## Labels e commits

| Origem                      | Prefixo          | Labels                           |
| --------------------------- | ---------------- | -------------------------------- |
| npm (`/api`, `/sefaz-relay`) | `chore(deps)`    | `dependencies`, `backend`        |
| npm (`/web`)                | `chore(deps)`    | `dependencies`, `javascript`     |
| GitHub Actions              | `chore(actions)` | `dependencies`, `github-actions` |
| Dockerfile                  | `chore(docker)`  | `dependencies`, `docker`         |
| Docker Compose              | `chore(compose)` | `dependencies`, `docker`         |

As labels `dependencies`, `backend`, `javascript`, `github-actions` e `docker` estão provisionadas no repositório. Se a configuração for reutilizada em outro repositório, essas labels também precisam ser criadas; o GitHub ignora silenciosamente uma label inexistente.

## Manutenção

Atualize `.github/dependabot.yml` quando:

- um manifest mudar de diretório;
- um novo ecossistema for adicionado;
- a janela semanal ou os limites deixarem de atender à triagem;
- um registry privado passar a ser necessário;
- a política de agrupamento mudar.

Depois do merge de uma alteração:

1. abra **Insights → Dependency graph → Dependabot**;
2. confirme que as seis entradas configuradas (npm em `/api`, `/sefaz-relay` e `/web`, GitHub Actions, Docker e Docker Compose) foram reconhecidas;
3. verifique erros de configuração ou autenticação;
4. acompanhe a primeira execução agendada;
5. confirme que a PR gerada executa a Backend CI.

Referências oficiais:

- [Configuração do Dependabot Version Updates](https://docs.github.com/en/code-security/how-tos/secure-your-supply-chain/secure-your-dependencies/configure-version-updates);
- [Dependabot Security Updates](https://docs.github.com/en/code-security/concepts/supply-chain-security/dependabot-security-updates);
- [Opções do dependabot.yml](https://docs.github.com/en/code-security/reference/supply-chain-security/dependabot-options-reference).
