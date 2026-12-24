# `transactions-list-search-postgres.integration-spec.ts`

## Classificação e objetivo

- Arquivo: `api/test/transactions-list-search-postgres.integration-spec.ts`
- Categoria: integração
- Objetivo: provar em PostgreSQL 16 real a busca textual `search` de `GET /transactions` (`TransactionRepository.list`): `ILIKE` na descrição, escape de `%`, `_` e `\`, combinação com os demais filtros e `summary` sobre o mesmo conjunto filtrado.
- Fora de escopo: camada HTTP e validação do parâmetro (cobertas em `list-transactions.query.dto.spec.ts`), Redis, BullMQ e provedores externos.

## Comportamentos comprovados

- a busca encontra lançamentos além da primeira página da lista sem filtro e `total` conta só os que casam;
- `search` combina por `AND` com `status` e intervalo de datas;
- o casamento é "contém", sem diferenciar maiúsculas de minúsculas e sem ignorar acentos; descrição nula nunca casa;
- `%`, `_` e `\` do texto buscado casam literalmente;
- lançamentos de outro usuário e soft-deletados ficam fora;
- `summary` (formato agrupado e por `type`) soma exatamente o conjunto filtrado, inclusive zerado quando nada casa.

## Composição

- Componentes reais: PostgreSQL 16, todas as migrations e `TransactionRepository`.
- Componentes mockados: nenhum. Usuário, conta, categorias e lançamentos são semeados por `INSERT` direto.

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

Cada cenário cria usuários, conta e categorias sintéticos com UUIDs aleatórios; `beforeEach` faz `TRUNCATE ... CASCADE`. `DataSource` e container são encerrados em `afterAll`, inclusive após falha parcial.

## Execução

```bash
# Diagnóstico direcionado
npm run test:integration -- transactions-list-search-postgres.integration-spec.ts

# Validação agregada obrigatória
npm run test:integration
```

- Job de CI: `Integration tests` (Docker disponível; nenhuma mudança de pipeline).
- Falhas de ambiente conhecidas: “Could not find a working container runtime strategy” indica Docker indisponível no host local.

## Quando atualizar

Atualizar quando mudarem os filtros de `GET /transactions`, o escape do `LIKE` ou o cálculo do `summary`.
