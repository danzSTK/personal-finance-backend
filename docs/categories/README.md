---
area: categories
type: index
status: current
last_reviewed: 2026-12-08
related:
  - ./decisions/categories.md
  - ./decisions/subcategories.md
  - ./reference/visual-tokens.md
  - ../budgets/README.md
  - ../events/user-created.md
  - ../integrations/categories/README.md
---

# Categories

Categorias classificam o motivo financeiro de uma transaction.

Elas respondem perguntas como:

- esse dinheiro entrou por que?
- esse dinheiro saiu por que?
- isso deve contar como despesa, receita, transferência, ajuste ou investimento?
- essa categoria deve participar dos relatórios agregados?

A documentação principal de regra de negócio está em [Categories decisions](./decisions/categories.md) e as regras da hierarquia em 2 níveis estão em [Subcategories decisions](./decisions/subcategories.md).

Tokens oficiais de cor e ícone ficam em [Category visual tokens](./reference/visual-tokens.md).

Para contrato HTTP consumido pelo frontend, veja [Categories integration](../integrations/categories/README.md).

## Mapa da Documentação

### Decisões
- [Categories decisions](./decisions/categories.md) — Definição de categorias, ownership, tipos, nome canônico, ciclo de vida e segurança.
- [Subcategories decisions](./decisions/subcategories.md) — Hierarquia em 2 níveis (`parentId`), herança de tipo/relatórios, reorganização, bloqueios de ciclo de vida, integridade no PostgreSQL e filtro em transações.

### Referência
- [Category visual tokens](./reference/visual-tokens.md) — Catálogo oficial de cores e ícones e regras de validação.

## Estado Atual

O backend já possui CRUD completo de categorias gerenciáveis com suporte a **subcategorias em 2 níveis** (`Categoria Pai -> N Subcategorias`):

- criar categorias raiz e subcategorias (`parentId`, com herança opcional de `type` e default de `includeInReports`);
- listar em árvore paginada por raízes com `children[]`, filtros (`type`, `search`, `includeArchived`) e ordenação estável;
- buscar por id (retornando `children[]` para categorias raiz e omitindo para subcategorias);
- atualizar e reorganizar hierarquia (mover entre raízes, promover para raiz com `parentId: null`, rebaixar raiz sem filhas);
- arquivar e desarquivar sem cascata (bloqueando arquivar pai com filhas ativas e desarquivar subcategoria com pai arquivado);
- deletar sem transações (bloqueado para raiz com subcategorias) e deletar com merge (inclusive de subcategoria para o próprio pai);
- obter metadata de tokens visuais para criação/edição;
- expandir `GET /transactions?categoryId=...` para incluir subcategorias (ativas e arquivadas) por padrão (`includeSubcategories=true`);
- integrar lifecycle com [Budgets](../budgets/README.md) via `BudgetCategoryLifecyclePort` (arquivamento somente leitura, bloqueio de exclusão com orçamentos, merge Casos A/B/C e validação na mudança de `parentId`);
- provisionar categorias iniciais planas (`parentId: null`) e categorias técnicas (`TRANSFER` e `ADJUSTMENT`) via evento `user.created`.

Ainda está planejado (etapas futuras fora do escopo atual):

- ponte de classificação entre itens de NFC-e e subcategorias;
- possível evolução futura dos templates de onboarding com subcategorias pré-definidas.

## Modelo Mental

Toda categoria pertence a um usuário, inclusive categorias técnicas do sistema. Isso mantém o isolamento multi-tenant simples: toda leitura e escrita filtra por `userId` da sessão autenticada.

`isSystem` não significa "foi criada automaticamente". Significa que a categoria é estrutural para o funcionamento do sistema. Categorias default como "Alimentação" podem ser criadas pelo backend no onboarding, mas continuam sendo categorias do usuário e não são sistêmicas.

## Evento De Onboarding

O evento [user.created](../events/user-created.md) é consumido por `categories` no processo worker (`ProvisionDefaultCategoriesOnUserHandler`), criando de forma idempotente as categorias default gerenciáveis (`parentId = null`, `isSystem = false`) e as categorias técnicas `TRANSFER` e `ADJUSTMENT` (`parentId = null`, `isSystem = true`).
