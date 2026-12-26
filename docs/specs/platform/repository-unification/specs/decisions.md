---
area: platform
feature: repository-unification
type: spec-decisions
status: current
last_reviewed: 2026-12-23
related:
  - ./requirements.md
  - ./design.md
  - ./tasks.md
---

# Unificação Do Frontend E Do Backend — Decisões

## DEC-001 - Um Repositório Com Projetos Independentes

Status: proposed

Decision:
Manter `api/`, `web/` e `sefaz-relay/` lado a lado, sem ferramenta de monorepo e sem código compartilhado.

Reason:
Uma pessoa mantém os dois lados, que mudam juntos quando o contrato muda. Repositórios separados compensam com times, ritmos ou permissões diferentes, o que não ocorre aqui.

Impact:
CI e deploy precisam distinguir as pastas alteradas.

## DEC-002 - Versão Única De Produto

Status: accepted (2026-12-23)

Decision:
Usar uma versão para API e interface. Cada lado só é publicado quando muda.

Alternatives:
- **Versões separadas (`web-v1.8.0` e `api-v1.3.0`):** mostram exatamente o que mudou, mas exigem dois changelogs, duas PRs de release e uma tabela de compatibilidade.
- **Versão única com deploy sempre dos dois lados:** mais simples, mas recria a API por mudança visual.

Reason:
As versões já são mantidas alinhadas à mão, e a tela de novidades já mostra uma versão de produto. O usuário final vê um produto só.

Impact:
Após uma release só de interface, produção pode ter interface `v0.5.1` e API `v0.5.0`. É o estado esperado; a versão de cada lado precisa ser consultável.

## DEC-003 - Renomear O Repositório Em Etapa Separada

Status: proposed

Decision:
Renomear somente depois da unificação estável, mantendo o nome da imagem no GHCR.

Reason:
A troca afeta a autorização do deploy. Fazer as duas mudanças juntas dificultaria identificar a causa de uma falha.

## DEC-004 - Sem Prévia Da Interface Por PR

Status: accepted (2026-12-23)

Decision:
O CD publica somente produção. A prévia que a Cloudflare Pages gera hoje em cada PR do frontend deixa de existir.

Reason:
O mantenedor não usa a prévia, e mantê-la exigiria publicar cada PR pelo CD.

Impact:
A validação visual acontece no ambiente local antes do merge.

## DEC-005 - Unificar Antes Da Recuperação De Senha

Status: accepted (2026-12-23)

Decision:
Executar a unificação antes da #190.

Reason:
A #190 altera API e interface. Com o repositório único, ela usa uma issue e uma PR.

## DEC-006 - Nome Do Repositório

Status: accepted (2026-12-23)

Decision:
O repositório passa a se chamar `danfy` na Fase 6. "Personal Finance App" fica na descrição.

Reason:
É o nome da marca, combina com `danfy.app` e `danfy-infra`, é curto e não limita o produto.

## DEC-007 - Merge Da PR De Release É A Aprovação De Produção

Status: accepted (2026-12-23)

Decision:
Não exigir revisor no Environment `production`. O merge da PR de release publica direto.

Reason:
Uma pessoa mantém o projeto. Uma segunda aprovação repetiria a mesma decisão.

Impact:
Nenhum agente faz merge da PR de release sem autorização explícita do usuário.

## DEC-008 - CI Obrigatória Na `develop` E Na `main`

Status: accepted (2026-12-23)

Decision:
A ruleset das duas branches exige o job final `CI`. A mudança é feita antes da unificação, porque independe dela.

Reason:
Os agentes entregam na `develop`, que hoje aceita merge com CI vermelha.

## DEC-009 - O Tipo No Título Da PR Define A Versão

Status: accepted (2026-12-23)

Decision:
Backend e frontend seguem a mesma regra de tipos: `fix` e `perf` geram patch, `feat` gera minor e os demais não geram versão. A versão `1.0.0` só sai por decisão do usuário. Um check valida o título da PR.

Reason:
O squash usa o título da PR como commit, e é ele que o Release Please lê. A `v0.4.1` e parte do histórico mostram versões e mudanças de número causadas por tipo errado ou por release travada, sem mudança no produto.

## DEC-010 - Importação, CI E Instruções Na Mesma PR

Status: accepted (2026-12-23)

Decision:
A importação, os jobs de `web/`, a configuração do Release Please e a divisão das instruções entram em uma PR, com commits separados e merge commit.

Reason:
Nenhum commit da `develop` fica com o frontend sem teste ou com agentes lendo regras do outro projeto. O merge commit já é necessário para preservar o histórico, e mantém o SHA da importação usado em `last-release-sha`.

Impact:
É a única exceção à política de squash. A branch não pode sofrer rebase, porque o SHA mudaria. A volta é um `git revert -m 1` do merge.

## DEC-011 - Skills De Mesmo Nome Ficam Separadas

Status: accepted (2026-12-23)

Decision:
`spec-driven-development` e `modular-documentation` continuam com uma versão em `api/` e outra em `web/`, em vez de serem fundidas na raiz.

Reason:
O conteúdo é específico de cada projeto (caminhos, templates e validação). Quem inicia em uma pasta não vê a skill da outra, então não há conflito de nome.

Impact:
Mudança de processo comum às duas precisa ser feita nas duas.

## DEC-012 - Cada Sistema Tem O Próprio Registro De Deploy

Status: accepted (2026-12-24)

Decision:
O CD descobre o último deploy de cada sistema pelos registros de deploy do GitHub, um Environment por sistema: `sefaz-relay-production`, `production` e `web-production`.

Reason:
O registro já existe, guarda a tag e o resultado e não depende de arquivo ou tag extra para manter. O frontend não pode usar o Environment `production`, porque o último deploy da API seria confundido com o dele.

Impact:
Rollback feito fora do CD não muda o registro. O token da Cloudflare fica isolado dos secrets de acesso à VM.

## Questões Abertas

Nenhuma.
