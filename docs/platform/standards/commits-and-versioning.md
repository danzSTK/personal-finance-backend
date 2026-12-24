---
area: platform
type: guide
status: current
last_reviewed: 2026-12-23
related:
  - ./README.md
  - ./board-workflow.md
  - ../ci-cd/continuous-delivery.md
---

# Tipo Da Mudança E Versão — Danfy

A Danfy tem **uma versão de produto**, `vMAJOR.MINOR.PATCH`, para backend e frontend. Esta regra vale para pessoas e agentes dos dois lados.

## O Que Define O Número

O merge em `develop` é squash, então o **título da PR** vira o commit que o Release Please lê. Os commits internos da branch não contam.

| Tipo no título | Quando usar | Versão |
|---|---|---|
| `fix` | corrige algo que o usuário ou consumidor da API já tinha | patch: `0.5.0` → `0.5.1` |
| `perf` | deixa algo existente mais rápido, sem mudar o resultado | patch |
| `revert` | desfaz uma mudança já publicada | patch |
| `feat` | o usuário passa a poder algo que não podia | minor: `0.5.1` → `0.6.0` |
| `refactor`, `chore`, `build` | muda o código ou as dependências sem efeito percebido | não gera |
| `docs`, `test`, `ci`, `style` | não muda o que roda em produção | não gera |

- **O número sobe uma vez por release**, pelo maior tipo acumulado. Dez `feat` na mesma release geram um minor. Para evitar versões demais, junte entregas antes de promover para `main`.
- **Tipo sem versão não segura código.** A mudança vai para produção junto com a próxima release.
- **O escopo não influencia o número.** `fix(web)` e `fix(auth)` geram o mesmo patch.

## Como Escolher

Responda nesta ordem e pare no primeiro "sim":

1. Só mudou documentação, teste, CI ou instrução de agente? `docs`, `test`, `ci` ou `chore`.
2. Mudou o que roda, mas ninguém percebe? `refactor`, `build` ou `chore`.
3. O usuário passa a poder algo novo? `feat`.
4. Só ficou mais rápido? `perf`.
5. Corrige ou ajusta o que já existia? `fix`.

Na dúvida entre `feat` e `fix`, use `fix`. O tamanho da mudança não importa: uma correção de 40 arquivos continua sendo `fix`.

## Casos Que Confundem

| Mudança | Tipo |
|---|---|
| Ajuste de layout, espaçamento, cor ou texto da tela | `fix` |
| Tela redesenhada com as mesmas funções | `fix` |
| Tela, filtro ou ação nova | `feat` |
| Formatação do código (Prettier) | `style` |
| Campo ou endpoint novo que habilita um recurso | `feat` |
| Endurecimento de segurança sem recurso novo | `fix` |
| Correção de vulnerabilidade em dependência de produção | `fix(deps)` |
| Atualização de rotina de dependência | `chore(deps)` |
| Migration de limpeza, sem efeito para o usuário | `chore` |
| Log, métrica ou alerta interno | `chore` |
| Workflow, scanner ou `.trivyignore` | `ci` |
| `AGENTS.md`, skill ou spec | `docs` |

`style` é formatação de código, nunca visual da tela.

**PR com mais de um tipo:** prefira separar. Se tudo fizer parte da mesma entrega, use o tipo de maior efeito para o usuário.

## Major E Mudança Incompatível

- `1.0.0` e qualquer major saem **somente por decisão do usuário**. Nenhum agente propõe major pelo tipo do commit.
- `!` (`feat!`, `fix!`) indica que quem usa a Danfy perde algo ou precisa agir. Exige confirmação do usuário antes de abrir a PR. Enquanto a versão for `0.x`, gera minor.
- Mudança de contrato entre a API e o próprio frontend não é incompatível para o usuário. Siga a [compatibilidade N/N+1](../../architecture/compatibility.md) e use o tipo normal. API, `web/` e `docs/integrations/` seguem na mesma issue e na mesma PR; como a API é publicada antes do frontend, ela precisa continuar compatível com a interface já publicada.

## Release Que Falhou No CD

A tag publicada é imutável, e o CD usa o código dela.

1. **Falha passageira** (rede, registry, provedor): reexecute o workflow da mesma release. Não crie versão.
2. **Falha que exige mudar código ou workflow:** faça a correção com o tipo correto, por exemplo `ci`, e **peça autorização ao usuário** para publicar um patch.
3. Com a correção na `main` e a autorização, force o patch por uma PR direta para `main` com um commit que tenha `Release-As: X.Y.Z` no corpo, usando merge commit. O squash apagaria essa linha.

Não troque o tipo para `fix` só para forçar uma versão. Foi o caso da `v0.4.1`, que existiu apenas para destravar o CD da `v0.4.0`.

## Validação Automática

O check `PR title` reprova formato inválido e `feat`, `fix` ou `perf` em PR que não altera arquivo do produto. Ele não sabe se a mudança é nova ou correção: essa escolha é de quem abre a PR.

Ao abrir a PR, o agente informa ao usuário o tipo escolhido e o efeito na versão.

## Frontend No Mesmo Repositório

O frontend vive em `web/`, no mesmo repositório da API. Ele usa a mesma regra, o mesmo check `PR title` e a mesma versão do produto: o Release Please atualiza também `web/package.json` e seu lockfile. Use o escopo `web` para mudança somente do frontend, por exemplo `fix(web)`; o escopo indica o lado alterado e não muda o número.

O repositório antigo `personal-finance-frontend` está congelado após a importação e não recebe mais mudanças.
