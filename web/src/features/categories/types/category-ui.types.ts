import type {
  Category,
  CategoryManagementType,
  CategoryTreeItem,
} from './category.types'

export type CategorySheetState =
  | {
      mode: 'create'
      type: CategoryManagementType
      initialParent?: CategoryTreeItem | null
    }
  | {
      mode: 'edit'
      category: Category
      parent?: CategoryTreeItem | null
      hasKnownChildren?: boolean
    }
  | null

export type CategoryArchiveView = 'active' | 'archived'

export type CategoryDeleteState =
  | {
      mode: 'confirm'
      category: Category
      hasKnownChildren?: boolean
    }
  | {
      mode: 'merge'
      category: Category
    }
  | null
