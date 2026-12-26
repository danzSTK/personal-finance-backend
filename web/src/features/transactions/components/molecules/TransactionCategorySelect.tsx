import { CircleDashed } from 'lucide-react'
import {
  CategoryCombobox,
  CategoryVisualBadge,
  formatCategoryHierarchyLabel,
  type Category,
  type CategoryTreeItem,
} from '@/features/categories'
import { cn } from '@/shared/lib/utils'

const DEFAULT_TRIGGER_CLASS_NAME =
  'h-11 w-full min-w-0 rounded-xl border-border bg-secondary text-foreground focus:ring-0 focus:ring-offset-0 focus-visible:ring-0 focus-visible:ring-offset-0'

export interface CategorySelectLabelProps {
  category: Category | null
  parent?: Category | null
  fallback?: string
}

/** Displays a category's icon, color badge, and truncated hierarchy name with optional parent visual inheritance. */
export function CategorySelectLabel({
  category,
  parent = null,
  fallback = 'Categoria',
}: CategorySelectLabelProps) {
  if (!category) {
    return (
      <div className="flex min-w-0 items-center gap-2">
        <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-state-info/10 text-state-info">
          <CircleDashed className="h-4 w-4" aria-hidden="true" />
        </span>
        <span className="truncate">{fallback}</span>
      </div>
    )
  }

  const label = formatCategoryHierarchyLabel(category, parent)

  return (
    <div className="flex min-w-0 items-center gap-2">
      <CategoryVisualBadge category={category} parent={parent} size="sm" />
      <span className="truncate" title={label}>
        {label}
      </span>
    </div>
  )
}

export interface TransactionCategorySelectProps {
  categories: ReadonlyArray<Category | CategoryTreeItem>
  value: string
  onValueChange: (value: string) => void
  placeholder?: string
  ariaLabel?: string
  invalid?: boolean
  disabled?: boolean
  isLoading?: boolean
  triggerClassName?: string
}

/** Reusable searchable hierarchical category selector backed by CategoryCombobox. */
export function TransactionCategorySelect({
  categories,
  value,
  onValueChange,
  placeholder = 'Escolha uma categoria',
  ariaLabel = 'Categoria',
  invalid = false,
  disabled = false,
  isLoading = false,
  triggerClassName,
}: TransactionCategorySelectProps) {
  return (
    <CategoryCombobox
      categories={categories}
      value={value || null}
      onValueChange={(nextCategoryId) => onValueChange(nextCategoryId ?? '')}
      placeholder={placeholder}
      ariaLabel={ariaLabel}
      invalid={invalid}
      disabled={disabled}
      isLoading={isLoading}
      triggerClassName={cn(DEFAULT_TRIGGER_CLASS_NAME, triggerClassName)}
    />
  )
}
