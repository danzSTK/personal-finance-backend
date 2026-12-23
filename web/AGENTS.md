# Personal Finance Frontend Instructions

## Project Context

This repository is the React + TypeScript frontend for **Danfy Finance** (personal finance workflows: `accounts`, `auth`, `budgets`, `categories`, `fiscal-notes`, `notifications`, and `transactions`). Build for trust, clarity, and efficiency: financial data must be easy to scan, actions must feel predictable, and errors must be explicit and recoverable.

## Stack

- Vite 8, React 19, TypeScript 5.
- React Router 6 for routing.
- TanStack Query for server state.
- Zustand for focused global client state.
- React Hook Form + Zod for forms and validation.
- Axios for HTTP (HttpOnly cookie session).
- Tailwind CSS v4 (`@import 'shadcn/tailwind.css'`), shadcn/ui v4 (`radix-rhea`, 55 primitivos em `src/shared/components/ui/`, sem duplicatas em `src/shared/lib/`), pacote unificado `radix-ui`, CVA e pacote `cn` (reexportado em `src/shared/lib/utils.ts`).
- `lucide-react` v1 for icons.
- IMask / react-imask for input masks.
- Vitest + Testing Library for automated tests.

## Antes de Planejar, Editar ou Revisar

1. Identifique todos os módulos envolvidos na tarefa (`src/features/<modulo>/`, `src/shared/`, `src/app/`).
2. Leia o `AGENTS.md` local de cada módulo envolvido (`src/features/<modulo>/AGENTS.md` e `src/shared/AGENTS.md`) antes de propor alterações ou comentários de revisão. **Toda tarefa que cria ou edita UI (especialmente exibição de valores monetários, inputs, seletores ou menus) DEVE ler `src/shared/AGENTS.md` e reutilizar os componentes padrão Danfy** — ignorar componentes críticos como `MoneyValue` quebra invariantes globais (ex.: vaza valores reais com o modo de privacidade ativo).
3. Leia o índice do módulo em `docs/<modulo>/README.md` e apenas os documentos específicos relevantes à tarefa.
4. Se a mudança alcançar outro módulo ou fronteira, leia também `docs/architecture/module-boundaries.md` e repita o processo no módulo afetado.
5. Instruções locais complementam as regras globais; restrições globais de segurança, Atomic Design, tokens e contratos de erro nunca podem ser relaxadas por instruções locais.

## Leitura Direcionada por Pastas de Contexto (Just-in-Time Routing)

Para evitar sobrecarga de contexto, **nunca leia todas as documentações de uma vez**. Consulte apenas a pasta correspondente ao escopo da tarefa:

| Se a tarefa envolver... | Consulte primeiro | O que contém |
| --- | --- | --- |
| **Visão geral e mapa de docs** | `docs/README.md` | Índice global, taxonomia de `status`/`type` e links dos módulos |
| **Fronteiras entre módulos / imports** | `docs/architecture/module-boundaries.md` | Limites entre `app`, `shared` e `features`, API pública e dívidas técnicas |
| **Erros de API, retries ou alertas** | `docs/architecture/api-error-handling.md` | Contrato `code`, parser tipado, `ApiErrorAlert`, field errors e toasts |
| **Identidade visual, tokens ou UX** | `docs/design-system/danfy-finance-design-system.md` | Danfy Dark, semântica financeira, componentes padrão, Apple HIG, WCAG 2.2 |
| **Componentes comuns e variantes M3** | `docs/design-system/material-3-reference.md` | Famílias Material 3, estados, espaçamento e mapeamento para Danfy |
| **Autenticação, sessão, perfil, settings, shell** | `src/features/auth/AGENTS.md` + `docs/auth/README.md` | Cookies HttpOnly, OAuth, verificação, providers, senha, perfil, shell |
| **Contas e templates visuais** | `src/features/accounts/AGENTS.md` + `docs/accounts/README.md` | Templates institucionais/customizados, saldo derivado, resumo por período |
| **Orçamentos mensais, Pacing e Saldo Livre** | `src/features/budgets/AGENTS.md` + `docs/budgets/README.md` | `/budgets`, `Safe-to-Spend`, Pacing, cópia mensal e `DashboardBudgetsWidget` |
| **Categorias de receita/despesa** | `src/features/categories/AGENTS.md` + `docs/categories/README.md` | Sistema vs. customizadas, subcategorias, metadados, arquivamento, merge |
| **Notas fiscais (NFC-e)** | `src/features/fiscal-notes/AGENTS.md` + `docs/fiscal-notes/README.md` | Leitor SEFAZ, `/fiscal-notes`, lista de compras e importação atômica |
| **Notificações e novidades (changelog)** | `src/features/notifications/AGENTS.md` + `docs/notifications/README.md` | `/notifications`, catálogo de releases e popup de novidades |
| **Transações, transferências e anexos** | `src/features/transactions/AGENTS.md` + `docs/transactions/README.md` | CRUD, filtros em URL, KPIs, transferências, confirmação e comprovantes |
| **Utilitários, erros ou UI compartilhados** | `src/shared/AGENTS.md` | Catálogo de componentes padrão Danfy, `MoneyValue`, `MoneyPrivacyToggle`, `useMoneyFormatter`, privacidade monetária, `DateOnly`, `CurrencyInput`, `src/shared/errors` |
| **Specs ativas ou históricas** | `docs/specs/<modulo>/<feature>/specs/` | Contratos de mudança (`requirements`, `design`, `tasks`, `decisions`) |

## Skills do Repositório

As skills canônicas ficam em `.agents/skills/` (espelhadas via symlink `.claude/skills -> ../.agents/skills`). Use a skill adequada ao tipo de tarefa:

- `spec-driven-development`: criar ou manter specs em `docs/specs/<modulo>/<feature>/specs/` antes e durante a implementação de features ou mudanças relevantes.
- `modular-documentation`: criar, atualizar ou revisar documentação viva modular em `docs/<modulo>/`, `docs/README.md`, `docs/architecture/module-boundaries.md` e `AGENTS.md` locais.
- `danfy-api-error-handling`: integrar ou revisar queries, mutations, parsers de erro, `apiErrorCodes.ts`, `applyApiFieldErrors`, `ApiErrorAlert` e recuperação UX.
- `frontend-design`: construir ou refinar telas e fluxos React + TypeScript respeitando Atomic Design, tokens Danfy, UX e TypeScript safety.
- `danfy-finance-design-system`: aplicar tokens Danfy Dark, semântica financeira, tipografia Inter, hierarquia de dashboard e acessibilidade WCAG 2.2.
- `material-3-ui-guidance`: auditar variantes, estados, espaçamento e comportamento de componentes comuns com base em Material 3 mapeado para tokens Danfy.
- `shadcn`: descobrir, inspecionar e atualizar primitivos via MCP e CLI v4 (`info --json`, `docs`, `search`, `list`, `view`, `add --dry-run/--diff`) e orientar composição Radix; as skills Danfy mantêm precedência sobre defaults genéricos.

## Architecture Rules

- Organize by feature first: `src/features/<feature>/{api,components,constants,hooks,schemas,stores,types,utils}`.
- Keep shared reusable building blocks under `src/shared/`. `src/shared/` must not grow new dependencies on `src/features/` (see registered debts in `docs/architecture/module-boundaries.md`).
- Use named exports; avoid default exports for project components and utilities.
- Keep one primary component per file.
- Use `index.ts` only for public feature exports. Do not export private stores, internals, or one-off helpers unless they are a real public API.
- Keep business logic out of presentation components when a hook, schema, or utility can own it more cleanly.

## Spec-Driven Development

- Follow `.agents/skills/spec-driven-development/SKILL.md` for every new feature, cross-module behavior, materially large change, or request explicitly framed as a feature.
- Before implementation, inspect every affected module's `AGENTS.md`, live docs (`docs/<modulo>/`), error/design-system docs, and backend integration contract (`personal-finance-backend:docs/integrations/<recurso>/`).
- Create or update `docs/specs/<module>/<feature>/specs/{requirements,design,tasks,decisions}.md`.
- Do not implement feature code until `requirements.md`, `design.md`, and `tasks.md` are reviewed or explicitly approved by the user.
- Keep the spec alive during implementation. Stop and update it before continuing whenever a business rule, API contract, cross-module impact, or material UX/design decision changes.
- Narrowly scoped bug fixes or mechanical refactors do not require a full spec unless they reveal a broader product decision.

## Modular Live Documentation

- Follow `.agents/skills/modular-documentation/SKILL.md` whenever creating, updating, reviewing, or reorganizing documentation, and whenever an implementation changes flows, decisions, backend operations, dependencies, components, or module invariants.
- Keep implementation contracts under `docs/specs/<module>/<feature>/specs/` and implemented behavior under `docs/<module>/{README.md,concepts/,flows/,decisions/,components/,reference/}`.
- Keep `docs/<module>/README.md` and `src/features/<module>/AGENTS.md` synchronized in the same delivery whenever behavior, endpoints, state ownership, boundaries, or invariants change.
- Each decision under `docs/<module>/decisions/` is its own file with `Problema`, `Decisão`, and `Consequência`; contradicting decisions must explicitly supersede previous ones (`supersedes` / `superseded-by`).
- Mark documents `status: current` only when confirmed by implemented code or an active backend contract.

## Atomic Design

Component hierarchy is mandatory for `src/features/*/components` and `src/shared/components`:

- `atoms`: primitive UI elements only (native HTML/SVG, Tailwind, CVA, basic local UI state). Must not import custom components, call APIs, or contain business logic.
- `molecules`: small combinations of atoms with simple UI state. Must not import organisms/templates/pages, call APIs, or use global state.
- `organisms`: complete UI sections. May compose atoms/molecules, use hooks, handle mutations, and own local workflow state.
- `templates`: layout structures and slots only. No real data fetching or business rules.
- `pages`: route-level composition with real data, URL params, page state, and template usage.

Lower levels must not import higher levels.

## TypeScript Safety

- Do not use `any`; `as any` is prohibited.
- Use `unknown` rarely and narrow it immediately with type guards.
- Parse API error shapes strictly through `src/shared/errors` helpers.
- Prefer discriminated unions, Zod schema inference, and small narrow functions over broad assertions.
- Put routes, endpoints, query keys, event names, and error codes in shared constants instead of magic strings.
- Invalid parsing returns explicit safe fallbacks (`null` or typed defaults) instead of fabricating data.

## State, Data, Money, and Temporal Contracts

- **Server state:** TanStack Query for queries/mutations; invalidate the smallest practical query key after writes.
- **Client state:** Zustand only for focused global UI/session-adjacent state; keep stores small and scoped.
- **URL state:** persist user-facing filters, search terms, sort order, pagination, selected periods, and shareable view parameters in the URL query string.
- **Forms:** React Hook Form + Zod; validate early, disable invalid submissions, preserve values on error, and show human-readable field errors.
- **Money:** represent and submit monetary values as safe integer cents (`amountCents`, `initialBalanceCents`); never use floating-point math for money; display values with the `numeric` utility for tabular numbers. **Toda exibição de valores monetários em leitura DEVE usar `<MoneyValue />` (`@/shared/components/atoms/MoneyValue`, com `scope="balance"` para saldos/totais agregados/KPIs e `scope="detail"` para valores operacionais) ou `useMoneyFormatter` (`@/shared/hooks/useMoneyPrivacy`) para strings (`title`/`aria-label`); nunca use `formatCurrencyFromCents` diretamente em JSX de leitura (reserve-o para `CurrencyInput`, `resolveApiError` e utilitários internos), sob risco de vazar valores com o modo de privacidade ativo.**
- **DateOnly vs. Instant:**
  - Treat backend `DateOnly` fields (`transactions.date`, `dateFrom`, `dateTo`, `projectedUntil`) as civil-date strings in `YYYY-MM-DD`. Never convert them to `Date`, ISO datetime, or UTC via `toISOString()` before sending to the API; use `src/shared/utils/dateOnly.ts`.
  - Treat backend `Instant` fields (`createdAt`, `updatedAt`, `effectiveAt`, `deletedAt`, `archivedAt`) as ISO 8601 UTC timestamps, converting to local timezone for display only.

## API Error Handling

- Follow `.agents/skills/danfy-api-error-handling/SKILL.md` and `docs/architecture/api-error-handling.md`.
- Keep stable backend codes in `src/shared/errors/apiErrorCodes.ts`; branch on `code` and use HTTP status only as fallback.
- Never expose raw backend messages, codes, paths, or technical identifiers in product copy.
- Use `ApiErrorAlert` for blocking form/query failures, `applyApiFieldErrors` for `VALIDATION_ERROR.details.fields`, and `showApiErrorToast` only for brief non-blocking feedback.

## UI, UX, and Color Governance

- Follow `docs/design-system/danfy-finance-design-system.md` (Apple HIG-first UX, WCAG 2.2 baseline) and `docs/design-system/material-3-reference.md` (M3 component families mapped to Danfy tokens).
- **Reutilização obrigatória de componentes padrão Danfy:** antes de criar qualquer exibição monetária, seletor, menu, input especializado, busca, sheet ou estado de erro, consulte o catálogo em `src/shared/AGENTS.md` e reutilize `MoneyValue` (toda exibição monetária em leitura), `useMoneyFormatter` (strings/tooltips/`aria-label` monetários), `MoneyPrivacyToggle`, `MonthYearPicker`, `DateOnlyPicker`, `CurrencyInput`, `MaskedInput`, `ResponsiveActionMenu` (todos os menus `⋮`), `ExpandableSearch`, `ApiErrorAlert`, `ErrorState`, `CategoryCombobox`/`CategoryVisualBadge` (`@/features/categories`), `Sheet` bottom-up no mobile (`side={isMobile ? 'bottom' : 'right'}`, `rounded-t-3xl`) e botões `h-11 rounded-xl` em rodapés de formulários/diálogos.
- Design mobile-first with visible system status (loading, pending, empty, error, recovery), keyboard accessibility, and safe confirmations for destructive actions.
- Prefer inline UI for non-blocking details, sheets/drawers for contextual creation/editing, and modals only for focused decisions or destructive confirmations.
- Do not hardcode `#...`, `rgb(...)`, `rgba(...)`, inline `hsl(...)`, or raw Tailwind palette utilities (`text-slate-*`, `bg-violet-*`, `border-red-*`, etc.) in product UI.
- Use semantic Tailwind v4 tokens from `src/index.css`: `app-*`, `brand*`, `state-income`, `state-expense`, `state-warning`, `state-info`, and `destructive` (use `destructive` for errors and risky actions, never `state-expense`).
- Never depend on color alone for financial meaning; pair color with signs (`+`/`-`), labels, or icons.

### Tooling shadcn/ui v4 (MCP + CLI)

- **Servidores MCP configurados:**
  - **Claude Code:** `.mcp.json` na raiz do repositório (`npx shadcn@latest mcp`).
  - **Codex:** bloco `[mcp_servers.shadcn]` em `~/.codex/config.toml` (`command = "npx"`, `args = ["shadcn@latest", "mcp"]`).
- **Comandos críticos da CLI v4 (`4.23.1+`):**
  - `npx shadcn@latest info --json` — diagnóstico do projeto (framework, Tailwind, base, aliases e componentes instalados).
  - `npx shadcn@latest docs <componente>` — documentação, árvore de composição e exemplos oficiais.
  - `npx shadcn@latest search` / `list` / `view` — busca e inspeção de itens no registry antes de adicionar ou implementar manualmente.
  - `npx shadcn@latest add <componente> --dry-run` / `--diff` / `--view` — **obrigatório** antes de atualizar componentes customizados para preservar tokens Danfy Dark e acessibilidade.
- **Precedência:** a skill `shadcn` e o MCP orientam descoberta, CLI v4 e composição Radix; `danfy-finance-design-system`, `frontend-design` e `material-3-ui-guidance` prevalecem para tokens **Danfy Dark**, governança de cores, **Atomic Design**, Apple HIG e WCAG 2.2.

## File, Naming, and Commit Conventions

- Components: `PascalCase.tsx`; Hooks: `useThing.ts`; Stores: `thing.store.ts`; Constants: `UPPER_SNAKE_CASE`.
- Import aliases: `@/` maps to `src/`, with `@/features` and `@/shared` as common roots.
- Use Conventional Commits in Portuguese with `<type>(<scope>): <description>` (e.g., `feat(transactions)`, `fix(auth)`, `docs(categories)`).

## Tipo da Mudança e Versão

Regra completa e casos que confundem: `personal-finance-backend:docs/platform/standards/commits-and-versioning.md`. Leia antes de definir o título de uma PR. A versão é uma só para backend e frontend, e quem define o número é o **tipo no título da PR**.

- `fix` e `perf` geram patch; `feat` gera minor; `refactor`, `chore`, `build`, `docs`, `test`, `ci` e `style` não geram versão.
- **Ajuste de layout, espaçamento, cor ou texto da tela é `fix`.** `style` é formatação de código, nunca visual.
- Use `feat` somente quando o usuário passa a poder algo que não podia: tela, filtro ou ação nova. Redesenhar uma tela com as mesmas funções é `fix`. Na dúvida, use `fix`.
- Mudança só de documentação, teste ou instrução de agente nunca usa `feat` nem `fix`.
- Major e `!` exigem confirmação do usuário. Nunca troque o tipo para forçar ou evitar uma versão.
- Ao abrir a PR, informe ao usuário o tipo escolhido e o efeito na versão.

## Board e Issues

Regra completa: `personal-finance-backend:docs/platform/standards/board-workflow.md`. O board [Danfy Personal Finance App](https://github.com/users/danzSTK/projects/1) reúne o trabalho de backend, frontend e infra.

- Toda issue nova entra no board com `Priority`, `Module` e tipo nativo (`Bug`, `Feature`, `Task`). A adição automática não cobre este repositório: use `gh project item-add 1 --owner danzSTK --url <url-da-issue>`. Prioridade fica somente no board, nunca em label.
- Mova para `In Progress` ao começar e para `In Review` quando a PR estiver pronta. `Done` é automático ao fechar a issue.
- No máximo 2 issues em `In Progress`; havendo duas, avise antes de começar outra.
- A branch padrão deste repositório é `main`: em PR para `develop`, `Closes #<numero>` é ignorado. Feche a issue manualmente depois do merge.
- Sem acesso ao board (escopo `project` do `gh`), informe o usuário em vez de pular a etapa.

## Quality Checks

- Run `npm run lint` after meaningful TypeScript or React changes.
- Run `npm test` to verify affected unit and integration tests.
- Run `npm run build` when changes affect routing, config, shared types, or cross-feature behavior.
- Do not commit secrets or edit `.env` values casually.
