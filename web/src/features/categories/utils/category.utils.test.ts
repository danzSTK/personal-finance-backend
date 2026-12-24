import { describe, expect, it } from 'vitest'
import type { Category, CategoryTreeItem } from '../types/category.types'
import {
  buildCategoryLookup,
  canCreateSubcategory,
  canRestoreSubcategory,
  filterActiveCategoryTree,
  filterCategoryTreeForManagementView,
  flattenCategoryTree,
  formatCategoryHierarchyLabel,
  isRootCategory,
  isSubcategory,
  normalizeCategoryTree,
  resolveCategoryColorOption,
  resolveCategoryIconOption,
} from './category.utils'

const createCategory = (overrides: Partial<Category> = {}): Category => ({
  object: 'category.item',
  id: 'cat-1',
  parentId: null,
  name: 'alimentacao',
  displayName: 'Alimentação',
  description: null,
  type: 'EXPENSE',
  colorToken: 'orange',
  iconKey: 'utensils',
  isSystem: false,
  includeInReports: true,
  isArchived: false,
  archivedAt: null,
  sortOrder: 1,
  isEditable: true,
  isVisibleInManagement: true,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
  ...overrides,
})

const createTreeItem = (
  overrides: Partial<CategoryTreeItem> = {}
): CategoryTreeItem => ({
  ...createCategory({ object: 'category.tree_item', ...overrides }),
  parentId: null,
  children: overrides.children ?? [],
})

describe('category.utils hierarchy & visual inheritance helpers', () => {
  describe('isSubcategory / isRootCategory', () => {
    it('identifica corretamente categorias raiz e subcategorias', () => {
      const root = createCategory({ id: 'root-1', parentId: null })
      const child = createCategory({ id: 'child-1', parentId: 'root-1' })

      expect(isRootCategory(root)).toBe(true)
      expect(isSubcategory(root)).toBe(false)

      expect(isRootCategory(child)).toBe(false)
      expect(isSubcategory(child)).toBe(true)
    })
  })

  describe('normalizeCategoryTree', () => {
    it('preserva CategoryTreeItem[] sem mutar a entrada e garante parentId nas filhas', () => {
      const child = createCategory({
        id: 'child-1',
        parentId: 'root-1',
        displayName: 'Supermercado',
        name: 'supermercado',
      })
      const root = createTreeItem({
        id: 'root-1',
        children: [child],
      })

      const normalized = normalizeCategoryTree([root])

      expect(normalized).toHaveLength(1)
      expect(normalized[0].parentId).toBeNull()
      expect(normalized[0].children).toHaveLength(1)
      expect(normalized[0].children[0].id).toBe('child-1')
      expect(normalized[0].children[0].parentId).toBe('root-1')
      expect(normalized[0].children).not.toBe(root.children)
    })

    it('normaliza listas planas legadas sem children e agrupa subcategorias sob o respectivo pai', () => {
      const rootA = createCategory({
        id: 'root-a',
        parentId: null,
        displayName: 'Alimentação',
      })
      const childA1 = createCategory({
        id: 'child-a1',
        parentId: 'root-a',
        displayName: 'Supermercado',
      })
      const rootB = createCategory({
        id: 'root-b',
        parentId: null,
        displayName: 'Transporte',
      })

      const normalized = normalizeCategoryTree([rootA, childA1, rootB])

      expect(normalized).toHaveLength(2)
      expect(normalized[0].id).toBe('root-a')
      expect(normalized[0].children.map((item) => item.id)).toEqual([
        'child-a1',
      ])
      expect(normalized[1].id).toBe('root-b')
      expect(normalized[1].children).toEqual([])
    })

    it('evita duplicar subcategoria já presente em root.children', () => {
      const child = createCategory({ id: 'child-1', parentId: 'root-1' })
      const root = createTreeItem({ id: 'root-1', children: [child] })

      const normalized = normalizeCategoryTree([root, child])

      expect(normalized).toHaveLength(1)
      expect(normalized[0].children).toHaveLength(1)
    })
  })

  describe('flattenCategoryTree', () => {
    it('achata a árvore em ordem determinística pai seguido de suas filhas', () => {
      const child1 = createCategory({ id: 'child-1', parentId: 'root-1' })
      const child2 = createCategory({ id: 'child-2', parentId: 'root-1' })
      const root1 = createTreeItem({ id: 'root-1', children: [child1, child2] })
      const root2 = createTreeItem({ id: 'root-2', children: [] })

      const flattened = flattenCategoryTree([root1, root2])

      expect(flattened.map((item) => item.id)).toEqual([
        'root-1',
        'child-1',
        'child-2',
        'root-2',
      ])
    })

    it('preserva subcategoria órfã quando entrada plana não contém o pai', () => {
      const orphan = createCategory({ id: 'orphan-1', parentId: 'missing-root' })

      const flattened = flattenCategoryTree([orphan])

      expect(flattened.map((item) => item.id)).toEqual(['orphan-1'])
    })
  })

  describe('buildCategoryLookup', () => {
    it('indexa raízes e subcategorias em byId e mapeia pai em parentById', () => {
      const child = createCategory({
        id: 'child-1',
        parentId: 'root-1',
        displayName: 'Restaurante',
      })
      const root = createTreeItem({
        id: 'root-1',
        displayName: 'Alimentação',
        children: [child],
      })

      const lookup = buildCategoryLookup([root])

      expect(lookup.byId.get('root-1')?.displayName).toBe('Alimentação')
      expect(lookup.byId.get('child-1')?.displayName).toBe('Restaurante')
      expect(lookup.parentById.get('root-1')).toBeUndefined()
      expect(lookup.parentById.get('child-1')?.id).toBe('root-1')
    })
  })

  describe('resolveCategoryColorOption', () => {
    it('usa a cor própria da subcategoria quando preenchida', () => {
      const parent = createCategory({ colorToken: 'orange', type: 'EXPENSE' })
      const child = createCategory({
        parentId: parent.id,
        colorToken: 'blue',
        type: 'EXPENSE',
      })

      expect(resolveCategoryColorOption(child, parent, 'EXPENSE').key).toBe(
        'blue'
      )
    })

    it('herda a cor da categoria pai quando colorToken da subcategoria é null', () => {
      const parent = createCategory({ colorToken: 'violet', type: 'EXPENSE' })
      const child = createCategory({
        parentId: parent.id,
        colorToken: null,
        type: 'EXPENSE',
      })

      expect(resolveCategoryColorOption(child, parent, 'EXPENSE').key).toBe(
        'violet'
      )
    })

    it('cai no default do tipo quando subcategoria e pai não têm cor', () => {
      const parent = createCategory({ colorToken: null, type: 'INCOME' })
      const child = createCategory({
        parentId: parent.id,
        colorToken: null,
        type: 'INCOME',
      })

      expect(resolveCategoryColorOption(child, parent, 'INCOME').key).toBe(
        'emerald'
      )
      expect(resolveCategoryColorOption(child, parent).key).toBe('emerald')
    })
  })

  describe('resolveCategoryIconOption', () => {
    it('usa o ícone próprio da subcategoria quando preenchido', () => {
      const parent = createCategory({ iconKey: 'utensils' })
      const child = createCategory({
        parentId: parent.id,
        iconKey: 'shopping-cart',
      })

      expect(resolveCategoryIconOption(child, parent).key).toBe('shopping-cart')
    })

    it('herda o ícone da categoria pai quando iconKey da subcategoria é null', () => {
      const parent = createCategory({ iconKey: 'car' })
      const child = createCategory({
        parentId: parent.id,
        iconKey: null,
      })

      expect(resolveCategoryIconOption(child, parent).key).toBe('car')
    })

    it('cai no ícone padrão quando subcategoria e pai não têm ícone', () => {
      const parent = createCategory({ iconKey: null })
      const child = createCategory({
        parentId: parent.id,
        iconKey: null,
      })

      expect(resolveCategoryIconOption(child, parent).key).toBe('wallet')
    })
  })

  describe('formatCategoryHierarchyLabel', () => {
    it('formata Pai › Filha quando há categoria pai e apenas o nome quando raiz', () => {
      const parent = createCategory({ displayName: 'Alimentação' })
      const child = createCategory({ displayName: 'Outros' })

      expect(formatCategoryHierarchyLabel(child, parent)).toBe(
        'Alimentação › Outros'
      )
      expect(formatCategoryHierarchyLabel(parent, null)).toBe('Alimentação')
      expect(formatCategoryHierarchyLabel(parent)).toBe('Alimentação')
    })
  })

  describe('filterCategoryTreeForManagementView', () => {
    const activeChild = createCategory({
      id: 'child-active',
      parentId: 'root-mixed',
      type: 'EXPENSE',
      isArchived: false,
    })
    const archivedChild = createCategory({
      id: 'child-archived',
      parentId: 'root-mixed',
      type: 'EXPENSE',
      isArchived: true,
      archivedAt: '2026-02-01T00:00:00.000Z',
    })
    const activeRootWithMixedChildren = createTreeItem({
      id: 'root-mixed',
      type: 'EXPENSE',
      isArchived: false,
      children: [activeChild, archivedChild],
    })
    const activeRootWithoutArchivedChildren = createTreeItem({
      id: 'root-active-only',
      type: 'EXPENSE',
      isArchived: false,
      children: [
        createCategory({
          id: 'child-active-2',
          parentId: 'root-active-only',
          type: 'EXPENSE',
          isArchived: false,
        }),
      ],
    })
    const archivedRootWithArchivedChild = createTreeItem({
      id: 'root-archived',
      type: 'EXPENSE',
      isArchived: true,
      archivedAt: '2026-02-02T00:00:00.000Z',
      children: [
        createCategory({
          id: 'child-under-archived',
          parentId: 'root-archived',
          type: 'EXPENSE',
          isArchived: true,
        }),
      ],
    })
    const incomeRoot = createTreeItem({
      id: 'root-income',
      type: 'INCOME',
      isArchived: false,
      children: [],
    })

    const allRoots = [
      activeRootWithMixedChildren,
      activeRootWithoutArchivedChildren,
      archivedRootWithArchivedChild,
      incomeRoot,
    ]

    it('filtra apenas raízes e filhas ativas do tipo selecionado na visão active', () => {
      const result = filterCategoryTreeForManagementView(
        allRoots,
        'EXPENSE',
        'active'
      )

      expect(result.map((root) => root.id)).toEqual([
        'root-mixed',
        'root-active-only',
      ])
      expect(result[0].isContextOnlyActiveParent).toBe(false)
      expect(result[0].children.map((child) => child.id)).toEqual([
        'child-active',
      ])
      expect(result[1].children.map((child) => child.id)).toEqual([
        'child-active-2',
      ])
    })

    it('mantém raízes arquivadas e raízes ativas com filhas arquivadas na visão archived', () => {
      const result = filterCategoryTreeForManagementView(
        allRoots,
        'EXPENSE',
        'archived'
      )

      expect(result.map((root) => root.id)).toEqual([
        'root-mixed',
        'root-archived',
      ])

      expect(result[0].isContextOnlyActiveParent).toBe(true)
      expect(result[0].children.map((child) => child.id)).toEqual([
        'child-archived',
      ])

      expect(result[1].isContextOnlyActiveParent).toBe(false)
      expect(result[1].children.map((child) => child.id)).toEqual([
        'child-under-archived',
      ])
    })
  })

  describe('filterActiveCategoryTree', () => {
    it('retorna apenas raízes e subcategorias ativas e respeita filterType opcional', () => {
      const expenseRoot = createTreeItem({
        id: 'exp-1',
        type: 'EXPENSE',
        isArchived: false,
        children: [
          createCategory({
            id: 'exp-child-active',
            parentId: 'exp-1',
            type: 'EXPENSE',
            isArchived: false,
          }),
          createCategory({
            id: 'exp-child-archived',
            parentId: 'exp-1',
            type: 'EXPENSE',
            isArchived: true,
          }),
        ],
      })
      const archivedExpenseRoot = createTreeItem({
        id: 'exp-archived',
        type: 'EXPENSE',
        isArchived: true,
      })
      const incomeRoot = createTreeItem({
        id: 'inc-1',
        type: 'INCOME',
        isArchived: false,
      })

      const allActive = filterActiveCategoryTree([
        expenseRoot,
        archivedExpenseRoot,
        incomeRoot,
      ])
      expect(allActive.map((root) => root.id)).toEqual(['exp-1', 'inc-1'])
      expect(allActive[0].children.map((child) => child.id)).toEqual([
        'exp-child-active',
      ])

      const onlyExpenses = filterActiveCategoryTree(
        [expenseRoot, archivedExpenseRoot, incomeRoot],
        'EXPENSE'
      )
      expect(onlyExpenses.map((root) => root.id)).toEqual(['exp-1'])
    })
  })

  describe('canCreateSubcategory & canRestoreSubcategory', () => {
    it('permite criar subcategoria apenas em raiz ativa, gerenciável e não sistêmica', () => {
      expect(
        canCreateSubcategory(
          createCategory({
            parentId: null,
            isArchived: false,
            isSystem: false,
            isEditable: true,
            isVisibleInManagement: true,
            type: 'EXPENSE',
          })
        )
      ).toBe(true)

      expect(
        canCreateSubcategory(createCategory({ parentId: 'root-1' }))
      ).toBe(false)
      expect(canCreateSubcategory(createCategory({ isArchived: true }))).toBe(
        false
      )
      expect(canCreateSubcategory(createCategory({ isSystem: true }))).toBe(
        false
      )
      expect(
        canCreateSubcategory(createCategory({ type: 'TRANSFER' }))
      ).toBe(false)
    })

    it('bloqueia restauração de subcategoria quando a categoria pai está arquivada', () => {
      const archivedChild = createCategory({
        parentId: 'root-1',
        isArchived: true,
        isSystem: false,
        type: 'EXPENSE',
      })
      const activeParent = createCategory({ id: 'root-1', isArchived: false })
      const archivedParent = createCategory({ id: 'root-1', isArchived: true })

      expect(canRestoreSubcategory(archivedChild, activeParent)).toBe(true)
      expect(canRestoreSubcategory(archivedChild, archivedParent)).toBe(false)
      expect(canRestoreSubcategory(archivedChild, null)).toBe(true)
      expect(
        canRestoreSubcategory(
          createCategory({ ...archivedChild, isArchived: false }),
          activeParent
        )
      ).toBe(false)
      expect(
        canRestoreSubcategory(
          createCategory({ ...archivedChild, isSystem: true }),
          activeParent
        )
      ).toBe(false)
    })
  })
})
