---
area: categories
type: flow
status: current
last_reviewed: 2026-12-04
related:
  - ../README.md
  - ../concepts/category-model-and-ownership.md
  - ../decisions/system-categories-are-immutable.md
  - ../decisions/delete-with-merge-preserves-history.md
  - ../decisions/two-level-subcategories-and-command-combobox.md
  - ../components/category-components.md
  - ../reference/api-and-contracts.md
---

# Ciclo de Vida de Categorias e Subcategorias: Criar, Editar, Reorganizar, Arquivar e Excluir/Merge

Descreve todas as mutações sobre categorias principais e subcategorias personalizadas em `/categories`, incluindo herança visual, reorganização sem Drag & Drop, proteções hierárquicas sem cascata, validação de formulário e o fluxo de contingência para merge quando há transações vinculadas.

## Atores, Pré-condições e Pontos de Entrada

- **Ator:** usuário autenticado com e-mail verificado.
- **Pré-condições:**
  - Editar, arquivar, excluir ou promover (`Tornar principal`): exige `canManageCategory(category)`.
  - Criar subcategoria sob uma raiz: exige `canCreateSubcategory(category)` (`canManageCategory && !isArchived && parentId === null`).
  - Restaurar: exige `canRestoreSubcategory(category, parent)` (`canRestoreCategory && (!parent || !parent.isArchived)`).
- **Pontos de entrada:**
  - `CategoryCreateButton` (cabeçalho ou empty state) ou deep link `/categories?create=EXPENSE|INCOME` (criação de categoria principal).
  - Botão discreto **`+ Subcategoria`** na linha/card da Categoria Pai ou item **`Nova subcategoria`** no `CategoryActionsMenu` (criação pré-vinculada à Pai).
  - Menu `⋮` (`CategoryActionsMenu`) em cada Categoria Pai ou Subcategoria: `Nova subcategoria` (apenas Pai ativa), `Editar`, `Tornar principal` (apenas subcategoria ativa), `Arquivar` / `Restaurar`, `Excluir`.

## Fluxo 1 — Criar Categoria ou Subcategoria (`CategoryFormSheet`)

1. **Criação como Categoria Principal (`parentId: null`):**
   - Acionada por `CategoryCreateButton` ou `?create=EXPENSE|INCOME`.
   - Assume o tipo da aba/intenção (`EXPENSE` ou `INCOME`), `parentId: null`, defaults explícitos de cor/ícone por tipo (`orange`/`receipt` para `EXPENSE`, `emerald`/`hand-coins` para `INCOME`), `includeInReports: true` e `sortOrder: 0`.
2. **Criação pré-vinculada como Subcategoria (`initialParent`):**
   - Acionada via **`+ Subcategoria`** ou **`Nova subcategoria`**.
   - Inicializa `parentId` com `initialParent.id`, `includeInReports` herdando `initialParent.includeInReports` (editável individualmente) e cor/ícone no modo **`Herdar da categoria pai`** (`color: null`, `icon: null`), exibindo prévia visual da cor e ícone efetivos do Pai.
3. **Seletor pesquisável `Categoria pai` (`CategoryCombobox` em modo `rootsOnly`):**
   - Carrega categorias raiz ativas e gerenciáveis do mesmo `type` via `useCategories({ page: 1, limit: 100, type: formType, search: '', includeArchived: false }, { enabled: isOpen })`.
   - Oferece a opção explícita `"Nenhuma (Categoria principal)"` no topo.
   - Durante a criação, ao trocar de `"Nenhuma"` para um Pai (sem que o usuário tenha tocado manualmente em cor, ícone ou `includeInReports`), alterna cor/ícone para herança (`null`) e alinha `includeInReports` ao Pai selecionado. Ao voltar para `"Nenhuma"`, restaura os defaults explícitos de cor e ícone caso estejam em modo herdado.
4. **Sobrescrita vs. Herança visual (`colorToken` e `iconKey`):**
   - Quando `parentId !== null`, as seções de **Cor** e **Ícone** exibem o botão/opção **`Herdar da categoria pai`** junto das `5` opções inline (`VISIBLE_METADATA_OPTIONS = 5`) e menus de overflow (`DropdownMenu`).
   - Escolher uma cor ou ícone específico sobrescreve apenas aquele atributo; clicar em `Herdar da categoria pai` limpa o campo para `null`, enviando `colorToken: null` e/ou `iconKey: null` no payload.
   - `GET /categories/metadata` (`staleTime: 10 min`) alimenta os catálogos com fallback local transparente em caso de falha.
5. **Submissão e feedback:**
   - `categoryFormSchema` valida `parentId`, `displayName`, `description`, `color`, `icon`, `includeInReports` e `sortOrder` (inteiro `0..2147483647`; acima disso: "Use um número de até 2.147.483.647.") antes de enviar `POST /categories`.
   - Em sucesso: invalida `['categories']`, exibe toast contextual (`Subcategoria criada` quando `parentId !== null` ou `Categoria criada` quando raiz), expande automaticamente o Pai em `CategoriesPage` (via callback `onCreated`) e fecha o sheet.
   - Em falha: preserva todos os campos digitados, aplica `applyApiFieldErrors` (incluindo mapeamento `parentId: 'parentId'`) e exibe `ApiErrorAlert` inline (`categories.create`).

## Fluxo 2 — Editar e Reorganizar Hierarquia (Sem Drag & Drop)

1. **Edição completa (`CategoryFormSheet` em modo `edit`):**
   - Mantém `type` imutável.
   - **Subcategoria (`parentId !== null`):** permite trocar `parentId` para outra Categoria Pai ativa do mesmo `type`, promover para `"Nenhuma (Categoria principal)"` (`parentId: null`) e alternar cor/ícone entre valor próprio e `Herdar da categoria pai` (`null`).
   - **Categoria Principal sem subcategorias conhecidas (`!hasKnownChildren`):** permite selecionar outra Categoria Pai ativa do mesmo `type` (excluindo ela própria) para rebaixamento; se houver subcategorias arquivadas ocultas no backend, `409 CATEGORY_HIERARCHY_DEPTH_EXCEEDED` é exibido via `ApiErrorAlert` preservando o formulário.
   - **Categoria Principal com subcategorias vinculadas (`hasKnownChildren === true`):** desabilita o seletor `Categoria pai` e exibe explicação inline informando que categorias com subcategorias não podem se tornar subcategorias.
   - Envia `PATCH /categories/:id` (`useUpdateCategory`), invalida `['categories']` e exibe toast `Categoria atualizada`.
2. **Promoção rápida (`Tornar principal`):**
   - Disponível no `CategoryActionsMenu` de subcategorias ativas gerenciáveis.
   - Aciona `usePromoteCategory` (`PATCH /categories/:id` com `{ parentId: null }`).
   - Em sucesso: invalida `['categories']` e exibe toast `Subcategoria promovida`.
   - Em erro (ex.: `409 CATEGORY_NAME_ALREADY_EXISTS` quando já existe raiz ativa com o mesmo nome): dispara `showApiErrorToast(error, 'categories.update')`.

## Fluxo 3 — Arquivar e Restaurar (Sem Cascata)

1. Acionados diretamente no `CategoryActionsMenu` (sem modal de confirmação), desabilitados enquanto houver mutação pendente (`isMutating`).
2. **Proteção preventiva de arquivamento:** se a Categoria Pai possuir subcategorias ativas visíveis (`hasActiveChildren`), o item `Arquivar` fica desabilitado com orientação explicativa. Se a requisição ainda ocorrer (ex.: concorrência), `409 CATEGORY_HAS_ACTIVE_SUBCATEGORIES` é apresentado via `showApiErrorToast(error, 'categories.archive')`.
3. **Proteção preventiva de restauração:** se a subcategoria arquivada tiver sua Categoria Pai também arquivada (`parent?.isArchived`), o item `Restaurar` fica desabilitado com orientação para restaurar a Pai primeiro. Se a requisição ocorrer, `409 CATEGORY_PARENT_ARCHIVED` é apresentado via `showApiErrorToast(error, 'categories.unarchive')`.
4. Em sucesso: invalida `['categories']` e exibe toast de confirmação.

## Fluxo 4 — Excluir e Excluir com Merge (`CategoryDeleteDialogs`)

```mermaid
flowchart LR
  A[Ação Excluir] --> B[AlertDialog de confirmação]
  B -->|hasKnownChildren = true| C[Aviso inline + botão Excluir desabilitado]
  B -->|Confirmar| D[DELETE /categories/:id]
  D -->|200/204| E[Invalida categories, toast e fecha]
  D -->|409 CATEGORY_HAS_SUBCATEGORIES| F[ApiErrorAlert inline no AlertDialog - NÃO abre merge]
  D -->|409 CATEGORY_HAS_TRANSACTIONS| G[Transiciona para Dialog de Merge]
  D -->|Outro erro| H[ApiErrorAlert inline no AlertDialog]
  G --> I[Query lazy enabled: isMergeOpen carrega árvore ativa do mesmo tipo]
  I --> J[CategoryHierarchyCommand inline: raízes e subcategorias, incluindo próprio Pai]
  J --> K[POST /categories/:id/delete-with-merge]
  K -->|Sucesso| L[Invalida categories E transactions, toast e fecha]
  K -->|Erro| M[ApiErrorAlert inline no Dialog de Merge]
```

1. **Bloqueio de exclusão para Pai com subcategorias:**
   - Se `state.hasKnownChildren` for verdadeiro, o `AlertDialog` exibe aviso inline orientando mover ou excluir as subcategorias primeiro e desabilita a confirmação.
   - Se o backend responder `409 CATEGORY_HAS_SUBCATEGORIES` (inclusive por filhas arquivadas ocultas), `CategoryDeleteDialogs` mantém o `AlertDialog` aberto com `ApiErrorAlert` e **não** transiciona para merge.
2. **Transição automática para merge (`CATEGORY_HAS_TRANSACTIONS`):**
   - Ao receber `409 CATEGORY_HAS_TRANSACTIONS` em `DELETE /categories/:id`, `CategoryDeleteDialogs` transiciona para `mode: 'merge'` (`Dialog`).
   - A query `useCategories` de candidatas de merge só executa quando o dialog de merge está aberto (`enabled: isMergeOpen`).
   - O `Dialog` renderiza **`CategoryHierarchyCommand` inline** (evitando sobreposição de popover sobre dialog), listando todas as categorias ativas gerenciáveis do mesmo `type` — tanto **Categorias Pai** quanto **Subcategorias** (excluindo apenas a própria categoria origem e permitindo escolher o **próprio Pai** quando a origem for uma subcategoria, com rótulo sutil de contexto).
   - Caso não existam destinos elegíveis, o botão de confirmação permanece desabilitado com orientação para criar ou restaurar outra categoria do mesmo tipo primeiro.
3. **Conclusão e invalidação cross-module:**
   - Ao confirmar, envia `POST /categories/:id/delete-with-merge` com `{ targetCategoryId }`.
   - Em sucesso, `useDeleteCategoryWithMerge` invalida **`['categories']`** (`CATEGORY_QUERY_KEYS.categories`) e **`['transactions']`** (`CATEGORY_EXTERNAL_QUERY_KEY_PREFIXES.transactions`, mantendo a fronteira acíclica `transactions -> categories`), exibe toast e fecha o dialog.
   - Ao fechar qualquer dialog, `targetCategoryId` e estados de erro são resetados.

## Estados de Interface e Recuperação

| Operação | Pending | Erro / Recuperação |
| --- | --- | --- |
| Criar / Editar | Botão `Salvando...` desabilitado | `applyApiFieldErrors` (incl. `parentId`) + `ApiErrorAlert` inline; dados preservados |
| Tornar principal | Menu desabilitado (`isMutating`) | `showApiErrorToast` (`categories.update`) |
| Arquivar / Restaurar | Menu desabilitado (`isMutating`) | Prevenção visual quando bloqueado por hierarquia + `showApiErrorToast` |
| Excluir | Botão de confirmação desabilitado | `CATEGORY_HAS_SUBCATEGORIES` mantém `AlertDialog` com `ApiErrorAlert`; `CATEGORY_HAS_TRANSACTIONS` abre merge; demais erros em `ApiErrorAlert` |
| Excluir com merge | Botão desabilitado; exige destino selecionado | `ApiErrorAlert` inline no `Dialog` (`categories.merge-delete`) |

## Consumo de Backend

| Operação | Autenticação | Contrato relevante | Efeito / Cache | Erros e recuperação | Fonte |
| --- | --- | --- | --- | --- | --- |
| `GET /categories/metadata` | Cookie HttpOnly | Retorna `{ icons, colors }` | `['categories', 'metadata']` (`staleTime: 10m`) | Fallback silencioso para catálogo local | `personal-finance-backend:docs/integrations/categories/get-category-metadata.md` |
| `POST /categories` | Cookie HttpOnly | `CreateCategoryDto` (`parentId?`, `colorToken?`, `iconKey?`, `includeInReports?`, `sortOrder?`, `type?`) | Invalida `['categories']` + toast contextual | `VALIDATION_ERROR`, `CATEGORY_NAME_ALREADY_EXISTS`, `CATEGORY_PARENT_NOT_FOUND`, `CATEGORY_PARENT_ARCHIVED`, `CATEGORY_PARENT_TYPE_MISMATCH`, `CATEGORY_HIERARCHY_DEPTH_EXCEEDED`, `TECHNICAL_CATEGORY_CANNOT_BE_CREATED` → inline + field errors | `personal-finance-backend:docs/integrations/categories/create-category.md` |
| `PATCH /categories/:id` | Cookie HttpOnly | `UpdateCategoryDto` (`parentId?`, `displayName?`, `description?`, `colorToken?`, `iconKey?`, `includeInReports?`, `sortOrder?`; sem `type`) | Invalida `['categories']` + toast (`useUpdateCategory` ou `usePromoteCategory`) | `VALIDATION_ERROR`, `CATEGORY_NAME_ALREADY_EXISTS`, `CATEGORY_PARENT_NOT_FOUND`, `CATEGORY_PARENT_ARCHIVED`, `CATEGORY_PARENT_TYPE_MISMATCH`, `CATEGORY_HIERARCHY_DEPTH_EXCEEDED`, `CATEGORY_NOT_MANAGEABLE`, `CATEGORY_UPDATE_EMPTY`, `CATEGORY_NOT_FOUND` → inline / toast | `personal-finance-backend:docs/integrations/categories/update-category.md` |
| `PATCH /categories/:id/archive` | Cookie HttpOnly | Path `:id` | Invalida `['categories']` + toast | `CATEGORY_HAS_ACTIVE_SUBCATEGORIES`, `CATEGORY_NOT_FOUND`, `CATEGORY_NOT_MANAGEABLE` → `showApiErrorToast` | `personal-finance-backend:docs/integrations/categories/archive-category.md` |
| `PATCH /categories/:id/unarchive` | Cookie HttpOnly | Path `:id` | Invalida `['categories']` + toast | `CATEGORY_PARENT_ARCHIVED`, `CATEGORY_PARENT_NOT_FOUND`, `CATEGORY_NOT_FOUND`, `CATEGORY_NOT_MANAGEABLE` → `showApiErrorToast` | `personal-finance-backend:docs/integrations/categories/unarchive-category.md` |
| `DELETE /categories/:id` | Cookie HttpOnly | Path `:id` | Invalida `['categories']` + toast | `CATEGORY_HAS_SUBCATEGORIES` → `ApiErrorAlert` (sem merge); `CATEGORY_HAS_TRANSACTIONS` → abre merge; demais erros em `ApiErrorAlert` | `personal-finance-backend:docs/integrations/categories/delete-category.md` |
| `POST /categories/:id/delete-with-merge` | Cookie HttpOnly | `{ targetCategoryId }` (raiz ou subcategoria ativa do mesmo tipo, incl. próprio Pai) | Invalida `['categories']` **e** `['transactions']` + toast | `CATEGORY_HAS_SUBCATEGORIES`, `CATEGORY_INVALID_MERGE`, `CATEGORY_NOT_FOUND`, `CATEGORY_NOT_MANAGEABLE` → `ApiErrorAlert` | `personal-finance-backend:docs/integrations/categories/delete-category-with-merge.md` |
