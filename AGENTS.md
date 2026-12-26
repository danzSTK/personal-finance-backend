# Danfy - Agent Instructions

Repositório único do Danfy (finanças pessoais multi-tenant). Reúne três projetos lado a lado, cada um com instruções, skills, CI e deploy próprios. Não há workspaces nem código compartilhado entre eles.

## Regra Zero: Leia as Instruções do Projeto

Antes de planejar, editar ou revisar arquivos:

- em `api/` ou `sefaz-relay/`: leia `api/AGENTS.md`;
- em `web/`: leia `web/AGENTS.md`.

O `AGENTS.md` mais próximo complementa este arquivo; restrições de segurança e limites arquiteturais de nenhum deles são relaxados pelo outro. Se houver conflito não resolvido, informe antes de prosseguir.

Se o agente foi iniciado na raiz, as skills dos projetos não aparecem na lista de skills: abra `<projeto>/.agents/skills/<nome>/SKILL.md` diretamente. O recomendado é iniciar o agente dentro da pasta do projeto (`api/` ou `web/`); assim ele recebe este arquivo, as instruções e as skills do projeto.

## Mapa do Repositório

| Pasta | Projeto e stack | Instruções | Skills | Docs | Deploy |
|---|---|---|---|---|---|
| `api/` | API e worker do backend: Node 24, NestJS 11, TypeScript, PostgreSQL, Redis, BullMQ, Cloudflare R2 | `api/AGENTS.md` | `api/.agents/skills/` | `docs/` (backend e contratos HTTP em `docs/integrations/`) | VM (API e worker, imagem no GHCR) |
| `web/` | Frontend: Vite 8, React 19, TypeScript, TanStack Query, Tailwind v4, shadcn/ui | `web/AGENTS.md` | `web/.agents/skills/` | `web/docs/` | Cloudflare Pages |
| `sefaz-relay/` | Relay HTTP regional para consulta de NFC-e na SEFAZ (parte do backend) | `api/AGENTS.md` | `api/.agents/skills/` | `docs/` (`docs/fiscal-notes/`) | Vercel |

Pastas e arquivos de raiz comuns: `docs/` (documentação do backend, specs e padrões do repositório), `sql/`, `scripts/`, `docker-compose*.yml`, `.github/`.

## Idioma

Responda em português por padrão.

## Contrato Entre API e Interface

Mudança de contrato HTTP entre a API e a interface entra na **mesma issue e na mesma PR**, com `api/`, `web/` e `docs/integrations/` juntos. A API é publicada antes do frontend e a interface anterior continua no ar durante o deploy: a API deve permanecer compatível com a interface já publicada (compatibilidade N/N+1, `docs/architecture/compatibility.md`).

## Board e Issues

Regra completa: `docs/platform/standards/board-workflow.md`. O board [Danfy Personal Finance App](https://github.com/users/danzSTK/projects/1) reúne o trabalho de backend, frontend e infra. O repositório `personal-finance-frontend` foi congelado após a importação para `web/`: issues e PRs de frontend são abertas neste repositório.

- Toda issue nova entra no board com `Priority`, `Module` e tipo nativo (`Bug`, `Feature`, `Task`). Prioridade fica somente no board, nunca em label.
- Mova para `In Progress` ao começar e para `In Review` quando a PR estiver pronta. `Done` é automático ao fechar a issue.
- No máximo 2 issues em `In Progress`; havendo duas, avise antes de começar outra.
- Sem acesso ao board (escopo `project` do `gh`), informe o usuário em vez de pular a etapa.

## Tipo da Mudança e Versão

Regra completa e casos que confundem: `docs/platform/standards/commits-and-versioning.md`. Leia antes de definir o título de uma PR. A versão é uma só para backend e frontend, e quem define o número é o **tipo no título da PR**.

- `fix` e `perf` geram patch; `feat` gera minor; `refactor`, `chore`, `build`, `docs`, `test`, `ci` e `style` não geram versão.
- Use `feat` somente quando o usuário passa a poder algo que não podia. Na dúvida entre `feat` e `fix`, use `fix`. Ajuste de layout é `fix`; `style` é formatação de código.
- Mudança só de CI, documentação, teste ou instrução de agente nunca usa `feat` nem `fix`.
- Major e `!` exigem confirmação do usuário. Nunca troque o tipo para forçar ou evitar uma versão.
- O escopo não influencia a versão. Use `web` para mudança somente do frontend (`fix(web)`).
- Ao abrir a PR, informe ao usuário o tipo escolhido e o efeito na versão.

## Pull Requests e Vínculo com Issues

- Toda PR que resolve uma issue deve seguir `.github/PULL_REQUEST_TEMPLATE.md` e incluir `Closes #<numero>` na seção `## Issue vinculada`.
- A branch padrão do repositório no GitHub é `develop`. Em PR para `develop`, `Closes #<numero>` na descrição vincula a PR no painel `Development` da issue e a fecha no merge. Issue fechada significa "integrada em `develop`", não "em produção".
- Uma PR vincula no máximo 10 issues; acima disso, divida a entrega. Confirme o vínculo antes de marcar a PR pronta com `gh pr view <PR> --json closingIssuesReferences`.
- Em PR direto para `main` (hotfix), o GitHub ignora `Closes #<numero>`: feche a issue manualmente depois do merge e leve a correção para `develop`.
- Releases e tags `v*` são criadas somente pelo Release Please a partir de `main`. Nunca crie release ou tag manualmente: a interface e o `gh release create` partem da branch padrão (`develop`) e publicariam código não promovido.
- **Não** crie outra branch quando o trabalho já estiver em um worktree/branch existente; use `gh issue develop <N> --base develop --name <branch>` apenas se ainda não existir branch criada para a issue.
- **Política de merge (obrigatória, sem alternativas):**
  - PRs de feature/fix/chore/docs → `develop`: sempre **Squash and Merge**, com título em Conventional Commits seguido de `(#<PR>)`. Nunca use rebase merge ou merge commit nesse fluxo, mesmo que a branch tenha commits organizados.
  - `develop` → `main`: sempre **merge commit** (`Merge pull request #<PR> from <owner>/develop`). Nunca squash nem rebase nesse fluxo.
  - O merge só acontece com aprovação do usuário.

## Commits

- Use Conventional Commits em português com `<type>(<scope>): <description>`.
- Prefira escopos de módulo ou bounded context, como `feat(assets)`, `fix(auth)` e `docs(accounts)`; `web` para mudança somente do frontend.
- Escolha o tipo pelo efeito na versão do produto, conforme `docs/platform/standards/commits-and-versioning.md`.
- Mantenha a descrição concisa, em minúsculas, sem ponto final, e separe contextos independentes de código/docs em commits distintos.
- Nunca faça commit de segredos (`.env`, tokens, chaves, cookies, dumps com dados pessoais).

## Skills Comuns

Ficam em `.agents/skills/` (espelhadas por `.claude/skills`). As skills de cada projeto estão listadas no `AGENTS.md` dele.

- `danfy-issues`: classificar, redigir e publicar issues do GitHub (informando o lado afetado: `api`, `web` ou ambos).
- `the-fool`: crítica estruturada (devil's advocate, pre-mortem) de specs, designs e decisões.
- `typescript-pro`: tipos avançados (utility types, discriminated unions, branded types, type guards).
- `debugging-wizard`: investigação de bugs por hipóteses, stack traces e correlação de logs.
- `spec-miner`: extração de comportamento a partir de código legado ou pouco documentado (útil antes de escrever specs/`AGENTS.md`).

`the-fool`, `typescript-pro`, `debugging-wizard` e `spec-miner` são skills genéricas de terceiros (MIT, copiadas de `jeffallan/claude-skills`, com `LICENSE` em cada pasta) e complementares: **em qualquer conflito, os `AGENTS.md` e as skills Danfy prevalecem**.

`spec-driven-development` e `modular-documentation` existem em `api/.agents/skills/` e em `web/.agents/skills/`, com conteúdo próprio de cada projeto; use a do projeto em que está trabalhando.
