---
area: shared
feature: money-privacy-mode
type: spec-tasks
status: implemented
last_reviewed: 2026-12-09
related:
  - ./requirements.md
  - ./design.md
  - ./decisions.md
---

# Tarefas — Modo de Privacidade de Valores Monetários

## Wave 1 — Fundação Compartilhada (`src/shared/`)
- [x] 1. Criar `src/shared/stores/moneyPrivacy.store.ts` com Zustand `persist` (`danfy:money-privacy`), `shouldMaskMoney`, validação resiliente de storage e sync entre abas via evento `storage`.
- [x] 2. Criar `src/shared/hooks/useMoneyPrivacy.ts` com `useIsMoneyMasked`, `useMoneyPrivacy`, `useMoneyFormatter` e helpers puros de sinal + máscara (`R$ ****`).
- [x] 3. Criar `src/shared/components/atoms/MoneyValue.tsx` e `src/shared/components/molecules/MoneyPrivacyToggle.tsx` com acessibilidade WCAG 2.2 e tokens Danfy Dark.
- [x] 4. Escrever testes unitários para store, hook, `MoneyValue` e `MoneyPrivacyToggle`.

## Wave 2A — Superfícies de Controle e Dashboard (`src/features/auth/`)
- [x] 5. Atualizar `DashboardPage.tsx` para usar `MoneyValue` (`scope="balance"` em KPIs/totais e `scope="detail"` em últimas transações) e adicionar `MoneyPrivacyToggle` no cabeçalho desktop e no `MobileSummaryCard`.
- [x] 6. Atualizar `AuthAppShell.tsx` para adicionar `MoneyPrivacyToggle` na sidebar desktop (expandida e recolhida) e item de alternância rápida no sheet `"Mais"` mobile.
- [x] 7. Implementar a tela real `SettingsPreferencesPage.tsx` (Switch + seleção de nível `all` vs. `balances` + preview ao vivo + nota de escopo por dispositivo) e refletir resumo dinâmico em `SettingsOverviewPage.tsx` (e ajustar subtítulo de `Preferências` em `SettingsNav.tsx`).
- [x] 8. Adicionar/atualizar testes de `SettingsPreferencesPage`, `DashboardPage` e `AuthAppShell`.

## Wave 2B — Migração de `accounts` e `transactions`
- [x] 9. Migrar `AccountSummaryCard.tsx`, `AccountsPage.tsx`, `AccountCard.tsx` e `AccountFormSheet.tsx` para `MoneyValue` (`scope="balance"`), preservando `CurrencyInput`.
- [x] 10. Migrar `TransactionKpiCard.tsx`, `TransactionsKpiGrid.tsx`, `BalanceAdjustmentSheet.tsx` e `BalanceAdjustmentPreview.tsx` (`scope="balance"`), e `TransactionsTable.tsx`, `TransactionDetailsSheet.tsx` e `TransactionDeleteDialog.tsx` (`scope="detail"`).
- [x] 11. Adicionar/atualizar testes em `accounts` e `transactions` cobrindo ocultação total e parcial (`balances`).

## Wave 2C — Migração de `budgets` e `fiscal-notes`
- [x] 12. Migrar `BudgetSummaryHero.tsx`, `DashboardBudgetsWidget.tsx`, `BudgetItemCard.tsx`, `BudgetProgressBar.tsx` (incluindo `title`/`aria-label`), `BudgetFormSheet.tsx`, `BudgetDeleteDialog.tsx` e `CopyBudgetsDialog.tsx` com escopos `balance`/`detail`.
- [x] 13. Migrar `FiscalNotesKpiGrid.tsx` (`scope="balance"` nos 3 KPIs monetários, mantendo contagem visível) e todos os componentes de detalhe de `fiscal-notes` (`FiscalNotesTable`, `FiscalNoteSummaryCard`, `FiscalNoteDetailsSheet`, `FiscalNoteReaderSheet`, `FiscalNoteTotalsCard`, `FiscalNotePaymentsList`, `FiscalNoteItemRow`, `FiscalNoteDivergenceAlert`, `FiscalNotesActiveFiltersBar`) com `scope="detail"`.
- [x] 14. Adicionar/atualizar testes em `budgets` e `fiscal-notes` cobrindo `all` vs. `balances`, preço unitário e não-vazamento em `title`/`aria-label`.

## Wave 3 — Documentação Viva Modular e Qualidade Final
- [x] 15. Atualizar `src/shared/AGENTS.md`, `src/features/auth/AGENTS.md`, `docs/auth/README.md`, `docs/auth/components/shell-and-settings.md`, `docs/auth/flows/authenticated-shell-routing.md` e `docs/architecture/module-boundaries.md`.
- [x] 16. Rodar `npm run lint`, `npm test` e `npm run build` com zero erros/warnings.
- [x] 17. Testar ponta a ponta no navegador Orca (desktop e mobile) contra o ambiente real e corrigir eventuais achados.

## Wave 5 — Refinamentos de Design Feedback (UX & `/transactions`)
- [x] 18. `AuthAppShell`: mover alternância de privacidade desktop da barra lateral para dentro do menu do perfil (junto a `Configurações` e `Sair`) e atualizar testes e docs de `auth`.
- [x] 19. `DashboardPage` (`MobileSummaryCard`): posicionar o `MoneyPrivacyToggle` ao lado esquerdo do `R$` do saldo no mobile.
- [x] 20. `SettingsPreferencesPage`: remover subtítulo abaixo de `Preferências`, encurtar descrição do switch para `"Substitui valores em reais por R$ **** neste navegador."`, enxugar descrições dos níveis de alcance (`all` / `balances`) e exibir opções de alcance + pré-visualização somente quando `isHidden === true`.
- [x] 21. `TransactionsTable` (`TransactionDayDivider`): exibir o total líquido diário no divisor de cada data usando `<MoneyValue scope="balance" />` (desktop `align="between"` e mobile `align="center"` com data + total centralizados), respeitando a privacidade e a semântica financeira.
