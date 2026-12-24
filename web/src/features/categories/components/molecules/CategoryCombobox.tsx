import { useMemo, useState } from 'react'
import { ChevronsUpDown, CircleDashed, Loader2 } from 'lucide-react'
import { Button } from '@/shared/components/ui/button'
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/shared/components/ui/popover'
import { cn } from '@/shared/lib/utils'
import type { Category, CategoryTreeItem } from '../../types/category.types'
import {
  buildCategoryLookup,
  formatCategoryHierarchyLabel,
  normalizeCategoryTree,
} from '../../utils/category.utils'
import {
  CategoryHierarchyCommand,
  type CategoryHierarchyAllOption,
} from './CategoryHierarchyCommand'
import { CategoryVisualBadge } from './CategoryVisualBadge'

export interface CategoryComboboxProps {
  categories: ReadonlyArray<Category | CategoryTreeItem>
  value: string | null
  onValueChange: (categoryId: string | null) => void
  placeholder?: string
  allOption?: CategoryHierarchyAllOption
  rootsOnly?: boolean
  excludeCategoryId?: string
  highlightParentId?: string | null
  searchPlaceholder?: string
  emptyMessage?: string
  ariaLabel?: string
  id?: string
  invalid?: boolean
  disabled?: boolean
  isLoading?: boolean
  triggerClassName?: string
  contentClassName?: string
}

/** Accessible searchable combobox for selecting root categories and indented subcategories. */
export function CategoryCombobox({
  categories,
  value,
  onValueChange,
  placeholder = 'Escolha uma categoria',
  allOption,
  rootsOnly = false,
  excludeCategoryId,
  highlightParentId = null,
  searchPlaceholder = 'Buscar categoria...',
  emptyMessage = 'Nenhuma categoria encontrada.',
  ariaLabel = 'Categoria',
  id,
  invalid = false,
  disabled = false,
  isLoading = false,
  triggerClassName,
  contentClassName,
}: CategoryComboboxProps) {
  const [open, setOpen] = useState(false)

  const normalizedCategories = useMemo(
    () => normalizeCategoryTree(categories),
    [categories]
  )

  const lookup = useMemo(
    () => buildCategoryLookup(normalizedCategories),
    [normalizedCategories]
  )

  const selectedCategory = value ? (lookup.byId.get(value) ?? null) : null
  const selectedParent = selectedCategory
    ? (lookup.parentById.get(selectedCategory.id) ?? null)
    : null
  const selectedLabel = selectedCategory
    ? formatCategoryHierarchyLabel(selectedCategory, selectedParent)
    : null

  const handleSelect = (nextCategoryId: string | null) => {
    onValueChange(nextCategoryId)
    setOpen(false)
  }

  return (
    <Popover open={open} onOpenChange={setOpen} modal={false}>
      <PopoverTrigger asChild>
        <Button
          id={id}
          type="button"
          variant="outline"
          role="combobox"
          aria-expanded={open}
          aria-label={ariaLabel}
          aria-invalid={invalid || undefined}
          disabled={disabled || isLoading}
          className={cn(
            'h-11 w-full min-w-0 justify-between gap-2 rounded-xl border-border bg-secondary px-3 font-normal text-foreground hover:bg-secondary/80',
            triggerClassName
          )}
        >
          <span className="flex min-w-0 flex-1 items-center gap-2 text-left">
            {isLoading ? (
              <>
                <Loader2
                  className="size-4 shrink-0 animate-spin text-muted-foreground"
                  aria-hidden="true"
                />
                <span className="truncate text-muted-foreground">
                  Carregando categorias...
                </span>
              </>
            ) : selectedCategory && selectedLabel ? (
              <>
                <CategoryVisualBadge
                  category={selectedCategory}
                  parent={selectedParent}
                  size="sm"
                />
                <span className="truncate" title={selectedLabel}>
                  {selectedLabel}
                </span>
              </>
            ) : allOption && value === null ? (
              <>
                <span
                  aria-hidden="true"
                  className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-card text-muted-foreground"
                >
                  <CircleDashed className="size-3.5" />
                </span>
                <span className="truncate">{allOption.label}</span>
              </>
            ) : (
              <span className="truncate text-muted-foreground">
                {placeholder}
              </span>
            )}
          </span>
          <ChevronsUpDown
            className="size-4 shrink-0 text-muted-foreground"
            aria-hidden="true"
          />
        </Button>
      </PopoverTrigger>
      <PopoverContent
        align="start"
        className={cn(
          'w-(--radix-popover-trigger-width) min-w-64 rounded-2xl border border-border bg-popover p-0 text-popover-foreground shadow-lg',
          contentClassName
        )}
      >
        <CategoryHierarchyCommand
          categories={normalizedCategories}
          selectedId={value}
          onSelect={handleSelect}
          allOption={allOption}
          rootsOnly={rootsOnly}
          excludeCategoryId={excludeCategoryId}
          highlightParentId={highlightParentId}
          searchPlaceholder={searchPlaceholder}
          emptyMessage={emptyMessage}
        />
      </PopoverContent>
    </Popover>
  )
}
