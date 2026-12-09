---
area: shared
feature: money-privacy-mode
type: spec-design
status: approved
last_reviewed: 2026-12-09
related:
  - ./requirements.md
  - ./tasks.md
  - ./decisions.md
  - ../../../../architecture/module-boundaries.md
  - ../../../../design-system/danfy-finance-design-system.md
  - ../../../../design-system/material-3-reference.md
---

# Design Técnico — Modo de Privacidade de Valores Monetários

## 1. Arquitetura e Fronteiras entre Módulos

A solução reside na camada transversal `src/shared/`, preservando integralmente o grafo acíclico definido em `docs/architecture/module-boundaries.md` (`app -> features -> shared`):

- `src/shared/` **não** importa nada de `src/features/*` nem de `src/app/`.
- Todas as features (`auth`, `accounts`, `budgets`, `transactions`, `fiscal-notes`) consomem apenas os primitivos e hooks públicos de `src/shared/`.
- Nenhuma requisição HTTP é criada ou alterada; nenhum erro novo de API é introduzido.

## 2. Estado Global de Dispositivo (`src/shared/`)

### 2.1 Store Zustand — `src/shared/stores/moneyPrivacy.store.ts`

```ts
export type MoneyPrivacyLevel = 'all' | 'balances'
export type MoneyPrivacyScope = 'balance' | 'detail'

export const MONEY_PRIVACY_STORAGE_KEY = 'danfy:money-privacy'
export const MASKED_MONEY_VALUE = 'R$ ****'
export const MASKED_MONEY_ARIA_LABEL = 'Valor oculto'
```

- **Estado persistido (`localStorage` via `zustand/middleware` `persist`):**
  - `isHidden: boolean` (default `false`)
  - `privacyLevel: MoneyPrivacyLevel` (default `'all'`)
- **Ações:**
  - `toggleHidden(): void`
  - `setHidden(isHidden: boolean): void`
  - `setPrivacyLevel(level: MoneyPrivacyLevel): void`
- **Resiliência de storage:** wrapper seguro de `localStorage` (`try/catch` em `getItem`/`setItem`/`removeItem`) + validação defensiva dos valores lidos (`typeof isHidden === 'boolean'`, `privacyLevel === 'all' || privacyLevel === 'balances'`) para evitar quebra com JSON corrompido ou modo privado restrito.
- **Sincronização entre abas:** listener registrado em `window.addEventListener('storage', ...)` para `event.key === MONEY_PRIVACY_STORAGE_KEY`, aplicando o novo estado na store com validação segura (ou resetando para defaults se `event.newValue === null`).
- **Função pura centralizada:**
  ```ts
  export const shouldMaskMoney = (
    isHidden: boolean,
    privacyLevel: MoneyPrivacyLevel,
    scope: MoneyPrivacyScope = 'detail'
  ): boolean => {
    if (!isHidden) return false
    if (privacyLevel === 'all') return true
    return scope === 'balance'
  }
  ```

### 2.2 Hook de Conveniência — `src/shared/hooks/useMoneyPrivacy.ts`

- `useIsMoneyMasked(scope: MoneyPrivacyScope = 'detail'): boolean`: seletor granular em `useMoneyPrivacyStore` que retorna apenas o booleano calculado via `shouldMaskMoney`, evitando re-renders desnecessários quando `privacyLevel` muda com `isHidden === false`.
- `useMoneyPrivacy()`: expõe `{ isHidden, privacyLevel, toggleHidden, setHidden, setPrivacyLevel }`.
- `useMoneyFormatter()`: expõe formatadores reativos para casos que exigem `string` (ex.: `aria-label`, `title`, textos compostos ou callbacks passados a helpers como `formatSignedTransactionAmount`):
  - `isMasked(scope?: MoneyPrivacyScope): boolean`
  - `formatCents(cents: number | null | undefined, options?: FormatMoneyOptions): string`
  - `formatCustom(value: number, formatter: (value: number) => string, options?: { scope?: MoneyPrivacyScope }): string`
  - `formatAccessibleCents(cents: number | null | undefined, scope?: MoneyPrivacyScope): string` (retorna `'valor oculto'` quando mascarado).

### 2.3 Helper de Formatação Pura — `src/shared/utils/moneyPrivacy.utils.ts` (ou integrado ao módulo)

Centraliza a formatação de sinal + valor (visível ou mascarado), evitando duplicação entre `MoneyValue` e `useMoneyFormatter`:

- `sign?: 'none' | 'plus' | 'minus' | 'auto'` (default `'none'`)
- `minusChar?: '-' | '−'` (default `'-'`)
- `signSpacing?: 'space' | 'none'` (default `'space'`)
- Regras de sinal:
  - Quando `sign === 'none'`:
    - Visível: `formatCurrencyFromCents(cents)`.
    - Mascarado: se `(cents ?? 0) < 0`, retorna `${minusChar}${MASKED_MONEY_VALUE}` (ex.: `-R$ ****`); caso contrário, retorna `MASKED_MONEY_VALUE` (`R$ ****`).
  - Quando `sign === 'plus'`:
    - Visível: `+${space}${formatCurrencyFromCents(Math.abs(cents ?? 0))}` (ou preserva valor positivo).
    - Mascarado: `+${space}${MASKED_MONEY_VALUE}` (`+ R$ ****` ou `+R$ ****`).
  - Quando `sign === 'minus'`:
    - Visível: `${minusChar}${space}${formatCurrencyFromCents(Math.abs(cents ?? 0))}`.
    - Mascarado: `${minusChar}${space}${MASKED_MONEY_VALUE}` (`- R$ ****` ou `− R$ ****`).
  - Quando `sign === 'auto'`:
    - `> 0` => `+`, `< 0` => `minusChar`, `=== 0` => sem sinal.

## 3. Componentes Compartilhados (Atomic Design)

### 3.1 `src/shared/components/atoms/MoneyValue.tsx`

Folha tipográfica de exibição de valores monetários:
- Renderiza `<span>` com classe `numeric` (`cn('numeric', className)`).
- Props: `cents?: number | null | undefined`, `formattedValue?: string`, `scope?: MoneyPrivacyScope` (default `'detail'`), `sign`, `minusChar`, `signSpacing`, `className`.
- Quando mascarado:
  - Renderiza o texto mascarado (com sinal preservado quando aplicável).
  - Define `aria-label={MASKED_MONEY_ARIA_LABEL}` (para leitores de tela não lerem `"R cifrão asterisco asterisco..."`) e `data-money-masked="true"`.
- Quando visível:
  - Renderiza o valor formatado normalmente e `data-money-masked="false"`.

### 3.2 `src/shared/components/molecules/MoneyPrivacyToggle.tsx`

Componente reutilizável de alternância rápida (1 clique):
- Usa `Button` (`@/shared/components/ui/button`) + `Eye` / `EyeOff` (`lucide-react`).
- Variantes de superfície:
  - `variant="icon"`: botão ícone compacto (`h-10 w-10` ou `h-11 w-11`, `rounded-full` ou `rounded-xl`) para cabeçalho do Dashboard desktop e card de saldo mobile.
  - `variant="sidebar"`: botão para `AuthAppShell` desktop com suporte a `isCollapsed` (expandido mostra ícone + `"Ocultar valores"` / `"Mostrar valores"`; recolhido centraliza o ícone com `title` e `aria-label`).
- Semântica acessível: `type="button"`, `aria-pressed={isHidden}`, `aria-label={isHidden ? 'Mostrar valores monetários' : 'Ocultar valores monetários'}`, `title` coerente.

## 4. Superfícies de Controle por Rota

| Rota / Componente | Posicionamento | Controle |
| --- | --- | --- |
| `/dashboard` (`DashboardPage.tsx`) — Desktop | Cabeçalho superior junto ao seletor de período | `<MoneyPrivacyToggle variant="icon" />` |
| `/dashboard` (`DashboardPage.tsx`) — Mobile | `MobileSummaryCard`, alinhado ao título `"Saldo atual em contas"` | `<MoneyPrivacyToggle variant="icon" size="sm" />` |
| Shell autenticado (`AuthAppShell.tsx`) — Desktop | Sidebar lateral, bloco utilitário próximo ao `NotificationsBellPopover` | `<MoneyPrivacyToggle variant="sidebar" isCollapsed={isCollapsed} />` |
| Shell autenticado (`AuthAppShell.tsx`) — Mobile | Sheet `"Mais"`, item de ação rápida antes de `"Configurações"` | `MobileMoreMenuItem` com `Eye`/`EyeOff` e descrição dinâmica |
| `/settings/preferences` (`SettingsPreferencesPage.tsx`) | Card dedicado `"Privacidade de valores"` | `Switch` principal + `RadioGroup` (`Todos os valores monetários` vs. `Apenas saldos e totais`) + preview ao vivo + badge/nota `"Salvo apenas neste dispositivo"` |
| `/settings` (`SettingsOverviewPage.tsx`) | Linha `"Preferências do app"` | Valor dinâmico (`'Oculto'`, `'Saldos ocultos'` ou `'Padrão'`) |

## 5. Inventário de Migração por Módulo e Escopo (`balance` vs. `detail`)

### 5.1 `auth` (Dashboard + Shell + Settings)
- `DashboardPage.tsx`:
  - `scope="balance"`: Saldo atual (`MobileSummaryCard` + `MetricCard`), Entradas do mês, Saídas do mês, Despesas pendentes, Receitas pendentes.
  - `scope="detail"`: `LatestTransactionItem` (valor da transação individual).
  - Ampliar `DashboardMetric.value`, `MobileSummaryCardProps.*Value`, `PendingAlertsGridProps.*Value` para `ReactNode` (mantendo estados `'Carregando'` / `'Não carregado'` visíveis como texto normal).
- `AuthAppShell.tsx`: adicionar `MoneyPrivacyToggle` na sidebar e item de toggle rápido no sheet `"Mais"`.
- `SettingsPreferencesPage.tsx` e `SettingsOverviewPage.tsx`: implementar preferências de privacidade.

### 5.2 `accounts`
- `AccountSummaryCard.tsx`: ampliar `value: ReactNode`.
- `AccountsPage.tsx`: `scope="balance"` para saldo atual total e saldo previsto total.
- `AccountCard.tsx`: `scope="balance"` para saldo atual, saldo previsto, saldo inicial, entradas e saídas mensais da conta.
- `AccountFormSheet.tsx`: `scope="balance"` para texto informativo de saldo atual da conta em edição (enquanto `CurrencyInput` de saldo inicial continua visível).

### 5.3 `transactions`
- `TransactionKpiCard.tsx`: ampliar `value: ReactNode`.
- `TransactionsKpiGrid.tsx`: `scope="balance"` para todos os KPIs agregados (Receitas, Despesas, Saldo previsto, Pendentes, Efetuadas, Total e Saldo atual das contas).
- `BalanceAdjustmentSheet.tsx` e `BalanceAdjustmentPreview.tsx`: `scope="balance"` para saldos atual/alvo/resultante e delta no fluxo de ajuste de saldo (enquanto `CurrencyInput` permanece visível).
- `TransactionsTable.tsx`, `TransactionDetailsSheet.tsx`, `TransactionDeleteDialog.tsx`: `scope="detail"` para o valor da transação (usando `MoneyValue` ou `useMoneyFormatter` no texto da confirmação de exclusão).

### 5.4 `budgets`
- `BudgetSummaryHero.tsx`: ampliar `SummaryMetricTile.value: ReactNode`; aplicar `scope="balance"` em todos os totais agregados do hero (`safeToSpendCents`, `operationalBalanceCents`, `pendingExpensesCents`, `unspentBudgetsCents`, `totalBudgetedCents`, `projectedSafeToSpendCents`, `pendingIncomeCents`, `reserveBalanceCents`, `totalSpentEffectiveCents`, `totalCommittedPendingCents`, `totalConsumedCents`, `netVarianceCents`, `plannedBalanceCents`, `plannedOutflowCents`).
- `DashboardBudgetsWidget.tsx`:
  - `scope="balance"`: `safeToSpendCents`, `operationalBalanceCents`, `committedTotalCents`, `reserveBalanceCents`, `netVarianceCents`, `totalBudgetedCents`, `totalConsumedCents`, `plannedBalanceCents`, `pendingIncomeCents`, `plannedOutflowCents`.
  - `scope="detail"`: itens de alerta por categoria (`consumed` / `limitCents`).
- `BudgetItemCard.tsx`: `scope="detail"` para todos os valores do card e subcategorias (`exceededCents`, `remainingCents`, `dailyAllowanceCents`, `consumedTotalCents`, `limitCents`, `averageTicketCents`, `allocatedCents`, `unallocatedCents`).
- `BudgetProgressBar.tsx`: `scope="detail"` para legenda (`pagos`/`pendentes`), `title` (`breakdownHint`) e `aria-label` sem vazar valores quando mascarado.
- `BudgetFormSheet.tsx`, `BudgetDeleteDialog.tsx`, `CopyBudgetsDialog.tsx`: `scope="detail"` para textos auxiliares de limite/disponível/não alocado (`CurrencyInput` permanece visível).

### 5.5 `fiscal-notes`
- `FiscalNotesKpiGrid.tsx`: ampliar `KpiItem.value: ReactNode`; `scope="balance"` para `Total pago`, `Descontos` e `Tributos aprox.`; manter `Notas fiscais` (contagem) sempre visível.
- `FiscalNotesTable.tsx`, `FiscalNoteSummaryCard.tsx`, `FiscalNoteDetailsSheet.tsx`, `FiscalNoteReaderSheet.tsx`, `FiscalNoteTotalsCard.tsx`, `FiscalNotePaymentsList.tsx`, `FiscalNoteItemRow.tsx` (incluindo `formatFiscalNoteUnitPrice` via `formattedValue`), `FiscalNoteDivergenceAlert.tsx`, `FiscalNotesActiveFiltersBar.tsx`: `scope="detail"`.

### 5.6 Intencionalmente preservados sem máscara
- `src/shared/components/atoms/CurrencyInput.tsx`
- `src/shared/errors/resolveApiError.ts`
- `src/shared/utils/formatters.ts` (funções puras permanecem puras!)

## 6. Estratégia de Testes

- **Unitários (`src/shared/`):**
  - `moneyPrivacy.store.test.ts`: defaults, `toggleHidden`, `setHidden`, `setPrivacyLevel`, `shouldMaskMoney`, persistência em `localStorage`, fallback com JSON corrompido, sincronização via `StorageEvent`.
  - `MoneyValue.test.tsx`: visível vs. oculto, `scope="balance"` vs. `scope="detail"` nos dois níveis (`all`/`balances`), preservação de sinais (`+`, `-`, `−`, negativo em `sign="none"`), `formattedValue`, `aria-label="Valor oculto"` e ausência dos dígitos no DOM.
  - `MoneyPrivacyToggle.test.tsx`: alternância, `aria-pressed`, `aria-label`, variantes `icon` e `sidebar` (expandida/recolhida).
- **Integração nas features:**
  - `SettingsPreferencesPage.test.tsx`: interação com `Switch`, `RadioGroup` (`all` vs. `balances`), preview ao vivo e persistência.
  - Testes direcionados em `BudgetProgressBar`, `DashboardPage`, `FiscalNotesActiveFiltersBar` / `FiscalNoteItemRow` e `TransactionsTable` / `TransactionsKpiGrid` validando `all` vs. `balances` e zero vazamento em `aria-label`/`title`.
- **Verificação E2E real no navegador Orca:**
  - Testar o app rodando com backend real em desktop e mobile, validando Dashboard, Sidebar, Menu Mais, Settings > Preferências, Contas, Orçamentos, Transações, Notas Fiscais, F5/reload e inspeção do DOM/localStorage.

## 7. Impacto Documental

- `src/shared/AGENTS.md`: adicionar `MoneyValue`, `MoneyPrivacyToggle` e `useMoneyPrivacy`/`useMoneyFormatter` no catálogo obrigatório de componentes padrão Danfy e nas regras monetárias.
- `src/features/auth/AGENTS.md`, `docs/auth/README.md`, `docs/auth/components/shell-and-settings.md` e `docs/auth/flows/authenticated-shell-routing.md`: documentar os controles de privacidade no shell, Dashboard e a página real `/settings/preferences`.
- `docs/architecture/module-boundaries.md`: registrar `src/shared/stores/` (`moneyPrivacy.store.ts`) na camada `shared`.
