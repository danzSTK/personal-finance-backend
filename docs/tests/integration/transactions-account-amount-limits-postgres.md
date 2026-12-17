# `transactions-account-amount-limits-postgres.integration-spec.ts`

## Classificação e objetivo

- Arquivo: `api/test/transactions-account-amount-limits-postgres.integration-spec.ts`
- Categoria: integração
- Objetivo: provar em PostgreSQL 16 real a invariante de volume por account da issue #188 (`initial_balance_cents + SUM(amount_cents) <= Number.MAX_SAFE_INTEGER`), a serialização pelo lock da account e o erro tipado das leituras agregadas.
- Fora de escopo: camada HTTP NestJS (mapeamento `422` coberto em `app-exception.filter.spec.ts`), Redis, BullMQ, provedores externos e `budgets`.

## Comportamentos comprovados

- `IAccountBalanceRepository.getVolumes` soma saldo inicial e `amount_cents` de lançamentos de qualquer status/type, conta as duas pernas de `TRANSFER`, ignora linhas soft-deletadas, respeita `excludeTransactionId`, isola por usuário e devolve volumes acima de `Number.MAX_SAFE_INTEGER` sem perda de precisão (`bigint`);
- `CreateTransactionUseCase` aceita a criação que termina exatamente em `Number.MAX_SAFE_INTEGER` e rejeita o centavo seguinte com `AccountAmountLimitExceededError`, sem persistir;
- transferência é rejeitada quando só a conta de destino estouraria, sem persistir nenhuma perna;
- duas criações concorrentes na mesma account passam pelo lock (`FOR UPDATE`) e só a que cabe é persistida;
- `UpdateTransactionUseCase` rejeita aumento de valor e troca de conta que estourem e deixa a linha intacta; aceita o aumento que cabe exatamente;
- em conta legada acima do volume seguro, editar descrição, reduzir valores e reduzir um lançamento legado ao teto continuam funcionando, enquanto aumentar volta a ser rejeitado;
- `ConfirmTransactionUseCase` sem patch nunca consulta o volume e confirma uma conta no limite; confirmar com patch que move o lançamento para conta cheia é rejeitado sem alterar a linha;
- `CreateBalanceAdjustmentUseCase` rejeita ajuste acima da folga de volume e aceita o que cabe;
- `AccountBalanceRepository.getSummaries`/`getUserSummary` e `TransactionRepository.list` (resumo) lançam `AggregateAmountOutOfRangeError`, não `Error` genérico, quando dados legados passam da faixa segura.

## Composição

- Componentes reais: PostgreSQL 16, todas as migrations, repositórios TypeORM de accounts/categories/transactions, `AccountBalanceRepository`, adapters de lock e consulta de saldo, `TransactionReferenceValidator`, `AccountVolumeLimitService` e os quatro use cases.
- Componentes mockados: `FiscalNoteTransactionLifecyclePort` (sempre sem nota fiscal ativa). Volume legado é semeado por `INSERT` direto, pois DTO e domínio impedem criá-lo pela aplicação.

## Dependências de execução

| Dependência | Versão | Provisionamento | Obrigatória |
| --- | --- | --- | --- |
| PostgreSQL | `16-alpine` | Testcontainers, porta efêmera | sim |
| Docker | versão disponível no host/runner | daemon local ou CI | sim |

- Docker: obrigatório (Testcontainers).
- Rede externa: nenhuma.
- Credenciais reais: nenhuma (usuário e senha sintéticos do container).
- Portas: efêmeras.

## Isolamento e cleanup

Cada cenário cria usuário, contas, templates e categorias sintéticos com UUIDs aleatórios; `beforeEach` faz `TRUNCATE ... CASCADE`. `DataSource` e container são encerrados em `afterAll`, inclusive após falha parcial.

## Execução

```bash
# Diagnóstico direcionado
npm run test:integration -- transactions-account-amount-limits-postgres.integration-spec.ts

# Validação agregada obrigatória
npm run test:integration
```

- Job de CI: `Integration tests` (Docker disponível; nenhuma mudança de pipeline).
- Falhas de ambiente conhecidas: “Could not find a working container runtime strategy” indica Docker indisponível no host local.

## Quando atualizar

Atualizar quando mudarem o teto por lançamento, a invariante de volume, o lock das accounts, os predicados do cálculo de saldo ou os use cases que escrevem em `transactions`.
