---
area: categories
type: flow
status: current
last_reviewed: 2026-12-04
related:
  - ../README.md
  - ../concepts/category-model-and-ownership.md
  - ../decisions/responsive-list-and-metadata-catalog.md
  - ../decisions/two-level-subcategories-and-command-combobox.md
  - ../components/category-components.md
  - ../reference/api-and-contracts.md
---

# Listagem Hierárquica, Filtros, URL State e Paginação de Categorias

Descreve a navegação em `/categories`, a visualização em árvore de 2 níveis (tree-table desktop e cards com `Collapsible` mobile), a troca entre abas de despesa e receita, a busca com debounce e auto-expansão, a visão de arquivadas e o consumo do deep link `?create=`.

## Atores, Pré-condições e Pontos de Entrada

- **Ator:** usuário autenticado com e-mail verificado.
- **Rotas frontend:** `/categories` (protegida por `PrivateRoute`; título `Danfy | Categorias`).
- **Pontos de entrada:**
  - Navegação principal do `AuthAppShell` (sidebar desktop e menu "Mais" no mobile).
  - Atalho rápido `MobileQuickActions` ("Nova categoria de despesa" → `/categories?create=EXPENSE`).

## Fluxo Principal e Alternativos

```mermaid
flowchart LR
  A[Acessa /categories] --> B{Possui ?create=EXPENSE ou INCOME?}
  B -->|Sim| C[Abre CategoryFormSheet em modo create e limpa ?create= com replace]
  B -->|Não| D[Lê ?type= da URL - padrão EXPENSE]
  C --> D
  D --> E[GET /categories com type, page, limit, includeArchived e search]
  E -->|Sucesso com raízes| F[Filtra árvore via filterCategoryTreeForManagementView e calcula auto-expansão]
  F --> G[Renderiza Tree-Table no desktop ou Cards com Collapsible no mobile + Paginação]
  E -->|Sucesso vazio| H[CategoriesEmptyState contextual]
  E -->|Erro| I[CategoriesErrorState com ApiErrorAlert e retry]
```

1. **Abas de tipo (`Despesas` / `Receitas`):**
   - `parseCategoryManagementType` interpreta `?type=INCOME` como `'INCOME'`; qualquer outro valor ou ausência assume `'EXPENSE'`.
   - Trocar de aba atualiza a query string (omitindo `type` para `EXPENSE`) e reseta `page` para `1`.
2. **Árvore de 2 níveis recolhida por padrão (`CategoriesTable`):**
   - **Desktop (`md+`):** tree-table expansível (`CategoryParentRow` + `CategoryChildRow[]`). Cada Categoria Pai com subcategorias exibe botão chevron acessível (`aria-expanded`, `aria-controls`) e pill discreta com a contagem (`1 subcategoria`, `N subcategorias`). Ao expandir, as subcategorias aparecem indentadas com guia vertical (`border-l-2 border-border`), fundo diferenciado e herança visual resolvida (`CategoryVisualBadge`), acompanhadas de uma ação discreta **`+ Subcategoria`** (`variant="ghost"`).
   - **Mobile (`< md`):** card único `CategoryMobileCard` por Categoria Pai (**sem cards aninhados**), exibindo pill de contagem e trigger `Collapsible`. O `CollapsibleContent` interno (separado por `border-t border-border`) lista as subcategorias com ações próprias e o botão discreto **`+ Subcategoria`**.
   - **Estado padrão:** todas as Categorias Pai iniciam **recolhidas** na visão `Ativas` sem busca. O estado manual de expansão (`expandedIds: Set<string>`) reside localmente em `CategoriesPage`.
3. **Auto-expansão contextual (`CategoriesPage`):**
   - **Busca ativa (`search.trim() !== ''`):** auto-expande todas as Categorias Pai retornadas que possuam `children.length > 0` para revelar imediatamente subcategorias correspondentes.
   - **Visão `Arquivadas` com raiz ativa hospedando filhas arquivadas:** auto-expande automaticamente a raiz ativa (`isContextOnlyActiveParent: true`) para dar acesso imediato às ações `Restaurar` e `Excluir` das subcategorias arquivadas.
   - **Pós-criação de subcategoria:** ao criar uma subcategoria em `CategoryFormSheet`, o callback `onCreated` adiciona `created.parentId` em `expandedIds` para confirmar visualmente o item recém-criado sob a Pai.
4. **Busca expansível (`CategorySearch`):**
   - Inicia recolhida como botão de lupa (destacado em `state-info` quando há termo ativo).
   - Ao digitar, `searchDraft` é aplicado a `search` após debounce de `300ms` (`CATEGORY_SEARCH_DEBOUNCE_MS`), resetando `page` para `1`.
   - Apenas termos não vazios após `trim()` são enviados no parâmetro `search` de `GET /categories` (o backend casa tanto o nome da raiz quanto de subcategorias, retornando a árvore filtrada).
5. **Visão de arquivadas (`filterCategoryTreeForManagementView`):**
   - Acionada pelo menu `⋮` no cabeçalho (destacado em `state-warning` quando ativo).
   - Alterna `archiveView` entre `'active'` (`includeArchived: false`) e `'archived'` (`includeArchived: true`), resetando `page` para `1`.
   - Em `'active'`, exibe apenas raízes ativas (`!root.isArchived`) com subcategorias ativas (`!child.isArchived`).
   - Em `'archived'`, exibe:
     1. Raízes arquivadas (`root.isArchived === true`) com suas subcategorias arquivadas;
     2. Raízes **ativas** (`root.isArchived === false`) que possuam ao menos uma subcategoria arquivada (`isContextOnlyActiveParent: true`), exibindo sob elas apenas as filhas arquivadas, mantendo o status `Ativa` da raiz (sem oferecer `Restaurar` ou `+ Subcategoria` na raiz de contexto) e auto-expandindo o grupo.
6. **Paginação (`CategoriesPagination`):**
   - Orientada exclusivamente às **categorias raiz** (`meta.total`, `page`, `limit` retornados pelo backend). `page` é estado local derivado dessa paginação do servidor (não é lido da URL), portanto o limite `page <= 10000` do backend não exige parser de URL nesta listagem.
   - Exibida apenas quando há raízes visíveis (`visibleCategories.length > 0`).
   - Permite escolher tamanho de página (`10`, `20`, `50`, `100` — reseta `page` para `1`) e navegar entre Primeira, Anterior, Próxima e Última página.

## Estados de Interface e Recuperação

| Estado | Comportamento observado | Recuperação / Próximo passo |
| --- | --- | --- |
| Loading inicial | `CategoriesSkeleton` (6 linhas pulsantes) | Aguarda `GET /categories` |
| Refetch em segundo plano | Texto discreto `Atualizando categorias...` mantendo a árvore visível | Atualização automática |
| Empty (com busca ativa) | `Nenhuma categoria encontrada` (sem CTA de criação) | Limpar busca |
| Empty (visão arquivadas) | `Sem <tipo> arquivadas` (sem CTA de criação) | Voltar para ativas |
| Empty (ativas sem busca) | `Nenhuma categoria de <tipo> ainda` + `CategoryCreateButton` | Abrir criação |
| Error | `CategoriesErrorState` com `ApiErrorAlert` (`categories.list`) | Botão `Tentar novamente` (`refetch()`) |

## Segurança e Privacidade

- Sessão exclusivamente via cookies HttpOnly (`withCredentials: true`); nenhum `userId` é trafegado pelo frontend.
- `401` aciona refresh centralizado; `403 EMAIL_VERIFICATION_REQUIRED` redireciona para `/email-verification-pending`.

## Consumo de Backend

| Operação | Autenticação | Contrato relevante | Efeito / Cache | Erros e recuperação | Fonte |
| --- | --- | --- | --- | --- | --- |
| `GET /categories` | Cookie HttpOnly | Query `page`, `limit`, `type`, `includeArchived`, `search?`; retorna `CategoryListResponse` com `data: CategoryTreeItem[]` (raízes + `children[]`) | `['categories', params]` (`staleTime: 30s`, `retry < 2`) | `CATEGORY_INVALID_LIST_QUERY`, `401`, `429`, `5xx` → `ApiErrorAlert` + retry | `personal-finance-backend:docs/integrations/categories/list-categories.md` |
