---
area: platform
feature: repository-unification
type: spec-requirements
status: draft
last_reviewed: 2026-12-23
related:
  - ./design.md
  - ./tasks.md
  - ./decisions.md
---

# Unificação Do Frontend E Do Backend — Requisitos

> **Rascunho.** Nada pode ser movido antes da aprovação do usuário e do fechamento das questões abertas em [decisions.md](./decisions.md).

## Objetivo

Reunir `personal-finance-frontend` e `personal-finance-backend` em um repositório, mantendo cada projeto com sua pasta, suas instruções, suas skills, sua CI e seu deploy.

## Problema

- Mudança de contrato exige issue e PR espelhadas nos dois repositórios.
- 66 arquivos do frontend citam o repositório do backend, e as skills dependem do clone vizinho `../personal-finance-backend`.
- As versões divergem (backend `0.4.3`, frontend `0.4.2`) e o `package.json` do frontend está fixo em `1.0.0`.
- O frontend não tem CI.

## Escopo

- Frontend em `web/`, com histórico preservado.
- Regras comuns na raiz; regras e skills de cada projeto na própria pasta.
- CI por pasta, release única e deploy ordenado.
- Arquivamento do repositório antigo do frontend.
- Troca do nome do repositório, como etapa separada e opcional.

## Fora De Escopo

- Nx, Turborepo ou workspaces npm.
- Código compartilhado entre `api/` e `web/`.
- Unir o `danfy-infra`, que é privado enquanto este repositório é público.
- Mudança de comportamento da API ou da interface.
- Prévia da interface por PR.

## Requisitos

- **R1:** `git log -- web/<arquivo>` mostra o histórico anterior à unificação.
- **R2:** referências `#N` importadas do frontend não apontam para issues do backend nem as fecham.
- **R3:** um agente iniciado em `api/` ou `web/` recebe as regras comuns e as da pasta, sem as regras nem as skills da outra pasta.
- **R4:** um agente iniciado na raiz é instruído a ler o `AGENTS.md` da pasta antes de editá-la.
- **R5:** mudança só em `web/` não executa os testes do backend, e vice-versa, sem deixar check obrigatório pendente.
- **R6:** uma release que não altera o backend não recria os containers de produção.
- **R7:** a publicação segue a ordem relay, backend e frontend; cada um só começa depois que o anterior alterado está saudável.
- **R8:** a primeira release unificada não lista o histórico antigo do frontend no changelog.
- **R9:** até o arquivamento, é possível voltar a publicar o frontend pelo repositório antigo.

## Critérios De Aceite

- Uma PR que altera `api/` e `web/` passa pela CI dos dois.
- Uma PR só de `web/` pode chegar à `main` sem bypass de administrador.
- Uma release só de frontend publica o site e mantém o digest do backend em produção.
- O teste de descoberta de instruções passa em Claude Code, OMP e Antigravity CLI.
