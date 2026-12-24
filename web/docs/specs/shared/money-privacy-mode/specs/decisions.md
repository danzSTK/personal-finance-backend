---
area: shared
feature: money-privacy-mode
type: spec-decisions
status: approved
last_reviewed: 2026-12-09
related:
  - ./requirements.md
  - ./design.md
  - ./tasks.md
---

# Decisões — Modo de Privacidade de Valores Monetários

## DEC-001 — Centralizar a ocultação via componente `<MoneyValue />` e hook `useMoneyFormatter` em `src/shared/`

Status: accepted

Problem:
O repositório possui ~155 pontos de exibição de valores monetários espalhados em ~33 arquivos. Espalhar condicionais manuais (`isHidden ? 'R$ ****' : formatCurrencyFromCents(...)`) geraria alto acoplamento e risco de esquecimento; ocultar apenas com CSS blur vazaria dígitos no DOM, `title` e `aria-label`; ler estado Zustand dentro da função pura `formatCurrencyFromCents` não inscreveria componentes React em re-renders e quebraria `CurrencyInput` e testes puros.

Decision:
Manter `formatCurrencyFromCents` como função pura e criar um primitivo semântico `<MoneyValue />` + hook `useMoneyFormatter` backed por uma store Zustand em `src/shared/stores/moneyPrivacy.store.ts`.

Consequences:
Toda regra de máscara, sinal e acessibilidade vive em um único lugar; telas apenas declaram intenção semântica (`cents`, `scope`, `sign`); `CurrencyInput` e `resolveApiError` continuam usando `formatCurrencyFromCents` puro sem interferência.

## DEC-002 — Dois níveis de privacidade (`all` e `balances`) com toggle rápido binário

Status: accepted

Problem:
Parte dos usuários quer esconder todos os valores monetários em ambientes públicos, enquanto outros querem ocultar apenas saldos/patrimônio agregado sem perder a visualização de transações individuais ou limites de orçamento durante o uso diário. Expor múltiplos checkboxes no toggle rápido aumentaria a carga cognitiva.

Decision:
Manter o controle rápido (Dashboard, Sidebar e menu `"Mais"`) como toggle binário de 1 clique (`isHidden`), e oferecer em `/settings/preferences` o seletor de alcance com 2 níveis: `'all'` (padrão, todos os valores monetários) e `'balances'` (apenas saldos e totais agregados), mapeados pela prop semântica `scope?: 'balance' | 'detail'` em `<MoneyValue />`.

Consequences:
Experiência imediata no dia a dia com controle fino em Preferências; arquitetura já nasce preparada para futuros níveis sem refatorar novamente os consumidores.

## DEC-003 — Preferência global por dispositivo em `localStorage` sem separação por `userId`

Status: accepted

Problem:
Precisamos decidir se a preferência em `localStorage` deve ser vinculada ao `userId` autenticado ou valer para o dispositivo/perfil do navegador como um todo.

Decision:
Armazenar uma única chave `danfy:money-privacy` no `localStorage` válida para todo o navegador/dispositivo, sincronizada entre abas via evento `storage`, sobrevivendo a logout e troca de conta.

Consequences:
Evita piscar valores reais antes de `GET /users/me` responder (leitura síncrona no primeiro frame), não grava identificadores de usuário no `localStorage` após logout, age de forma fail-safe em computadores compartilhados/de trabalho e mantém `src/shared/` 100% desacoplado de `src/features/auth/`.

## DEC-004 — Máscara fixa `R$ ****` preservando sinais (`+`/`-`) e cor semântica

Status: accepted

Problem:
Máscaras proporcionais ao tamanho do número (ou blur CSS) revelam a ordem de grandeza do patrimônio. Remover cor e sinal dificulta distinguir rapidamente entradas de saídas.

Decision:
Usar a máscara fixa `R$ ****` (sem revelar ordem de grandeza), preservando cor semântica (`state-income`/`state-expense`) e sinais (`+`, `-`, `−`), além de manter visíveis percentuais, barras de progresso e contagens.

Consequences:
Protege a magnitude absoluta dos valores mantendo a leitura rápida de saúde financeira e respeitando a regra WCAG de não depender apenas de cor.

## DEC-005 — Posicionamento de `MoneyValue` em `shared/components/atoms`

Status: accepted

Problem:
Na convenção estrita de Atomic Design, `atoms` não acessam estado de negócio ou APIs, mas `MoneyValue` lê a store global de preferência visual (`useMoneyPrivacyStore`).

Decision:
Manter `MoneyValue` em `src/shared/components/atoms/MoneyValue.tsx` como folha tipográfica de apresentação (análogo a primitivos sensíveis a tema/media-query, sem chamadas de API ou lógica de domínio) e `MoneyPrivacyToggle` em `src/shared/components/molecules/MoneyPrivacyToggle.tsx`.

Consequences:
Permite que `molecules` (como `BudgetProgressBar`, `BudgetSummaryHero`, `FiscalNotesKpiGrid`, `BalanceAdjustmentPreview` e `FiscalNoteItemRow`) importem `MoneyValue` sem violar a hierarquia `atoms -> molecules -> organisms`.
