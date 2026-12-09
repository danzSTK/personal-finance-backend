---
area: shared
feature: money-privacy-mode
type: spec-requirements
status: approved
last_reviewed: 2026-12-09
related:
  - ./design.md
  - ./tasks.md
  - ./decisions.md
  - ../../../../architecture/module-boundaries.md
  - ../../../../design-system/danfy-finance-design-system.md
  - ../../../../auth/README.md
---

# Requisitos — Modo de Privacidade de Valores Monetários (Por Dispositivo)

## 1. Objetivo e Contexto

Permitir que o usuário oculte valores monetários exibidos na interface da Danfy Finance com um clique rápido, preservando a discrição em ambientes compartilhados ou públicos (ex.: trabalho, transporte, compartilhamento de tela), sem enviar essa preferência ao backend.

A preferência pertence exclusivamente ao **dispositivo (perfil do navegador)** via `localStorage` e centraliza a regra de ocultação em um primitivo compartilhado em `src/shared/`, eliminando condicionais espalhadas pelos módulos de produto (`accounts`, `auth`, `budgets`, `fiscal-notes`, `transactions`).

## 2. Escopo (`In Scope`)

- Persistência local por dispositivo em `localStorage` com:
  - estado mestre de ocultação (`isHidden`: ligado/desligado);
  - nível de alcance (`privacyLevel`: `'all'` — todos os valores monetários [padrão] — ou `'balances'` — apenas saldos e totais agregados).
- Sincronização em tempo real entre múltiplas abas do mesmo navegador via evento `storage`.
- Primitivo centralizado de renderização monetária (`MoneyValue`) e hook (`useMoneyPrivacy` / `useMoneyFormatter`) em `src/shared/` aplicados em todas as superfícies de exibição de valores em reais nos módulos `auth` (Dashboard), `accounts`, `budgets`, `transactions` e `fiscal-notes`.
- Pontos de controle da preferência:
  - **Dashboard (`DashboardPage`):** botão de olho no cabeçalho (desktop) e no topo do card de saldo (mobile).
  - **Shell global (`AuthAppShell`):** botão de olho na sidebar desktop (modos expandido e recolhido) e item de alternância rápida no sheet `"Mais"` no mobile.
  - **Configurações > Preferências (`/settings/preferences` — `SettingsPreferencesPage`):** seção real de privacidade de valores com `Switch` principal, seletor de nível (`Todos os valores` vs. `Apenas saldos e totais`), preview ao vivo e aviso explícito de que a preferência é salva apenas neste dispositivo; resumo dinâmico em `SettingsOverviewPage`.
- Proteção contra vazamento em tooltips (`title`), atributos de acessibilidade (`aria-label`) e texto no DOM quando um valor está mascarado.
- Testes automatizados (unitários e de integração com Testing Library) e atualização da documentação viva modular.

## 3. Fora de Escopo (`Out of Scope`)

- Persistência no backend ou novos endpoints/campos em `/users/me`.
- Separação de preferência por `userId` (a preferência vale para o dispositivo/perfil do navegador como um todo).
- Ocultação de campos de entrada ativa (`CurrencyInput`) ou de mensagens de erro de validação acionáveis (`resolveApiError`).
- Revelação individual temporária por toque/hover ("peek") em cada card.
- Outras preferências futuras da página `/settings/preferences` (idioma, formato de data/hora, comportamento inicial do painel) que não fazem parte desta entrega.

## 4. Regras de Negócio e UX

### RN-01 — Persistência estritamente local por dispositivo
- WHEN o usuário alterna o estado de ocultação ou o nível de privacidade
- THE SYSTEM SHALL persistir a preferência exclusivamente em `localStorage` (chave `danfy:money-privacy`), sem disparar requisições HTTP ao backend.
- WHEN o usuário recarrega a página, fecha e reabre o navegador, faz logout ou entra com outra conta no mesmo navegador
- THE SYSTEM SHALL preservar a preferência ativa desde a renderização inicial, sem exibir o valor real brevemente antes de mascará-lo.
- IF o valor armazenado em `localStorage` estiver ausente, corrompido ou indisponível
- THEN o sistema deve fazer fallback seguro para `{ isHidden: false, privacyLevel: 'all' }` sem lançar exceções.

### RN-02 — Sincronização entre abas
- WHEN o usuário altera a ocultação ou o nível de privacidade em uma aba
- THE SYSTEM SHALL refletir o novo estado automaticamente nas demais abas abertas no mesmo navegador via evento `storage`.

### RN-03 — Formato visual da máscara e semântica financeira
- WHEN um valor monetário estiver mascarado
- THE SYSTEM SHALL exibir a máscara fixa `R$ ****` (sem revelar ordem de grandeza ou número de dígitos).
- WHEN um valor mascarado possuir sinal explícito (`+`, `-`, `−`) ou for negativo
- THE SYSTEM SHALL preservar o sinal e a cor semântica (`state-income`, `state-expense`, `foreground`, etc.), exibindo por exemplo `+ R$ ****`, `- R$ ****` ou `-R$ ****`.
- WHEN valores monetários estiverem mascarados
- THE SYSTEM SHALL manter visíveis indicadores relativos e estruturais: percentuais (`75%`), barras de progresso, badges de pacing, contagens (`12 notas`, `3 pendências`), datas, quantidades (`2 UN`), CNPJs e códigos de item.

### RN-04 — Níveis de privacidade (`all` vs. `balances`)
- WHEN `isHidden` for `false`
- THE SYSTEM SHALL exibir todos os valores monetários normalmente.
- WHEN `isHidden` for `true` e `privacyLevel` for `'all'` (padrão)
- THE SYSTEM SHALL mascarar todos os valores monetários (`scope="balance"` e `scope="detail"`), incluindo saldos, KPIs agregados, transações, orçamentos, notas fiscais, valores auxiliares em sheets/diálogos e chips de faixa de valor.
- WHEN `isHidden` for `true` e `privacyLevel` for `'balances'`
- THE SYSTEM SHALL mascarar apenas valores de `scope="balance"` (saldos de conta, saldo inicial/atual/previsto, entradas/saídas agregadas de resumo, Safe-to-Spend, reservas, KPIs agregados de transações/orçamentos/notas fiscais e saldos no fluxo de ajuste de saldo), mantendo visíveis valores de `scope="detail"` (transações individuais, limites/consumo por categoria/subcategoria, itens/totais de notas fiscais individuais, diálogos operacionais e chips de filtro de faixa de valor).

### RN-05 — Exceções obrigatórias de usabilidade
- `CurrencyInput` DEVE continuar exibindo o valor digitado pelo usuário durante edição/criação.
- Mensagens de erro de validação em `resolveApiError.ts` DEVEM continuar exibindo os valores necessários para que o usuário entenda e corrija o erro.

### RN-06 — Prevenção de vazamento no DOM, tooltips e leitores de tela
- WHEN um valor estiver mascarado
- THE SYSTEM SHALL NÃO renderizar os dígitos reais no `textContent`, em atributos `title` nem em atributos `aria-label` (ex.: `BudgetProgressBar` deve usar `"valor oculto"` no `aria-label` e ocultar os valores no `title`).

### RN-07 — Pontos de controle e feedback claro
- WHEN o usuário estiver no Dashboard (desktop ou mobile), em qualquer página autenticada (via sidebar desktop ou sheet `"Mais"` mobile) ou em `/settings/preferences`
- THE SYSTEM SHALL oferecer controle acessível para alternar a ocultação de valores em 1 clique.
- WHEN o usuário acessar `/settings/preferences`
- THE SYSTEM SHALL apresentar o `Switch` principal, a escolha de alcance (`Todos os valores monetários` vs. `Apenas saldos e totais`), preview ao vivo do efeito e informação explícita de que a configuração vale apenas para este dispositivo.

## 5. Acessibilidade e Responsividade

- Todos os toggles de privacidade devem ter nome acessível claro (`aria-label`), estado explícito (`aria-pressed` para botões de alternância ou `role="switch"`/`aria-checked` no `Switch`), foco visível (`focus-visible:ring-2`) e operação completa via teclado.
- Alvos de toque no mobile devem respeitar altura/largura mínima confortável (`>= 44px` / `h-11` ou `min-h-11` quando aplicável) sem causar overflow horizontal em `390px`.
- Uso exclusivo de tokens semânticos Danfy Dark (sem cores hardcoded ou paletas cruas Tailwind).

## 6. Critérios de Aceite

1. Clicar no botão de olho no Dashboard (desktop e mobile) oculta imediatamente os valores monetários exibidos como `R$ ****`, preservando sinais (`+`/`-`), cores semânticas, percentuais e contagens.
2. Clicar no controle da sidebar desktop (expandida e recolhida) ou do menu `"Mais"` mobile alterna a ocultação em qualquer tela (`/dashboard`, `/accounts`, `/budgets`, `/transactions`, `/fiscal-notes`, `/settings/*`).
3. Em `/settings/preferences`, ativar/desativar o `Switch` e alternar entre **Todos os valores monetários** e **Apenas saldos e totais** atualiza imediatamente o preview e todas as telas.
4. No modo **Apenas saldos e totais**, saldos/KPIs agregados aparecem como `R$ ****`, enquanto transações individuais, cards de orçamento por categoria e itens/totais de notas fiscais permanecem visíveis.
5. No modo **Todos os valores monetários**, nenhum valor real aparece nas telas de leitura, nem em `title` ou `aria-label` (ex.: `BudgetProgressBar`), nem no chip de faixa de valor de notas fiscais.
6. `CurrencyInput` continua exibindo os valores digitados normalmente em todos os formulários.
7. Recarregar a página mantém a preferência ativa sem piscar valores reais, e alterar em uma aba sincroniza automaticamente em outra aba aberta.
8. `npm run lint`, `npm test` e `npm run build` passam com zero erros e zero warnings.
