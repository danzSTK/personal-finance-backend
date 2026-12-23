---
area: categories
type: decision
status: current
decision-id: DEC-004
decision-status: accepted
last_reviewed: 2026-12-04
related:
  - ../README.md
  - ../concepts/category-model-and-ownership.md
  - ../flows/list-and-filter-categories.md
  - ../flows/manage-category-lifecycle.md
  - ../components/category-components.md
  - ../../specs/categories/subcategories/specs/decisions.md
---

# Subcategorias em 2 Níveis sem DnD, Herança Visual, Árvore Recolhida e Combobox `Command`

## Problema

Ao evoluir categorias para uma árvore em 2 níveis (`Categoria Principal -> Subcategorias`), quatro tensões de UX e arquitetura precisavam de definição explícita:

1. **Reorganização de hierarquia:** permitir mover subcategorias entre pais, promover para principal e rebaixar raízes sem filhas sem adicionar dependências de Drag & Drop, conflitos de scroll em mobile ou limitações da paginação por raízes em `/categories`.
2. **Identidade visual de subcategorias:** o backend usa `colorToken: null` e `iconKey: null` para herança dinâmica do Pai, enquanto valores preenchidos sobrescrevem o visual; o formulário anterior atribuía sempre cor e ícone não nulos.
3. **Densidade da listagem em `/categories`:** expandir todas as categorias pai no carregamento inicial transformaria a primeira dobra em uma lista longa, mas recolher tudo sem critério esconderia resultados de busca, filhas arquivadas sob pais ativos ou itens recém-criados.
4. **Escalabilidade e desambiguação nos seletores:** com subcategorias, o volume de opções cresce e nomes repetidos sob pais diferentes (`Alimentação › Outros` vs. `Transporte › Outros`) tornam `<Select>` simples sem busca pouco escaneável e ambíguo.

## Decisão

1. **Hierarquia em 2 níveis sem Drag & Drop:** toda reorganização ocorre por caminhos canônicos, acessíveis por teclado/mobile e independentes de paginação — seletor pesquisável **Categoria pai** no `CategoryFormSheet` (`rootsOnly`) e atalhos contextuais no `CategoryActionsMenu` (`Nova subcategoria`, `Editar`, `Tornar principal` via `usePromoteCategory`).
2. **Herança visual explícita (`null` vs. sobrescrita):** quando `parentId !== null` no `CategoryFormSheet`, Cor e Ícone oferecem o modo explícito **`Herdar da categoria pai`** (padrão na criação de subcategoria, enviando `null` no DTO e exibindo prévia do visual do Pai), permitindo sobrescrever apenas o atributo desejado ou reverter para herança na edição. A resolução efetiva é centralizada em `resolveCategoryColorOption` e `resolveCategoryIconOption`.
3. **Árvore recolhida por padrão com auto-expansão contextual:** em `/categories`, Categorias Pai iniciam recolhidas com pill de contagem (`N subcategorias`) e botão discreto `+ Subcategoria`. No mobile, subcategorias vivem em um `Collapsible` interno dentro do card da Pai (sem cards aninhados). A página auto-expande automaticamente quando há busca ativa (`search`), quando uma raiz ativa hospeda filhas arquivadas na visão `Arquivadas` e logo após criar uma subcategoria sob um Pai.
4. **Combobox pesquisável baseado em `Command` (`cmdk`):** adotar `CategoryHierarchyCommand` + `CategoryCombobox` (`Popover` com `modal={false}` + `Command`) como seletor hierárquico padrão de `categories`, `transactions` (`TransactionCategorySelect`, `TransactionFiltersSheet`) e `FiscalNotesRoutePage`, reutilizando `CategoryHierarchyCommand` **inline** no `Dialog` de merge. Cada `CommandItem` usa `value` único baseado no `id` combinado aos nomes/slugs do Pai e da Filha para busca sem acento e desambiguação total de nomes repetidos.

## Consequência

- Entrega 100% operável por teclado e mobile (WCAG 2.2), sem novas dependências de DnD em `package.json` e sem limitações de destino restrito à página atual.
- Mantém `/categories` calma e escaneável no carregamento inicial sem ocultar resultados de busca, itens recém-criados ou subcategorias arquivadas sob pais ativos.
- Traduz com fidelidade o contrato `nullable` de `colorToken`/`iconKey` do backend e propaga automaticamente alterações visuais da Categoria Pai para subcategorias herdadas.
- Elimina ambiguidade de nomes repetidos em seletores e listagens de transações (`Pai › Subcategoria`), exigindo manutenção conjunta de `CategoryHierarchyCommand` e `CategoryCombobox` via barrel público `src/features/categories/index.ts`.
