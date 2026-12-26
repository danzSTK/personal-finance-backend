---
area: platform
feature: repository-unification
type: spec-design
status: current
last_reviewed: 2026-12-26
related:
  - ./requirements.md
  - ./tasks.md
  - ./decisions.md
  - ../../release-automation/specs/design.md
  - ../../production-deploy/specs/design.md
---

# Unificação Do Frontend E Do Backend — Design

Desenho de CI, versão e CD: [ci-cd-e-versionamento.excalidraw](../../../../Excalidraw/ci-cd-e-versionamento.excalidraw).

## Estrutura Alvo

```text
/
├── AGENTS.md              regras comuns, curto
├── CLAUDE.md              symlink para AGENTS.md
├── .agents/skills/        skills comuns
├── api/
│   ├── AGENTS.md          regras atuais do backend
│   ├── CLAUDE.md
│   └── .agents/skills/    skills do backend
├── web/
│   ├── AGENTS.md          regras atuais do frontend
│   ├── CLAUDE.md
│   ├── .agents/skills/    skills do frontend
│   └── docs/              documentação do frontend
├── sefaz-relay/           parte do sistema backend
└── docs/                  documentação do backend e contratos
```

`api/` e `web/` mantêm `package.json` e lockfile próprios.

## Instruções E Skills Dos Agentes

Teste em 2026-12-23, com um repositório descartável contendo `AGENTS.md` e skills na raiz, em `api/` e em `web/`:

| Agente | Iniciado em `web/` | Iniciado na raiz, lendo arquivo de `web/` |
|---|---|---|
| Claude Code 2.1.340 | recebe raiz e `web/`; a raiz exige symlink | recebe raiz e `web/` |
| OMP 19.8.11 | recebe raiz e `web/` | recebe só a raiz |
| Antigravity CLI 1.6.0 | recebe raiz e `web/` | recebe só a raiz |

Nenhum recebeu as instruções ou a skill de `api/` ao iniciar em `web/`.

- **Raiz do Claude:** com `CLAUDE.md` contendo `@AGENTS.md`, o conteúdo da raiz não foi carregado a partir de `web/`. Com symlink, foi. Os `CLAUDE.md` das pastas continuam com `@AGENTS.md`.
- **Uso recomendado:** iniciar o agente em `api/` ou `web/`. O Orca abre o worktree na raiz, então o terminal precisa entrar na pasta antes.
- **Proteção:** o `AGENTS.md` da raiz começa com a ordem de ler `api/AGENTS.md` ou `web/AGENTS.md` antes de editar a pasta.

Depois da separação, o teste foi repetido em `api/`, `web/` e na raiz com os três agentes, sem ferramentas: nas nove combinações, as regras comuns foram carregadas e nenhuma regra ou skill de um projeto apareceu no outro.

O Claude Code lê `.claude/settings.json` da pasta em que inicia, não da raiz. Por isso `api/.claude/settings.json` repete a desativação do plugin `fullstack-dev-skills`.

Distribuição inicial das skills:

- **Raiz:** `danfy-issues`, `the-fool`, `typescript-pro`, `debugging-wizard`, `spec-miner`.
- **`api/`:** as demais skills atuais do backend.
- **`web/`:** `danfy-api-error-handling`, `danfy-finance-design-system`, `frontend-design`, `material-3-ui-guidance`, `shadcn`.
- **Nos dois, com conteúdo próprio (DEC-011):** `spec-driven-development` e `modular-documentation`.

## Importação Do Histórico

1. Clonar o frontend em diretório descartável.
2. Reescrever com `git filter-repo`: mover tudo para `web/` e trocar `#N` por `danzSTK/personal-finance-frontend#N` nas mensagens.
3. Integrar com merge de históricos não relacionados.

`git subtree add` foi descartado porque o histórico anterior não aparece em `git log -- web/<arquivo>`.

Ensaio em 2026-12-23, em clone descartável, com `git-filter-repo` 2.47.0:

- 121 commits e 744 arquivos importados, sem conflito com a `develop` do backend;
- histórico por arquivo e autoria preservados, desde o commit inicial de 2026-04-19;
- nenhuma referência `#N` solta e nenhuma palavra de fechamento de issue nas mensagens importadas;
- em `web/`, com Node 24: `npm ci`, lint, 720 testes e build passaram sem alteração de código.

A PR de importação precisa de **merge commit**. O squash, obrigatório para `develop`, apagaria o histórico. É uma exceção única, com autorização explícita.

## CI

Hoje o gatilho da CI filtra por `paths`, e a ruleset da `main` exige cinco checks do backend. Uma PR só de `web/` não os executaria e ficaria bloqueada.

- Remover o filtro `paths` do gatilho e decidir por job quais pastas mudaram.
- Adicionar o job `Web quality` em `web/`: lint, testes e build.
- Criar um job final `CI`, que falha se algum job necessário falhar.
- Na ruleset da `main`, exigir `CI` no lugar dos cinco checks, depois que o job existir na `main`.

## Versão E Release

Versão única de produto, `vX.Y.Z`, para API e interface (DEC-002).

- O Release Please continua com um componente e passa a atualizar também `web/package.json` e seu lockfile.
- `last-release-sha` apontou para o merge da importação até a primeira release unificada (`v0.4.4`) e foi removido em seguida. O Release Please volta a contar a partir da última tag.
- A importação não gera versão sozinha. A primeira release unificada sai com o próximo `fix` ou `feat`, ou com `Release-As` por decisão do usuário.
- O catálogo de novidades (`changelog.entries.ts`) já usa a versão do produto e não muda.
- O tipo no título da PR define o número (DEC-009). O escopo indica o lado ou o módulo alterado, por exemplo `fix(web)`, e não influencia a versão.

Simulação em 2026-12-23, com a biblioteca `release-please` 17.13.1 lendo um clone local. A calibração reproduziu a `v0.4.3` real.

| Cenário | Resultado |
|---|---|
| Importação sem `last-release-sha`, histórico por data (ordem atual do GitHub) | nenhuma release |
| Importação sem `last-release-sha`, histórico em ordem topológica | `0.5.0` com todo o passado do frontend no changelog |
| Importação com `last-release-sha`, nas duas ordens | nenhuma release |
| Depois dela, um `fix(web)`, nas duas ordens | `0.4.4`, só com esse item |
| `fix` na `develop` ainda sem release, anterior à importação, com `last-release-sha` | **o `fix` some:** nenhuma release |

Por isso `last-release-sha` é obrigatório, e a importação só acontece com a `develop` sem mudança de produto pendente de release.

## Deploy

São três sistemas com deploy próprio: `sefaz-relay/` (Vercel), `api/` (API e worker na VM) e `web/` (Cloudflare Pages). Cada um só é publicado se mudou desde o próprio último deploy, sempre nesta ordem:

```mermaid
flowchart LR
  R[Release publicada] --> P[Compara e monta o que mudou]
  P --> L[1. SEFAZ Relay]
  L -->|saudável| A[2. API e worker]
  A -->|saudável| W[3. Frontend]
  W --> F[No ar]
  P -->|falhou| X1[Nada é publicado]
  L -->|falhou| X2[Para; API e frontend não mudam]
  A -->|falhou| X3[Rollback da API; frontend não é publicado]
  W -->|falhou| X4[Frontend anterior continua no ar]
```

A API depende do relay, e o frontend depende da API. O relay já é publicado antes do backend hoje, mas em toda release; passa a ser condicional.

Configuração atual da Cloudflare Pages, lida em 2026-12-23:

| Item | Valor |
|---|---|
| Projeto | `personal-finance-frontend` |
| Domínio | `app.danfy.app` |
| Branch de produção | `main`, com deploy automático a cada push |
| Prévia | todas as branches |
| Build | `npm run build`, saída em `dist`, pasta raiz do repositório |
| Variáveis | `VITE_API_URL` (`https://api.danfy.app` em produção) |
| Pages Functions | não usa |

Hoje o frontend é publicado assim que chega à `main`, enquanto o backend ainda espera a PR de release e o deploy. Com um repositório só, a mesma PR levaria os dois lados à `main` e o frontend sairia primeiro. Por isso a publicação passa a ser feita pelo CD.

- A comparação usa a tag do último deploy bem-sucedido de cada sistema, não a release anterior.
- A comparação ignora o campo `version` de `package.json` e `package-lock.json`. O Release Please altera esses arquivos em `api/` e `web/` a cada release; sem essa exceção, os dois pareceriam alterados sempre.
- O projeto atual da Pages é mantido. O deploy automático de produção é desligado e o CD publica com `wrangler pages deploy`.
- `VITE_API_URL`, única variável de build, passa a ser definida no CD. O build roda em `web/` com `npm run build` e publica `web/dist`.
- O frontend tem Environment próprio, `web-production`, com um token da Cloudflare restrito a Pages (DEC-012).
- Os builds da API e do frontend terminam antes do primeiro deploy. Se um deles falhar, nada é publicado.
- O backend precisa continuar compatível com a interface anterior, porque ela segue no ar durante o deploy.

Verificação em 2026-12-24: o build de `web/` com `VITE_API_URL=https://api.danfy.app` produz `index.html`, JS e CSS idênticos byte a byte aos servidos em `https://app.danfy.app`. A troca de esteira, sozinha, não altera o site.

## Troca Do Nome Do Repositório

Etapa independente. O GitHub redireciona links, issues, `clone`, `fetch` e `push`.

| Dependência | Efeito | Ação |
|---|---|---|
| Autorização do deploy no Tailscale | **quebra**: valida `repo:danzSTK/personal-finance-backend:environment:production` | criar a credencial do nome novo antes e trocar os secrets logo após renomear |
| Imagem no GHCR | nenhum: nome fixo em `IMAGE_NAME` | manter o nome da imagem |
| Allowlist do executor de deploy | nenhum enquanto a imagem não mudar | nenhuma |
| Links em docs e templates | redirecionados | atualizar depois |
| Clones e worktrees locais | redirecionados | `git remote set-url` |

Depois de renomear, executar `Production connectivity` pela `main` valida o acesso sem fazer deploy. O nome antigo nunca pode ser reutilizado, ou os redirecionamentos param.

## Volta

| Momento | Como voltar |
|---|---|
| Antes do merge da importação | fechar a PR |
| Depois do merge, antes de publicar | reverter o merge |
| Depois de publicar | religar o deploy automático da Pages no repositório antigo |
| Depois de arquivar | desarquivar o repositório antigo e repetir a linha anterior |
| Nome do repositório | renomear de volta e restaurar os secrets |

O repositório antigo só é arquivado após duas releases bem-sucedidas, uma delas somente de frontend.
