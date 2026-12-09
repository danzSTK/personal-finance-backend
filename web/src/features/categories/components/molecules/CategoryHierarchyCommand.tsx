import { Fragment, useMemo, useState } from 'react'
import { CircleDashed } from 'lucide-react'
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
} from '@/shared/components/ui/command'
import { cn } from '@/shared/lib/utils'
import type { Category, CategoryTreeItem } from '../../types/category.types'
import { normalizeCategoryTree } from '../../utils/category.utils'
import { CategoryVisualBadge } from './CategoryVisualBadge'

export interface CategoryHierarchyAllOption {
  value: string
  label: string
  description?: string
}

export interface CategoryHierarchyCommandProps {
  categories: ReadonlyArray<Category | CategoryTreeItem>
  selectedId: string | null
  onSelect: (categoryId: string | null) => void
  allOption?: CategoryHierarchyAllOption
  rootsOnly?: boolean
  excludeCategoryId?: string
  highlightParentId?: string | null
  searchPlaceholder?: string
  emptyMessage?: string
  className?: string
  listClassName?: string
}

const normalizeSearchText = (text: string): string =>
  text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()

const filterCategoryCommandItem = (
  value: string,
  search: string,
  keywords?: string[]
): number => {
  const normalizedSearch = normalizeSearchText(search)
  if (!normalizedSearch) {
    return 1
  }

  const haystack =
    keywords && keywords.length > 0
      ? keywords.map(normalizeSearchText).join(' ')
      : normalizeSearchText(value)

  if (haystack.includes(normalizedSearch)) {
    return 1
  }

  const tokens = normalizedSearch.split(/\s+/).filter(Boolean)
  if (tokens.length > 1 && tokens.every((token) => haystack.includes(token))) {
    return 0.8
  }

  return 0
}

/** Searchable hierarchical category list built on cmdk for comboboxes and inline dialogs. */
export function CategoryHierarchyCommand({
  categories,
  selectedId,
  onSelect,
  allOption,
  rootsOnly = false,
  excludeCategoryId,
  highlightParentId = null,
  searchPlaceholder = 'Buscar categoria...',
  emptyMessage = 'Nenhuma categoria encontrada.',
  className,
  listClassName,
}: CategoryHierarchyCommandProps) {
  const [search, setSearch] = useState('')
  const hasSearch = search.trim() !== ''

  const tree = useMemo(
    () => normalizeCategoryTree(categories),
    [categories]
  )

  const visibleRoots = useMemo(
    () =>
      tree
        .filter((root) => root.id !== excludeCategoryId)
        .map((root) => ({
          ...root,
          children: rootsOnly
            ? []
            : root.children.filter((child) => child.id !== excludeCategoryId),
        })),
    [excludeCategoryId, rootsOnly, tree]
  )

  return (
    <Command
      filter={filterCategoryCommandItem}
      className={cn(
        'rounded-2xl bg-popover text-popover-foreground',
        className
      )}
    >
      <CommandInput
        value={search}
        onValueChange={setSearch}
        placeholder={searchPlaceholder}
      />
      <CommandList className={cn('max-h-72 p-1', listClassName)}>
        <CommandEmpty className="py-6 text-center text-sm text-muted-foreground">
          {emptyMessage}
        </CommandEmpty>

        {allOption ? (
          <CommandGroup>
            <CommandItem
              value={`__all__ ${allOption.value} ${allOption.label}`}
              keywords={
                allOption.description
                  ? [allOption.label, allOption.description]
                  : [allOption.label]
              }
              data-checked={selectedId === null ? 'true' : undefined}
              onSelect={() => onSelect(null)}
              className="min-h-10 cursor-pointer gap-2.5 rounded-xl px-2.5 py-2"
            >
              <span
                aria-hidden="true"
                className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-secondary text-muted-foreground"
              >
                <CircleDashed className="size-3.5" />
              </span>
              <div className="flex min-w-0 flex-1 flex-col">
                <span className="truncate font-medium text-foreground">
                  {allOption.label}
                </span>
                {allOption.description ? (
                  <span className="truncate text-xs text-muted-foreground">
                    {allOption.description}
                  </span>
                ) : null}
              </div>
            </CommandItem>
          </CommandGroup>
        ) : null}

        {allOption && visibleRoots.length > 0 ? <CommandSeparator /> : null}

        {visibleRoots.length > 0 ? (
          <CommandGroup>
            {visibleRoots.map((root) => {
              const isRootSelected = selectedId === root.id
              const isHighlightedParent =
                highlightParentId !== null && highlightParentId === root.id

              return (
                <Fragment key={root.id}>
                  <CommandItem
                    value={`${root.id} ${root.displayName}`}
                    keywords={[root.displayName, root.name]}
                    data-checked={isRootSelected ? 'true' : undefined}
                    onSelect={() => onSelect(root.id)}
                    className="min-h-10 cursor-pointer gap-2.5 rounded-xl px-2.5 py-2"
                  >
                    <CategoryVisualBadge category={root} size="sm" />
                    <span className="min-w-0 flex-1 truncate font-medium text-foreground">
                      {root.displayName}
                    </span>
                    {isHighlightedParent ? (
                      <span className="shrink-0 rounded-full bg-primary/15 px-2 py-0.5 text-[11px] font-medium text-primary">
                        Categoria principal
                      </span>
                    ) : null}
                  </CommandItem>

                  {root.children.map((child) => {
                    const isChildSelected = selectedId === child.id

                    return (
                      <CommandItem
                        key={child.id}
                        value={`${child.id} ${root.displayName} ${child.displayName}`}
                        keywords={[
                          child.displayName,
                          child.name,
                          root.displayName,
                          root.name,
                        ]}
                        data-checked={isChildSelected ? 'true' : undefined}
                        onSelect={() => onSelect(child.id)}
                        className="ml-3 min-h-9 cursor-pointer gap-2.5 rounded-l-none rounded-r-xl border-l border-border py-1.5 pl-6 pr-2.5"
                      >
                        <CategoryVisualBadge
                          category={child}
                          parent={root}
                          size="sm"
                        />
                        <div className="flex min-w-0 flex-1 flex-col">
                          <span className="truncate text-sm text-foreground">
                            {child.displayName}
                          </span>
                          {hasSearch ? (
                            <span className="truncate text-xs text-muted-foreground">
                              {root.displayName}
                            </span>
                          ) : (
                            <span className="sr-only">
                              em {root.displayName}
                            </span>
                          )}
                        </div>
                      </CommandItem>
                    )
                  })}
                </Fragment>
              )
            })}
          </CommandGroup>
        ) : null}
      </CommandList>
    </Command>
  )
}
