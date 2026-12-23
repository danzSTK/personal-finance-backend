import {
  CATEGORY_COLOR_OPTIONS,
  CATEGORY_ICON_OPTIONS,
  CATEGORY_TYPE_LABELS,
  DEFAULT_CATEGORY_COLOR_BY_TYPE,
  DEFAULT_CATEGORY_ICON_BY_TYPE,
} from '../constants/category.constants'
import type {
  Category,
  CategoryManagementType,
  CategoryTreeItem,
  CategoryType,
  ManageableCategoryType,
} from '../types/category.types'
import type { CategoryArchiveView } from '../types/category-ui.types'

const LEGACY_CATEGORY_COLOR_ALIASES: Record<string, string> = {
  'var(--state-expense)': 'orange',
  'var(--state-income)': 'emerald',
  'var(--state-warning)': 'amber',
  'var(--state-info)': 'blue',
  'var(--brand)': 'violet',
  coral: 'orange',
  brand: 'violet',
}

export interface CategoryLookup {
  byId: Map<string, Category>
  parentById: Map<string, CategoryTreeItem>
}

export interface CategoryManagementTreeItem extends CategoryTreeItem {
  isContextOnlyActiveParent: boolean
}

export const getCategoryTypeLabel = (type: CategoryType): string =>
  CATEGORY_TYPE_LABELS[type]

export const parseCategoryManagementType = (
  value: string | null
): CategoryManagementType | null =>
  value === 'INCOME' || value === 'EXPENSE' ? value : null

export const isManagementType = (
  type: CategoryType
): type is ManageableCategoryType =>
  type === 'INCOME' || type === 'EXPENSE' || type === 'INVESTMENT'

export const isSubcategory = (category: Pick<Category, 'parentId'>): boolean =>
  category.parentId !== null && category.parentId !== undefined

export const isRootCategory = (category: Pick<Category, 'parentId'>): boolean =>
  !isSubcategory(category)

export const canManageCategory = (category: Category): boolean =>
  category.isEditable &&
  category.isVisibleInManagement &&
  !category.isSystem &&
  isManagementType(category.type)

export const canRestoreCategory = (category: Category): boolean =>
  category.isArchived && !category.isSystem && isManagementType(category.type)

export const canCreateSubcategory = (category: Category): boolean =>
  canManageCategory(category) && !category.isArchived && isRootCategory(category)

export const canRestoreSubcategory = (
  category: Category,
  parent?: Pick<Category, 'isArchived'> | null
): boolean => canRestoreCategory(category) && (!parent || !parent.isArchived)

export const getCategoryIconKey = (
  category: Pick<Category, 'iconKey' | 'icon'>
) => category.iconKey ?? category.icon ?? null

export const getCategoryColorToken = (
  category: Pick<Category, 'colorToken' | 'color'>
) => category.colorToken ?? category.color ?? null

export const getCategoryIconOption = (value: string | null | undefined) =>
  CATEGORY_ICON_OPTIONS.find((option) => option.key === value) ??
  CATEGORY_ICON_OPTIONS[0]

export const getCategoryColorOption = (
  value: string | null | undefined,
  fallbackType: CategoryManagementType
) => {
  const normalizedValue = value
    ? (LEGACY_CATEGORY_COLOR_ALIASES[value] ?? value)
    : null

  return (
    CATEGORY_COLOR_OPTIONS.find((option) => option.key === normalizedValue) ??
    CATEGORY_COLOR_OPTIONS.find(
      (option) =>
        normalizedValue !== null &&
        option.hex.toLowerCase() === normalizedValue.toLowerCase()
    ) ??
    CATEGORY_COLOR_OPTIONS.find(
      (option) => option.key === DEFAULT_CATEGORY_COLOR_BY_TYPE[fallbackType]
    ) ??
    CATEGORY_COLOR_OPTIONS[0]
  )
}

export const resolveCategoryColorOption = (
  category: Pick<Category, 'colorToken' | 'color'> & { type?: CategoryType },
  parent?: Pick<Category, 'colorToken' | 'color'> | null,
  fallbackType?: CategoryManagementType
) => {
  const effectiveFallbackType: CategoryManagementType =
    fallbackType ?? (category.type === 'INCOME' ? 'INCOME' : 'EXPENSE')
  const ownColorToken = getCategoryColorToken(category)
  const resolvedToken =
    ownColorToken ?? (parent ? getCategoryColorToken(parent) : null)

  return getCategoryColorOption(resolvedToken, effectiveFallbackType)
}

export const resolveCategoryIconOption = (
  category: Pick<Category, 'iconKey' | 'icon'>,
  parent?: Pick<Category, 'iconKey' | 'icon'> | null
) => {
  const ownIconKey = getCategoryIconKey(category)
  const resolvedIconKey =
    ownIconKey ?? (parent ? getCategoryIconKey(parent) : null)

  return getCategoryIconOption(resolvedIconKey)
}

export const formatCategoryHierarchyLabel = (
  category: Pick<Category, 'displayName'>,
  parent?: Pick<Category, 'displayName'> | null
): string =>
  parent
    ? `${parent.displayName} › ${category.displayName}`
    : category.displayName

const hasChildrenArray = (
  item: Category | CategoryTreeItem
): item is CategoryTreeItem =>
  'children' in item && Array.isArray(item.children)

export const normalizeCategoryTree = (
  items: ReadonlyArray<Category | CategoryTreeItem>
): CategoryTreeItem[] => {
  const rootMap = new Map<string, CategoryTreeItem>()
  const looseChildren: Category[] = []

  for (const item of items) {
    if (isSubcategory(item)) {
      looseChildren.push(item)
      continue
    }

    const existingChildren = hasChildrenArray(item)
      ? item.children.map((child) => ({
          ...child,
          parentId: child.parentId ?? item.id,
        }))
      : []

    rootMap.set(item.id, {
      ...item,
      parentId: null,
      children: existingChildren,
    })
  }

  for (const child of looseChildren) {
    if (!child.parentId) {
      continue
    }

    const parent = rootMap.get(child.parentId)
    if (!parent) {
      continue
    }

    if (!parent.children.some((existing) => existing.id === child.id)) {
      parent.children.push(child)
    }
  }

  return Array.from(rootMap.values())
}

export const flattenCategoryTree = (
  roots: ReadonlyArray<Category | CategoryTreeItem>
): Category[] => {
  const normalized = normalizeCategoryTree(roots)
  const flattened: Category[] = []
  const seenIds = new Set<string>()

  for (const root of normalized) {
    flattened.push(root)
    seenIds.add(root.id)

    for (const child of root.children) {
      if (!seenIds.has(child.id)) {
        flattened.push(child)
        seenIds.add(child.id)
      }
    }
  }

  for (const item of roots) {
    if (!seenIds.has(item.id)) {
      flattened.push(item)
      seenIds.add(item.id)
    }
  }

  return flattened
}

export const buildCategoryLookup = (
  roots: ReadonlyArray<Category | CategoryTreeItem>
): CategoryLookup => {
  const normalized = normalizeCategoryTree(roots)
  const byId = new Map<string, Category>()
  const parentById = new Map<string, CategoryTreeItem>()

  for (const root of normalized) {
    byId.set(root.id, root)

    for (const child of root.children) {
      byId.set(child.id, child)
      parentById.set(child.id, root)
    }
  }

  for (const item of roots) {
    if (!byId.has(item.id)) {
      byId.set(item.id, item)
    }
  }

  return { byId, parentById }
}

export const filterCategoryTreeForManagementView = (
  roots: ReadonlyArray<Category | CategoryTreeItem>,
  activeType: CategoryManagementType,
  archiveView: CategoryArchiveView
): CategoryManagementTreeItem[] => {
  const normalized = normalizeCategoryTree(roots)
  const filtered: CategoryManagementTreeItem[] = []

  for (const root of normalized) {
    if (root.type !== activeType) {
      continue
    }

    if (archiveView === 'active') {
      if (root.isArchived) {
        continue
      }

      filtered.push({
        ...root,
        children: root.children.filter((child) => !child.isArchived),
        isContextOnlyActiveParent: false,
      })
      continue
    }

    const archivedChildren = root.children.filter((child) => child.isArchived)

    if (root.isArchived) {
      filtered.push({
        ...root,
        children: archivedChildren,
        isContextOnlyActiveParent: false,
      })
    } else if (archivedChildren.length > 0) {
      filtered.push({
        ...root,
        children: archivedChildren,
        isContextOnlyActiveParent: true,
      })
    }
  }

  return filtered
}

export const filterActiveCategoryTree = (
  roots: ReadonlyArray<Category | CategoryTreeItem>,
  filterType?: CategoryType
): CategoryTreeItem[] =>
  normalizeCategoryTree(roots)
    .filter(
      (root) =>
        !root.isArchived && (filterType === undefined || root.type === filterType)
    )
    .map((root) => ({
      ...root,
      children: root.children.filter(
        (child) =>
          !child.isArchived &&
          (filterType === undefined || child.type === filterType)
      ),
    }))

export const getDefaultCategoryColor = (type: CategoryManagementType) =>
  DEFAULT_CATEGORY_COLOR_BY_TYPE[type]

export const getDefaultCategoryIcon = (type: CategoryManagementType) =>
  DEFAULT_CATEGORY_ICON_BY_TYPE[type]

export const categoryTypeTone = (type: CategoryType) => {
  if (type === 'INCOME') {
    return 'text-state-income bg-state-income/10'
  }

  if (type === 'EXPENSE') {
    return 'text-state-expense bg-state-expense/10'
  }

  return 'text-state-info bg-state-info/10'
}
