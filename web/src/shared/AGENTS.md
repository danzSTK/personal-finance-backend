# Módulo `shared` — Instruções Locais

Este diretório concentra infraestrutura transversal, primitivos de UI (Atomic Design + Shadcn/Radix), tratamento centralizado de erros de API, utilitários de dinheiro/datas e configurações compartilhadas entre todos os módulos do frontend.

## Documentação Obrigatória

Antes de planejar, editar ou revisar código em `src/shared/`, leia:
- `docs/architecture/module-boundaries.md` — Fronteiras entre `app`, `shared` e `features` e dívidas técnicas registradas (`DT-01`).
- `docs/architecture/api-error-handling.md` — Contrato central de erros da API (`src/shared/errors/`).
- `docs/design-system/danfy-finance-design-system.md` — Tokens Danfy Dark, tipografia e acessibilidade.
- `docs/design-system/material-3-reference.md` — Referência de componentes Material 3.

## Regras de Fronteira e Invariantes

- **Direção estrita de dependência:** `src/shared/` **não deve importar** de `src/features/*` nem de `src/app/`. A única exceção existente é a dívida técnica registrada `DT-01` em `src/shared/config/axios.ts`; nunca amplie esse acoplamento.
- **Erros da API (`src/shared/errors/`):** todo código estável do backend deve ser registrado em `apiErrorCodes.ts`, parseado via `parseApiError.ts` e resolvido via `resolveApiError.ts` com copy acionável em português (sem expor `message` bruto do backend). Use `ApiErrorAlert` para falhas bloqueantes, `applyApiFieldErrors` para `VALIDATION_ERROR.details.fields` e `showApiErrorToast` apenas para feedback breve não bloqueante.
- **Contrato `DateOnly` (`src/shared/utils/dateOnly.ts` e `DateOnlyPicker` / `MonthYearPicker`):** opere estritamente sobre strings civis `YYYY-MM-DD` e objetos `YearMonth`, sem `new Date(...).toISOString()` nem shifts de fuso horário.
- **Contrato monetário (`MoneyValue`, `useMoneyFormatter`, `CurrencyInput`, `formatCurrencyFromCents`):** trate dinheiro sempre como inteiros seguros em centavos e aplique a classe `.numeric` para tabular numbers. Toda exibição de valores monetários em leitura DEVE usar `<MoneyValue />` (`@/shared/components/atoms/MoneyValue`, com `scope="balance"` para saldos/KPIs agregados e `scope="detail"` para valores operacionais) ou `useMoneyFormatter` (`@/shared/hooks/useMoneyPrivacy`) quando precisar de strings (`title`, `aria-label`, textos compostos), preservando sinais e evitando vazamento de dígitos no DOM quando mascarados (`R$ ****`). Reserve `formatCurrencyFromCents` puro para `CurrencyInput`, `resolveApiError` e utilitários internos.
- **Estado local de privacidade monetária (`src/shared/stores/moneyPrivacy.store.ts`):** persiste `isHidden` e `privacyLevel` (`'all' | 'balances'`) exclusivamente na chave `danfy:money-privacy` do `localStorage` (escopo por dispositivo/perfil do navegador, com sincronização entre abas via evento `storage` e fallback seguro), sem qualquer dependência de `auth` ou chamadas ao backend.
- **Atomic Design e fonte única de verdade UI:** respeite `atoms` → `molecules` → `organisms` (sem importar níveis superiores). Todos os 55 primitivos Shadcn/Radix (`radix-rhea`) vivem exclusivamente em `src/shared/components/ui/*` (incluindo `toast.tsx` harmonizado com `organisms/Toaster.tsx`, `use-toast.ts` e `showApiErrorToast.ts`, conforme DEC-005). `src/shared/lib/` contém apenas `utils.ts` reexportando `cn` do pacote `cn` — nunca recrie duplicatas de primitivos em `src/shared/lib/`.
- **Primitivos `src/shared/components/ui/` (estilo `radix-rhea`, MCP/Skill `shadcn` + CLI v4):** utilize o pacote unificado `radix-ui`, `cn` (`@/shared/lib/utils`) e `lucide-react` v1. Consulte o MCP `shadcn`, a skill `shadcn` e `npx shadcn@latest info --json` / `docs <componente>` / `search` / `view` antes de adicionar componentes. Antes de atualizar qualquer primitivo já customizado em `src/shared/components/ui/`, execute obrigatoriamente `npx shadcn@latest add <componente> --dry-run` e `--diff` (ou `--view`) para preservar tokens Danfy Dark, acessibilidade (ex.: `closeDisabled`, `hideCloseButton` e rótulo `"Fechar"` de `DialogContent`, `CardTitle` em `<h3>`, `CardDescription` em `<p>`), variantes de dimensão sem seletores `data-[...]:` de especificidade `(0,2,0)` (`sheetVariants` via `cva` em `sheet.tsx` e condicional de largura em `alert-dialog.tsx`, conforme DEC-007) e precedência de `danfy-finance-design-system`, `frontend-design` e `material-3-ui-guidance` sobre defaults genéricos do shadcn.
- **Menus de opções (`ResponsiveActionMenu`):** todo menu de ações/opções (`⋮` / `MoreVertical` / `EllipsisVertical`) em cards, linhas de tabela ou cabeçalhos de página deve usar `@/shared/components/molecules/ResponsiveActionMenu` (nunca `DropdownMenu` isolado em telas mobile). No desktop (`>= 768px`) renderiza `DropdownMenu` ancorado; no mobile (`< 768px`, via `useIsMobile()`) abre `Sheet` de baixo para cima (`side="bottom"`, `rounded-t-3xl`, linhas agrupadas com `min-h-12` e `safe-area-inset-bottom`).
- **Atenção a `src/shared/config/env.ts`:** atualmente `auth.api.ts` usa `VITE_API_URL ?? VITE_API_BASE_URL || 'http://localhost:3000'` diretamente e não consome `env.ts` (que tem fallback divergente `http://localhost:8080/api`). Não altere URLs base sem reconciliar ambos.

## Catálogo de Componentes Padrão Danfy (Reutilização Obrigatória)

Antes de implementar qualquer seletor, menu, input especializado, busca, sheet ou estado de erro/carregamento em uma feature, **verifique e reutilize obrigatoriamente** os componentes padrão já existentes abaixo (nunca recrie variações locais fora do padrão):

| Necessidade de UI | Componente padrão | Caminho de importação | Regra de uso |
| --- | --- | --- | --- |
| Seletor/navegador de mês (`YYYY-MM`) | `MonthYearPicker` | `@/shared/components/molecules/MonthYearPicker` | Obrigatório para trocar competência (já inclui botões de mês anterior/próximo no padrão Danfy — não crie setas/toggles manuais). |
| Seletor de data civil (`YYYY-MM-DD`) | `DateOnlyPicker` | `@/shared/components/molecules/DateOnlyPicker` | Obrigatório para campos `DateOnly` sem conversão para `Date` UTC. |
| Campo monetário (centavos) | `CurrencyInput` | `@/shared/components/atoms/CurrencyInput` | Obrigatório para entrada de valores em R$ (opera em inteiros `*Cents`). |
| Exibição de valor monetário em leitura | `MoneyValue` | `@/shared/components/atoms/MoneyValue` | Obrigatório para renderizar valores monetários com `.numeric` e máscara de privacidade (`scope="balance"` para saldos/KPIs agregados; `scope="detail"` para valores operacionais). Para strings (`title`/`aria-label`), use `useMoneyFormatter` (`@/shared/hooks/useMoneyPrivacy`). |
| Alternância de privacidade monetária | `MoneyPrivacyToggle` | `@/shared/components/molecules/MoneyPrivacyToggle` | Controle rápido (1 clique) para ocultar/mostrar valores (`variant="icon"` em cabeçalhos/cards; `variant="sidebar"` na sidebar desktop). |
| Campo com máscara | `MaskedInput` | `@/shared/components/atoms/MaskedInput` | Wrapper padrão sobre IMask com tokens Danfy. |
| Menu de opções / ações (`⋮`) | `ResponsiveActionMenu` | `@/shared/components/molecules/ResponsiveActionMenu` | Obrigatório para menus de ação em cards, tabelas e cabeçalhos (desktop `DropdownMenu`, mobile `Sheet` de baixo para cima). |
| Busca expansível em listas | `ExpandableSearch` | `@/shared/components/molecules/ExpandableSearch` | Padrão para barras de busca compactas em cabeçalhos de listagem. |
| Erro bloqueante de API / formulário | `ApiErrorAlert` | `@/shared/components/molecules/ApiErrorAlert` | Obrigatório junto a `resolveApiError` para falhas inline recuperáveis. |
| Estado de erro de tela / painel | `ErrorState` | `@/shared/components/molecules/ErrorState` | Estado de erro completo com ação de retry. |
| Carregamento / spinner | `Loading`, `Spinner` | `@/shared/components/molecules/Loading`, `@/shared/components/atoms/Spinner` | Use skeletons para painéis e `Spinner`/`Loader2` em botões pending. |
| Seletor e badge de categoria | `CategoryCombobox`, `CategoryHierarchyCommand`, `CategoryVisualBadge` | `@/features/categories` | Obrigatórios em qualquer feature que selecione ou exiba categorias/subcategorias. |
| Formulário / detalhe / filtro em drawer | `Sheet` (`side={isMobile ? 'bottom' : 'right'}`) | `@/shared/components/ui/sheet` + `@/shared/hooks/use-mobile` | No mobile (`< 768px`), sheets contextuais abrem **de baixo para cima** (`side="bottom"`, `rounded-t-3xl`), nunca deslizando pela lateral. |
| Botões de rodapé em Sheet / Dialog | `Button` (`h-11 rounded-xl`) | `@/shared/components/ui/button` | Alvo de toque padrão no mobile em rodapés de formulários e confirmações. |

