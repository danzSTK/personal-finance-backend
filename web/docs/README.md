---
area: documentation
type: index
status: current
last_reviewed: 2026-12-22
related:
  - ./architecture/module-boundaries.md
  - ./architecture/api-error-handling.md
  - ./design-system/danfy-finance-design-system.md
  - ./design-system/material-3-reference.md
  - ./accounts/README.md
  - ./auth/README.md
  - ./budgets/README.md
  - ./categories/README.md
  - ./fiscal-notes/README.md
  - ./notifications/README.md
  - ./transactions/README.md
---

# Documentação — Danfy Finance Frontend

Este índice organiza toda a documentação viva, arquitetural, de design system e de especificações do frontend (`web/`). Os caminhos desta pasta são relativos a `web/`; a documentação e os contratos do backend ficam em `../docs/`.

## Mapa de Leitura Rápida

### Arquitetura e Plataforma Frontend
- [Limites entre Módulos (`module-boundaries.md`)](./architecture/module-boundaries.md) — Fronteiras entre `app`, `shared` e `features`, API pública via `index.ts` e dívidas técnicas registradas.
- [Tratamento de Erros da API (`api-error-handling.md`)](./architecture/api-error-handling.md) — Contrato estável por `code`, parser tipado em `src/shared/errors`, validação de campos e superfícies UX.

### Design System e UX
- [Danfy Finance Design System](./design-system/danfy-finance-design-system.md) — Tokens Danfy Dark, semântica financeira, tipografia Inter, Apple HIG e WCAG 2.2.
- [Material 3 Reference](./design-system/material-3-reference.md) — Famílias de componentes Material 3, variantes, estados, espaçamento e mapeamento para tokens Danfy.

### Módulos de Domínio (Documentação Viva)
Cada módulo segue a estrutura modular A1 (`README.md`, `concepts/`, `flows/`, `decisions/`, `components/`, `reference/`) e possui instruções locais em `src/features/<modulo>/AGENTS.md`:

- [Módulo `accounts`](./accounts/README.md) — Contas financeiras, templates institucionais/personalizados, saldo derivado, filtro de período e resumo detalhado.
- [Módulo `auth`](./auth/README.md) — Autenticação por cookies HttpOnly, OAuth Google, verificação de e-mail, sessões, providers, alteração de senha, perfil/avatar, configurações (incluindo privacidade monetária local em `/settings/preferences`) e shell autenticado.
- [Módulo `budgets`](./budgets/README.md) — Orçamentos mensais de despesas (`/budgets`), painel adaptativo `Safe-to-Spend` (`CURRENT` / `PAST` / `FUTURE`), Pacing em 4 estados com ordenação por urgência, barra em 2 camadas + marcador do dia, hierarquia Pai → Subcategorias, trava suave retroativa, cópia mensal idempotente e `DashboardBudgetsWidget` na `/dashboard`.
- [Módulo `categories`](./categories/README.md) — Categorias e subcategorias em 2 níveis de receitas e despesas (sistema e personalizadas), herança visual, reorganização sem DnD, arquivamento sem cascata, exclusão e merge pesquisável (incluindo proteção de orçamentos vinculados).
- [Módulo `fiscal-notes`](./fiscal-notes/README.md) — Leitor de NFC-e (SEFAZ multi-UF) via câmera, foto ou chave/URL, página dedicada `/fiscal-notes` com busca/filtros/KPIs, lista de compras vinculada 1:1 a despesas (`EXPENSE`), importação atômica e desvínculo.
- [Módulo `notifications`](./notifications/README.md) — Central de Notificações (`/notifications`), catálogo estático de novidades/releases (com vídeo loop/GIF e fallbacks visuais), Popover desktop na sidebar, entrada no menu Mais mobile e popup automático de release sincronizado com `POST /users/me/changelog-seen`.
- [Módulo `transactions`](./transactions/README.md) — Lançamentos (`INCOME`, `EXPENSE`, `TRANSFER`, `ADJUSTMENT`), filtros em URL (incluindo `includeSubcategories` e seletores hierárquicos), exibição `Pai › Subcategoria`, totais diários nos divisores por data, KPIs, confirmação de pendências, integração NFC-e e galeria de anexos.

### Especificações (Contratos de Mudança)
- `docs/specs/<modulo>/<feature>/specs/` — Contratos de Spec-Driven Development (`requirements.md`, `design.md`, `tasks.md`, `decisions.md`) governados pela skill `spec-driven-development`.
  - [Orçamentos Mensais, Pacing e Safe-to-Spend (`budgets/monthly-budgets`)](./specs/budgets/monthly-budgets/specs/requirements.md) — Spec completa (`requirements.md`, `design.md`, `tasks.md`, `decisions.md`).
  - [Modo de Privacidade de Valores Monetários (`shared/money-privacy-mode`)](./specs/shared/money-privacy-mode/specs/requirements.md) — Spec completa (`requirements.md`, `design.md`, `tasks.md`, `decisions.md`).
  - [Tratamento de Indisponibilidade 503 (`shared/service-unavailable-handling`)](./specs/shared/service-unavailable-handling/specs/requirements.md) — Spec completa (`requirements.md`, `design.md`, `tasks.md`, `decisions.md`).
  - [Teto de R$ 1 Bilhão e Códigos 422 de Limite de Valores (`transactions/amount-limits`)](./specs/transactions/amount-limits/specs/requirements.md) — Spec completa (`requirements.md`, `design.md`, `tasks.md`, `decisions.md`).

## Convenções de Metadados (`status` e `type`)

Todos os documentos vivos em `docs/` iniciam com frontmatter YAML canônico conforme `.agents/skills/modular-documentation/references/frontmatter-spec.md`:

| `status` | Significado |
| --- | --- |
| `draft` | Proposta ou rascunho ainda não consolidado no código implementado |
| `current` | Fonte ativa e canônica confirmada pelo código e contratos backend vigentes |
| `historical` | Registro útil preservado como contexto; não normativo para novas entregas |
| `deprecated` | Conteúdo substituído; não deve orientar novas mudanças |

Em specs (`docs/specs/**`), `approved` também é válido para contratos revisados antes/durante a implementação.

| `type` | Finalidade |
| --- | --- |
| `index` | Índice global (`docs/README.md`) ou de módulo (`docs/<modulo>/README.md`) |
| `concept` | Conceito de domínio/UI, modelo mental, estados e ownership |
| `flow` | Fluxo ponta a ponta, rotas, estados de tela e tabela de consumo backend |
| `decision` | Decisão arquitetural/UX atômica (`Problema`, `Decisão`, `Consequência`) |
| `component` | Composição por Atomic Design, dono de estado e fronteiras de dependência |
| `reference` | Matriz consolidada de rotas, endpoints, query keys, erros e gaps |

## Como Manter Esta Documentação

- Atualize a documentação viva em `docs/<modulo>/` e o `AGENTS.md` local na mesma entrega sempre que mudar fluxos, contratos, decisões ou componentes-chave.
- Use links relativos apenas dentro de `web/`. Para referenciar contratos do backend, cite o caminho `../docs/<caminho>` (relativo a `web/`) em texto, sem link Markdown.
- Marque decisões substituídas com `decision-status: superseded` e link reverso `superseded-by`.
