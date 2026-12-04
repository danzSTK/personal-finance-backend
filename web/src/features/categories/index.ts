export {
  useCategories,
  type UseCategoriesOptions,
} from './api/queries'
export {
  CategoryCombobox,
  type CategoryComboboxProps,
} from './components/molecules/CategoryCombobox'
export {
  CategoryHierarchyCommand,
  type CategoryHierarchyAllOption,
  type CategoryHierarchyCommandProps,
} from './components/molecules/CategoryHierarchyCommand'
export {
  CategoryVisualBadge,
  type CategoryVisualBadgeProps,
  type CategoryVisualBadgeSize,
} from './components/molecules/CategoryVisualBadge'
export type {
  Category,
  CategoryListResponse,
  CategoryManagementType,
  CategoryObjectType,
  CategoryTreeItem,
  CategoryType,
  ManageableCategoryType,
} from './types/category.types'
export {
  buildCategoryLookup,
  canCreateSubcategory,
  canRestoreSubcategory,
  filterActiveCategoryTree,
  filterCategoryTreeForManagementView,
  flattenCategoryTree,
  formatCategoryHierarchyLabel,
  getCategoryColorOption,
  getCategoryColorToken,
  getCategoryIconKey,
  getCategoryIconOption,
  isRootCategory,
  isSubcategory,
  normalizeCategoryTree,
  resolveCategoryColorOption,
  resolveCategoryIconOption,
  type CategoryLookup,
  type CategoryManagementTreeItem,
} from './utils/category.utils'
