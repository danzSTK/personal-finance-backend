import { Fragment } from 'react'
import {
  Archive,
  ArrowUpRight,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Edit3,
  EllipsisVertical,
  EyeOff,
  FolderPlus,
  Plus,
  RotateCcw,
  Trash2,
} from 'lucide-react'
import { Button } from '@/shared/components/ui/button'
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '@/shared/components/ui/collapsible'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/shared/components/ui/dropdown-menu'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/shared/components/ui/table'
import { cn } from '@/shared/lib/utils'
import type { Category, CategoryTreeItem } from '../../types/category.types'
import {
  canCreateSubcategory,
  canManageCategory,
  canRestoreCategory,
  canRestoreSubcategory,
  categoryTypeTone,
  getCategoryTypeLabel,
  isSubcategory,
  type CategoryManagementTreeItem,
} from '../../utils/category.utils'
import { CategoryVisualBadge } from '../molecules/CategoryVisualBadge'

export interface CategoriesTableProps {
  categories: CategoryManagementTreeItem[]
  expandedIds: ReadonlySet<string>
  isMutating: boolean
  onToggleExpand: (categoryId: string) => void
  onCreateSubcategory: (parent: CategoryTreeItem) => void
  onPromote: (category: Category) => void
  onEdit: (
    category: Category,
    parent?: CategoryTreeItem | null,
    hasKnownChildren?: boolean
  ) => void
  onArchive: (category: Category) => void
  onUnarchive: (category: Category) => void
  onDelete: (category: Category, hasKnownChildren?: boolean) => void
}

const formatSubcategoryCount = (count: number): string =>
  `${count} ${count === 1 ? 'subcategoria' : 'subcategorias'}`

export function CategoriesTable({
  categories,
  expandedIds,
  isMutating,
  onToggleExpand,
  onCreateSubcategory,
  onPromote,
  onEdit,
  onArchive,
  onUnarchive,
  onDelete,
}: CategoriesTableProps) {
  return (
    <>
      <div className="hidden max-w-full overflow-hidden rounded-2xl border border-border bg-card md:block">
        <Table className="min-w-[760px]">
          <TableHeader>
            <TableRow className="border-border hover:bg-transparent">
              <TableHead className="text-muted-foreground">Categoria</TableHead>
              <TableHead className="text-muted-foreground">Tipo</TableHead>
              <TableHead className="text-muted-foreground">Relatórios</TableHead>
              <TableHead className="text-muted-foreground">Ordem</TableHead>
              <TableHead className="text-muted-foreground">Status</TableHead>
              <TableHead className="w-auto text-right text-muted-foreground">
                <span className="sr-only">Ações</span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {categories.map((root) => {
              const hasChildren = root.children.length > 0
              const isExpanded = hasChildren && expandedIds.has(root.id)
              const hasActiveChildren = root.children.some(
                (child) => !child.isArchived
              )
              const canAddSubcategory =
                canCreateSubcategory(root) && !root.isContextOnlyActiveParent

              return (
                <Fragment key={root.id}>
                  <CategoryParentRow
                    root={root}
                    isExpanded={isExpanded}
                    hasChildren={hasChildren}
                    hasActiveChildren={hasActiveChildren}
                    canAddSubcategory={canAddSubcategory}
                    isMutating={isMutating}
                    onToggleExpand={() => onToggleExpand(root.id)}
                    onCreateSubcategory={() => onCreateSubcategory(root)}
                    onEdit={() => onEdit(root, null, hasChildren)}
                    onArchive={() => onArchive(root)}
                    onUnarchive={() => onUnarchive(root)}
                    onDelete={() => onDelete(root, hasChildren)}
                  />

                  {isExpanded ? (
                    <>
                      {root.children.map((child, index) => (
                        <CategoryChildRow
                          key={child.id}
                          rowId={
                            index === 0
                              ? `category-children-${root.id}`
                              : undefined
                          }
                          child={child}
                          parent={root}
                          isMutating={isMutating}
                          onPromote={() => onPromote(child)}
                          onEdit={() => onEdit(child, root, false)}
                          onArchive={() => onArchive(child)}
                          onUnarchive={() => onUnarchive(child)}
                          onDelete={() => onDelete(child, false)}
                        />
                      ))}

                      {canAddSubcategory ? (
                        <TableRow className="border-border bg-secondary/10 hover:bg-secondary/30">
                          <TableCell colSpan={6} className="py-1.5 pl-11">
                            <div className="border-l-2 border-border pl-3">
                              <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                disabled={isMutating}
                                className="h-8 rounded-lg px-2.5 text-xs font-medium text-muted-foreground hover:bg-accent hover:text-foreground"
                                onClick={() => onCreateSubcategory(root)}
                              >
                                <Plus
                                  className="h-3.5 w-3.5"
                                  aria-hidden="true"
                                />
                                Nova subcategoria em {root.displayName}
                              </Button>
                            </div>
                          </TableCell>
                        </TableRow>
                      ) : null}
                    </>
                  ) : null}
                </Fragment>
              )
            })}
          </TableBody>
        </Table>
      </div>

      <div className="grid gap-3 md:hidden">
        {categories.map((root) => (
          <CategoryMobileCard
            key={root.id}
            root={root}
            isExpanded={root.children.length > 0 && expandedIds.has(root.id)}
            isMutating={isMutating}
            onToggleExpand={() => onToggleExpand(root.id)}
            onCreateSubcategory={() => onCreateSubcategory(root)}
            onPromote={onPromote}
            onEdit={onEdit}
            onArchive={onArchive}
            onUnarchive={onUnarchive}
            onDelete={onDelete}
          />
        ))}
      </div>
    </>
  )
}

interface CategoryParentRowProps {
  root: CategoryManagementTreeItem
  isExpanded: boolean
  hasChildren: boolean
  hasActiveChildren: boolean
  canAddSubcategory: boolean
  isMutating: boolean
  onToggleExpand: () => void
  onCreateSubcategory: () => void
  onEdit: () => void
  onArchive: () => void
  onUnarchive: () => void
  onDelete: () => void
}

function CategoryParentRow({
  root,
  isExpanded,
  hasChildren,
  hasActiveChildren,
  canAddSubcategory,
  isMutating,
  onToggleExpand,
  onCreateSubcategory,
  onEdit,
  onArchive,
  onUnarchive,
  onDelete,
}: CategoryParentRowProps) {
  return (
    <TableRow
      className={cn(
        'border-border hover:bg-secondary/60',
        root.isArchived && 'opacity-75'
      )}
    >
      <TableCell className="min-w-72">
        <div className="flex min-w-0 items-center gap-3">
          {hasChildren ? (
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="h-8 w-8 shrink-0 rounded-lg text-muted-foreground hover:bg-accent hover:text-foreground"
              aria-expanded={isExpanded}
              aria-controls={`category-children-${root.id}`}
              aria-label={
                isExpanded
                  ? `Recolher subcategorias de ${root.displayName}`
                  : `Expandir subcategorias de ${root.displayName}`
              }
              onClick={onToggleExpand}
            >
              {isExpanded ? (
                <ChevronDown
                  className="h-4 w-4 transition-transform motion-reduce:transition-none"
                  aria-hidden="true"
                />
              ) : (
                <ChevronRight
                  className="h-4 w-4 transition-transform motion-reduce:transition-none"
                  aria-hidden="true"
                />
              )}
            </Button>
          ) : (
            <span className="h-8 w-8 shrink-0" aria-hidden="true" />
          )}

          <CategoryVisualBadge category={root} size="lg" />

          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="truncate font-medium text-foreground">
                {root.displayName}
              </span>
              {hasChildren ? (
                <span className="inline-flex shrink-0 rounded-full bg-secondary px-2 py-0.5 text-[11px] font-medium text-muted-foreground">
                  {formatSubcategoryCount(root.children.length)}
                </span>
              ) : null}
              {root.isContextOnlyActiveParent ? (
                <span className="inline-flex shrink-0 rounded-full bg-state-income/10 px-2 py-0.5 text-[11px] font-medium text-state-income">
                  Ativa
                </span>
              ) : null}
            </div>
            <span className="block max-w-md truncate text-xs text-muted-foreground">
              {root.isContextOnlyActiveParent
                ? 'Categoria principal ativa exibindo subcategorias arquivadas'
                : root.description?.trim() || 'Sem descrição'}
            </span>
          </div>
        </div>
      </TableCell>
      <TableCell>
        <span
          className={cn(
            'inline-flex rounded-full px-2.5 py-1 text-xs font-medium',
            categoryTypeTone(root.type)
          )}
        >
          {getCategoryTypeLabel(root.type)}
        </span>
      </TableCell>
      <TableCell>
        <span className="inline-flex items-center gap-2 rounded-lg bg-secondary px-3 py-2 text-xs text-muted-foreground">
          {root.includeInReports ? (
            <CheckCircle2
              className="h-3.5 w-3.5 text-state-info"
              aria-hidden="true"
            />
          ) : (
            <EyeOff
              className="h-3.5 w-3.5 text-muted-foreground"
              aria-hidden="true"
            />
          )}
          {root.includeInReports
            ? 'Entra nos relatórios'
            : 'Fora dos relatórios'}
        </span>
      </TableCell>
      <TableCell className="numeric text-muted-foreground">
        {root.sortOrder}
      </TableCell>
      <TableCell>
        <span
          className={cn(
            'inline-flex rounded-full px-2.5 py-1 text-xs font-medium',
            root.isArchived
              ? 'bg-state-warning/10 text-state-warning'
              : 'bg-state-income/10 text-state-income'
          )}
        >
          {root.isArchived ? 'Arquivada' : 'Ativa'}
        </span>
      </TableCell>
      <TableCell>
        <div className="flex items-center justify-end gap-1">
          {canAddSubcategory ? (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={isMutating}
              className="h-8 rounded-lg px-2 text-xs font-medium text-muted-foreground hover:bg-accent hover:text-foreground"
              aria-label={`Adicionar subcategoria em ${root.displayName}`}
              title={`Adicionar subcategoria em ${root.displayName}`}
              onClick={onCreateSubcategory}
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Subcategoria</span>
            </Button>
          ) : null}

          <CategoryActionsMenu
            category={root}
            hasActiveChildren={hasActiveChildren}
            isContextOnlyActiveParent={root.isContextOnlyActiveParent}
            isMutating={isMutating}
            onCreateSubcategory={
              canAddSubcategory ? onCreateSubcategory : undefined
            }
            onArchive={onArchive}
            onDelete={onDelete}
            onEdit={onEdit}
            onUnarchive={onUnarchive}
          />
        </div>
      </TableCell>
    </TableRow>
  )
}

interface CategoryChildRowProps {
  rowId?: string
  child: Category
  parent: CategoryTreeItem
  isMutating: boolean
  onPromote: () => void
  onEdit: () => void
  onArchive: () => void
  onUnarchive: () => void
  onDelete: () => void
}

function CategoryChildRow({
  rowId,
  child,
  parent,
  isMutating,
  onPromote,
  onEdit,
  onArchive,
  onUnarchive,
  onDelete,
}: CategoryChildRowProps) {
  return (
    <TableRow
      id={rowId}
      data-parent-id={parent.id}
      className={cn(
        'border-border bg-secondary/20 hover:bg-secondary/50',
        child.isArchived && 'opacity-75'
      )}
    >
      <TableCell className="min-w-72 pl-11">
        <div className="flex min-w-0 items-center gap-3 border-l-2 border-border pl-3">
          <CategoryVisualBadge category={child} parent={parent} size="md" />
          <div className="min-w-0">
            <span className="block truncate text-sm font-medium text-foreground">
              {child.displayName}
            </span>
            <span className="block max-w-md truncate text-xs text-muted-foreground">
              {child.description?.trim() || 'Sem descrição'}
            </span>
          </div>
        </div>
      </TableCell>
      <TableCell>
        <span
          className={cn(
            'inline-flex rounded-full px-2.5 py-1 text-xs font-medium',
            categoryTypeTone(child.type)
          )}
        >
          {getCategoryTypeLabel(child.type)}
        </span>
      </TableCell>
      <TableCell>
        <span className="inline-flex items-center gap-2 rounded-lg bg-secondary px-3 py-2 text-xs text-muted-foreground">
          {child.includeInReports ? (
            <CheckCircle2
              className="h-3.5 w-3.5 text-state-info"
              aria-hidden="true"
            />
          ) : (
            <EyeOff
              className="h-3.5 w-3.5 text-muted-foreground"
              aria-hidden="true"
            />
          )}
          {child.includeInReports
            ? 'Entra nos relatórios'
            : 'Fora dos relatórios'}
        </span>
      </TableCell>
      <TableCell className="numeric text-muted-foreground">
        {child.sortOrder}
      </TableCell>
      <TableCell>
        <span
          className={cn(
            'inline-flex rounded-full px-2.5 py-1 text-xs font-medium',
            child.isArchived
              ? 'bg-state-warning/10 text-state-warning'
              : 'bg-state-income/10 text-state-income'
          )}
        >
          {child.isArchived ? 'Arquivada' : 'Ativa'}
        </span>
      </TableCell>
      <TableCell>
        <div className="flex items-center justify-end">
          <CategoryActionsMenu
            category={child}
            parent={parent}
            isMutating={isMutating}
            onPromote={onPromote}
            onArchive={onArchive}
            onDelete={onDelete}
            onEdit={onEdit}
            onUnarchive={onUnarchive}
          />
        </div>
      </TableCell>
    </TableRow>
  )
}

interface CategoryMobileCardProps {
  root: CategoryManagementTreeItem
  isExpanded: boolean
  isMutating: boolean
  onToggleExpand: () => void
  onCreateSubcategory: () => void
  onPromote: (category: Category) => void
  onEdit: (
    category: Category,
    parent?: CategoryTreeItem | null,
    hasKnownChildren?: boolean
  ) => void
  onArchive: (category: Category) => void
  onUnarchive: (category: Category) => void
  onDelete: (category: Category, hasKnownChildren?: boolean) => void
}

function CategoryMobileCard({
  root,
  isExpanded,
  isMutating,
  onToggleExpand,
  onCreateSubcategory,
  onPromote,
  onEdit,
  onArchive,
  onUnarchive,
  onDelete,
}: CategoryMobileCardProps) {
  const hasChildren = root.children.length > 0
  const hasActiveChildren = root.children.some((child) => !child.isArchived)
  const canAddSubcategory =
    canCreateSubcategory(root) && !root.isContextOnlyActiveParent

  return (
    <article
      className={cn(
        'rounded-2xl border border-border bg-card p-4',
        root.isArchived && 'opacity-75'
      )}
    >
      <div className="flex min-w-0 items-start justify-between gap-3">
        <div className="flex min-w-0 items-start gap-3">
          <CategoryVisualBadge category={root} size="lg" />
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5">
              <h3 className="truncate text-sm font-semibold text-foreground">
                {root.displayName}
              </h3>
              {root.isContextOnlyActiveParent ? (
                <span className="inline-flex shrink-0 rounded-full bg-state-income/10 px-2 py-0.5 text-[11px] font-medium text-state-income">
                  Ativa
                </span>
              ) : null}
            </div>
            <p className="mt-0.5 line-clamp-2 text-xs leading-5 text-muted-foreground">
              {root.isContextOnlyActiveParent
                ? 'Categoria principal ativa exibindo subcategorias arquivadas'
                : root.description?.trim() || 'Sem descrição'}
            </p>
          </div>
        </div>

        <CategoryActionsMenu
          category={root}
          hasActiveChildren={hasActiveChildren}
          isContextOnlyActiveParent={root.isContextOnlyActiveParent}
          isMutating={isMutating}
          onCreateSubcategory={
            canAddSubcategory ? onCreateSubcategory : undefined
          }
          onArchive={() => onArchive(root)}
          onDelete={() => onDelete(root, hasChildren)}
          onEdit={() => onEdit(root, null, hasChildren)}
          onUnarchive={() => onUnarchive(root)}
        />
      </div>

      <div className="mt-4 flex flex-wrap gap-2 text-xs">
        <span
          className={cn(
            'inline-flex rounded-full px-2.5 py-1 font-medium',
            categoryTypeTone(root.type)
          )}
        >
          {getCategoryTypeLabel(root.type)}
        </span>
        <span className="inline-flex items-center gap-1.5 rounded-full bg-secondary px-2.5 py-1 text-muted-foreground">
          {root.includeInReports ? (
            <CheckCircle2
              className="h-3.5 w-3.5 text-state-info"
              aria-hidden="true"
            />
          ) : (
            <EyeOff
              className="h-3.5 w-3.5 text-muted-foreground"
              aria-hidden="true"
            />
          )}
          {root.includeInReports
            ? 'Entra nos relatórios'
            : 'Fora dos relatórios'}
        </span>
        <span
          className={cn(
            'inline-flex rounded-full px-2.5 py-1 font-medium',
            root.isArchived
              ? 'bg-state-warning/10 text-state-warning'
              : 'bg-state-income/10 text-state-income'
          )}
        >
          {root.isArchived ? 'Arquivada' : 'Ativa'}
        </span>
        <span className="numeric inline-flex rounded-full bg-secondary px-2.5 py-1 text-muted-foreground">
          Ordem {root.sortOrder}
        </span>
      </div>

      {hasChildren ? (
        <Collapsible
          open={isExpanded}
          onOpenChange={onToggleExpand}
          className="mt-3"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3">
            <CollapsibleTrigger asChild>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                aria-expanded={isExpanded}
                aria-controls={`category-mobile-children-${root.id}`}
                className="h-10 rounded-xl px-2.5 text-xs font-medium text-foreground hover:bg-secondary"
              >
                {isExpanded ? (
                  <ChevronDown className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <ChevronRight className="h-4 w-4" aria-hidden="true" />
                )}
                <span>{formatSubcategoryCount(root.children.length)}</span>
              </Button>
            </CollapsibleTrigger>

            {canAddSubcategory ? (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                disabled={isMutating}
                className="h-10 rounded-xl px-2.5 text-xs font-medium text-muted-foreground hover:bg-secondary hover:text-foreground"
                aria-label={`Adicionar subcategoria em ${root.displayName}`}
                onClick={onCreateSubcategory}
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Subcategoria</span>
              </Button>
            ) : null}
          </div>

          <CollapsibleContent
            id={`category-mobile-children-${root.id}`}
            className="mt-3 border-t border-border pt-3"
          >
            <div className="space-y-2 border-l-2 border-border pl-3">
              {root.children.map((child) => (
                <div
                  key={child.id}
                  className={cn(
                    'flex flex-col gap-2 rounded-xl bg-secondary/30 p-3',
                    child.isArchived && 'opacity-75'
                  )}
                >
                  <div className="flex min-w-0 items-start justify-between gap-2">
                    <div className="flex min-w-0 items-start gap-2.5">
                      <CategoryVisualBadge
                        category={child}
                        parent={root}
                        size="sm"
                      />
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium text-foreground">
                          {child.displayName}
                        </p>
                        <p className="mt-0.5 line-clamp-2 text-xs text-muted-foreground">
                          {child.description?.trim() || 'Sem descrição'}
                        </p>
                      </div>
                    </div>

                    <CategoryActionsMenu
                      category={child}
                      parent={root}
                      isMutating={isMutating}
                      onPromote={() => onPromote(child)}
                      onArchive={() => onArchive(child)}
                      onDelete={() => onDelete(child, false)}
                      onEdit={() => onEdit(child, root, false)}
                      onUnarchive={() => onUnarchive(child)}
                    />
                  </div>

                  <div className="flex flex-wrap gap-1.5 text-[11px]">
                    <span className="inline-flex items-center gap-1 rounded-full bg-secondary px-2 py-0.5 text-muted-foreground">
                      {child.includeInReports ? (
                        <CheckCircle2
                          className="h-3 w-3 text-state-info"
                          aria-hidden="true"
                        />
                      ) : (
                        <EyeOff
                          className="h-3 w-3 text-muted-foreground"
                          aria-hidden="true"
                        />
                      )}
                      {child.includeInReports
                        ? 'Nos relatórios'
                        : 'Fora dos relatórios'}
                    </span>
                    <span
                      className={cn(
                        'inline-flex rounded-full px-2 py-0.5 font-medium',
                        child.isArchived
                          ? 'bg-state-warning/10 text-state-warning'
                          : 'bg-state-income/10 text-state-income'
                      )}
                    >
                      {child.isArchived ? 'Arquivada' : 'Ativa'}
                    </span>
                    <span className="numeric inline-flex rounded-full bg-secondary px-2 py-0.5 text-muted-foreground">
                      Ordem {child.sortOrder}
                    </span>
                  </div>
                </div>
              ))}

              {canAddSubcategory ? (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  disabled={isMutating}
                  className="h-10 w-full justify-start rounded-xl px-2.5 text-xs font-medium text-muted-foreground hover:bg-secondary hover:text-foreground"
                  onClick={onCreateSubcategory}
                >
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  Nova subcategoria em {root.displayName}
                </Button>
              ) : null}
            </div>
          </CollapsibleContent>
        </Collapsible>
      ) : canAddSubcategory ? (
        <div className="mt-3 border-t border-border pt-3">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={isMutating}
            className="h-10 rounded-xl px-2.5 text-xs font-medium text-muted-foreground hover:bg-secondary hover:text-foreground"
            aria-label={`Adicionar subcategoria em ${root.displayName}`}
            onClick={onCreateSubcategory}
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Subcategoria</span>
          </Button>
        </div>
      ) : null}
    </article>
  )
}

interface CategoryActionsMenuProps {
  category: Category
  parent?: CategoryTreeItem | null
  hasActiveChildren?: boolean
  isContextOnlyActiveParent?: boolean
  isMutating: boolean
  onCreateSubcategory?: () => void
  onPromote?: () => void
  onEdit: () => void
  onArchive: () => void
  onUnarchive: () => void
  onDelete: () => void
}

function CategoryActionsMenu({
  category,
  parent = null,
  hasActiveChildren = false,
  isContextOnlyActiveParent = false,
  isMutating,
  onCreateSubcategory,
  onPromote,
  onArchive,
  onDelete,
  onEdit,
  onUnarchive,
}: CategoryActionsMenuProps) {
  const isChild = isSubcategory(category)
  const canManage = canManageCategory(category)
  const canRestore = canRestoreSubcategory(category, parent)
  const isRestoreBlockedByArchivedParent =
    isChild && canRestoreCategory(category) && Boolean(parent?.isArchived)
  const canAddSubcategory =
    !isChild &&
    canCreateSubcategory(category) &&
    !isContextOnlyActiveParent &&
    Boolean(onCreateSubcategory)
  const canPromoteChild =
    isChild && !category.isArchived && canManage && Boolean(onPromote)

  const editDisabled = isMutating || !canManage
  const archiveDisabled = isMutating || !canManage || hasActiveChildren
  const restoreDisabled = isMutating || !canRestore
  const deleteDisabled = isMutating || !canManage

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="h-9 w-9 shrink-0 rounded-lg text-muted-foreground hover:bg-secondary hover:text-foreground"
          aria-label={`Abrir ações de ${category.displayName}`}
          title={`Ações de ${category.displayName}`}
        >
          <EllipsisVertical className="h-4 w-4" aria-hidden="true" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="end"
        className="w-64 rounded-2xl border-border bg-card p-2 text-foreground"
      >
        <DropdownMenuLabel className="text-xs text-muted-foreground">
          {isChild ? 'Ações da subcategoria' : 'Ações da categoria'}
        </DropdownMenuLabel>
        <DropdownMenuSeparator className="bg-border" />

        {canAddSubcategory ? (
          <DropdownMenuItem
            className="rounded-xl focus:bg-accent focus:text-foreground"
            disabled={isMutating}
            onSelect={onCreateSubcategory}
          >
            <FolderPlus className="h-4 w-4" aria-hidden="true" />
            Nova subcategoria
          </DropdownMenuItem>
        ) : null}

        {!category.isArchived ? (
          <DropdownMenuItem
            className="rounded-xl focus:bg-accent focus:text-foreground"
            disabled={editDisabled}
            onSelect={onEdit}
          >
            <Edit3 className="h-4 w-4" aria-hidden="true" />
            Editar
          </DropdownMenuItem>
        ) : null}

        {canPromoteChild ? (
          <DropdownMenuItem
            className="rounded-xl focus:bg-accent focus:text-foreground"
            disabled={isMutating}
            onSelect={onPromote}
          >
            <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
            Tornar principal
          </DropdownMenuItem>
        ) : null}

        {category.isArchived ? (
          <DropdownMenuItem
            className="flex-col items-start gap-0.5 rounded-xl focus:bg-accent focus:text-foreground"
            disabled={restoreDisabled}
            title={
              isRestoreBlockedByArchivedParent
                ? 'Restaure a categoria principal antes de restaurar esta subcategoria.'
                : undefined
            }
            onSelect={onUnarchive}
          >
            <span className="flex items-center gap-2">
              <RotateCcw className="h-4 w-4" aria-hidden="true" />
              Restaurar
            </span>
            {isRestoreBlockedByArchivedParent ? (
              <span className="pl-6 text-[11px] leading-4 text-muted-foreground">
                Restaure a categoria principal primeiro
              </span>
            ) : null}
          </DropdownMenuItem>
        ) : (
          <DropdownMenuItem
            className="flex-col items-start gap-0.5 rounded-xl focus:bg-accent focus:text-foreground"
            disabled={archiveDisabled}
            title={
              hasActiveChildren
                ? 'Arquive ou mova as subcategorias ativas antes de arquivar esta categoria.'
                : undefined
            }
            onSelect={onArchive}
          >
            <span className="flex items-center gap-2">
              <Archive className="h-4 w-4" aria-hidden="true" />
              Arquivar
            </span>
            {hasActiveChildren ? (
              <span className="pl-6 text-[11px] leading-4 text-muted-foreground">
                Arquive ou mova as subcategorias ativas primeiro
              </span>
            ) : null}
          </DropdownMenuItem>
        )}

        <DropdownMenuSeparator className="bg-border" />
        <DropdownMenuItem
          className="rounded-xl text-destructive focus:bg-destructive/10 focus:text-destructive"
          disabled={deleteDisabled}
          onSelect={onDelete}
        >
          <Trash2 className="h-4 w-4" aria-hidden="true" />
          Excluir
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
