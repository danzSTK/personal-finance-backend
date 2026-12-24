import { Link } from 'react-router-dom'
import {
  ChevronDown,
  ExternalLink,
  MoreVertical,
  Pencil,
  Plus,
  Trash2,
} from 'lucide-react'
import { CategoryVisualBadge } from '@/features/categories'
import { MoneyValue } from '@/shared/components/atoms/MoneyValue'
import {
  ResponsiveActionMenu,
  type ResponsiveActionMenuItem,
} from '@/shared/components/molecules/ResponsiveActionMenu'
import { Badge } from '@/shared/components/ui/badge'
import { Button } from '@/shared/components/ui/button'
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '@/shared/components/ui/collapsible'
import { cn } from '@/shared/lib/utils'
import type {
  BudgetCalendar,
  BudgetOverviewItem,
  BudgetPeriodType,
} from '../../types/budget.types'
import {
  buildBudgetTransactionsUrl,
  formatBudgetCategoryLabel,
  formatBudgetPercentage,
  isBudgetAcceleratingWarning,
  resolveBudgetCategoryVisual,
} from '../../utils/budget.utils'
import { BudgetPacingBadge } from '../atoms/BudgetPacingBadge'
import { BudgetProgressBar } from '../molecules/BudgetProgressBar'

export interface BudgetItemCardProps {
  item: BudgetOverviewItem
  periodType: BudgetPeriodType
  calendar: BudgetCalendar
  isEditingLocked: boolean
  expanded: boolean
  onToggleExpand: (budgetId: string) => void
  onEdit: (item: BudgetOverviewItem) => void
  onDelete: (item: BudgetOverviewItem) => void
  onAddSubcategoryBudget: (parentCategoryId: string) => void
}

interface BudgetDecisionCopyProps {
  item: BudgetOverviewItem
  periodType: BudgetPeriodType
  compact?: boolean
}

function BudgetDecisionCopy({
  item,
  periodType,
  compact = false,
}: BudgetDecisionCopyProps) {
  if (item.exceededCents > 0) {
    return (
      <span
        className={cn(
          'numeric font-medium text-state-expense',
          compact ? 'text-xs' : 'text-sm'
        )}
      >
        Estourado em <MoneyValue cents={item.exceededCents} scope="detail" />
      </span>
    )
  }

  if (item.remainingCents === 0) {
    return (
      <span
        className={cn(
          'font-medium text-state-info',
          compact ? 'text-xs' : 'text-sm'
        )}
      >
        Limite totalmente utilizado
      </span>
    )
  }

  return (
    <span className={cn('text-foreground', compact ? 'text-xs' : 'text-sm')}>
      <span className="numeric font-medium">
        Restam <MoneyValue cents={item.remainingCents} scope="detail" />
      </span>
      {periodType === 'CURRENT' && item.dailyAllowanceCents !== null ? (
        <span className="numeric text-muted-foreground">
          {' '}
          · ~<MoneyValue cents={item.dailyAllowanceCents} scope="detail" />/dia
        </span>
      ) : null}
    </span>
  )
}

interface BudgetActionsMenuProps {
  item: BudgetOverviewItem
  label: string
  isEditingLocked: boolean
  canAddSubcategory: boolean
  onEdit: (item: BudgetOverviewItem) => void
  onDelete: (item: BudgetOverviewItem) => void
  onAddSubcategoryBudget: (parentCategoryId: string) => void
}

function BudgetActionsMenu({
  item,
  label,
  isEditingLocked,
  canAddSubcategory,
  onEdit,
  onDelete,
  onAddSubcategoryBudget,
}: BudgetActionsMenuProps) {
  const transactionsUrl = buildBudgetTransactionsUrl(item)
  const canEdit = !item.category.isArchived

  const menuItems: ResponsiveActionMenuItem[] = [
    {
      type: 'link',
      key: 'view-transactions',
      label: 'Ver lançamentos',
      icon: <ExternalLink className="size-4" />,
      to: transactionsUrl,
    },
  ]

  if (canEdit) {
    menuItems.push({
      type: 'action',
      key: 'edit',
      label: 'Editar limite',
      icon: <Pencil className="size-4" />,
      disabled: isEditingLocked,
      onSelect: () => onEdit(item),
    })
  }

  if (canAddSubcategory) {
    menuItems.push({
      type: 'action',
      key: 'add-subcategory',
      label: 'Adicionar sub-limite',
      icon: <Plus className="size-4" />,
      disabled: isEditingLocked,
      onSelect: () => onAddSubcategoryBudget(item.categoryId),
    })
  }

  menuItems.push(
    { type: 'separator', key: 'sep-danger' },
    {
      type: 'action',
      key: 'delete',
      label: 'Excluir orçamento',
      icon: <Trash2 className="size-4" />,
      variant: 'destructive',
      disabled: isEditingLocked,
      onSelect: () => onDelete(item),
    }
  )

  return (
    <ResponsiveActionMenu
      title={label}
      menuLabel=""
      description="Ações disponíveis para este orçamento."
      contentClassName="w-52"
      items={menuItems}
      trigger={
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          aria-label={`Ações do orçamento de ${label}`}
          className="h-9 w-9 shrink-0 rounded-xl text-muted-foreground hover:bg-secondary hover:text-foreground sm:h-8 sm:w-8"
        >
          <MoreVertical className="size-4" />
        </Button>
      }
    />
  )
}

/** Single-surface budget item card supporting collapsible indented subcategory rows without nested cards. */
export function BudgetItemCard({
  item,
  periodType,
  calendar,
  isEditingLocked,
  expanded,
  onToggleExpand,
  onEdit,
  onDelete,
  onAddSubcategoryBudget,
}: BudgetItemCardProps) {
  const visual = resolveBudgetCategoryVisual(item.category)
  const label = formatBudgetCategoryLabel(item.category, false)
  const transactionsUrl = buildBudgetTransactionsUrl(item)
  const isRoot = item.category.parent === null
  const canAddSubcategory = isRoot && !item.category.isArchived
  const hasSubcategories = item.subcategories.length > 0
  const allocatedCents =
    item.subcategoriesAllocatedCents ??
    item.subcategories.reduce((sum, sub) => sum + sub.limitCents, 0)
  const unallocatedCents =
    item.subcategoriesUnallocatedCents ??
    Math.max(0, item.limitCents - allocatedCents)

  return (
    <article
      data-slot="budget-item-card"
      data-budget-id={item.id}
      className="rounded-2xl border border-border bg-card p-4 sm:p-5"
    >
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex min-w-0 items-center gap-3">
          <CategoryVisualBadge
            category={{
              colorToken: visual.colorOption.key,
              iconKey: visual.iconOption.key,
              type: 'EXPENSE',
            }}
            size="lg"
          />
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <h3
                className="truncate text-base font-semibold text-foreground"
                title={label}
              >
                {label}
              </h3>
              {item.category.isArchived ? (
                <Badge variant="secondary" className="text-[11px]">
                  Arquivada
                </Badge>
              ) : null}
              <BudgetPacingBadge
                status={item.status}
                isAccelerating={isBudgetAcceleratingWarning(item, periodType)}
              />
            </div>
          </div>
        </div>

        <div className="flex items-center justify-between gap-3 sm:justify-end">
          <div className="text-left sm:text-right">
            <p className="numeric text-sm font-semibold text-foreground">
              <MoneyValue cents={item.consumedTotalCents} scope="detail" />{' '}
              <span className="font-normal text-muted-foreground">
                / <MoneyValue cents={item.limitCents} scope="detail" />
              </span>
            </p>
            <p className="numeric text-xs text-muted-foreground">
              {formatBudgetPercentage(item.consumedRatio)} utilizado
            </p>
          </div>

          <BudgetActionsMenu
            item={item}
            label={label}
            isEditingLocked={isEditingLocked}
            canAddSubcategory={canAddSubcategory}
            onEdit={onEdit}
            onDelete={onDelete}
            onAddSubcategoryBudget={onAddSubcategoryBudget}
          />
        </div>
      </div>

      <div className="mt-4">
        <BudgetProgressBar
          categoryName={label}
          limitCents={item.limitCents}
          spentEffectiveCents={item.spentEffectiveCents}
          committedPendingCents={item.committedPendingCents}
          consumedRatio={item.consumedRatio}
          status={item.status}
          periodType={periodType}
          calendar={calendar}
        />
      </div>

      <div className="mt-3.5 flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
        <BudgetDecisionCopy item={item} periodType={periodType} />

        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <span className="numeric">
            {item.transactionCount}{' '}
            {item.transactionCount === 1 ? 'lançamento' : 'lançamentos'}
            {item.transactionCount > 0 ? (
              <>
                {' '}
                · ticket{' '}
                <MoneyValue cents={item.averageTicketCents} scope="detail" />
              </>
            ) : null}
          </span>
          <span aria-hidden="true">·</span>
          <Link
            to={transactionsUrl}
            className="inline-flex items-center gap-1 font-medium text-primary hover:underline focus-visible:rounded-sm focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring"
          >
            <span>Ver lançamentos</span>
            <ExternalLink className="size-3" aria-hidden="true" />
          </Link>
        </div>
      </div>

      {hasSubcategories ? (
        <Collapsible
          open={expanded}
          onOpenChange={() => onToggleExpand(item.id)}
          className="mt-4 border-t border-border pt-3.5"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <CollapsibleTrigger asChild>
              <button
                type="button"
                className="group inline-flex min-w-0 items-center gap-2 rounded-lg py-1 text-left text-xs text-muted-foreground transition hover:text-foreground focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring"
              >
                <ChevronDown
                  className={cn(
                    'size-4 shrink-0 transition-transform duration-200',
                    expanded && 'rotate-180'
                  )}
                  aria-hidden="true"
                />
                <span className="numeric">
                  Alocado em {item.subcategories.length}{' '}
                  {item.subcategories.length === 1
                    ? 'subcategoria'
                    : 'subcategorias'}
                  : <MoneyValue cents={allocatedCents} scope="detail" /> de{' '}
                  <MoneyValue cents={item.limitCents} scope="detail" /> ·{' '}
                  <MoneyValue cents={unallocatedCents} scope="detail" /> livre no
                  teto
                </span>
              </button>
            </CollapsibleTrigger>

            {canAddSubcategory && !isEditingLocked ? (
              <Button
                type="button"
                variant="ghost"
                size="xs"
                className="gap-1 rounded-xl text-primary hover:bg-primary/10 hover:text-primary"
                onClick={() => onAddSubcategoryBudget(item.categoryId)}
              >
                <Plus className="size-3.5" aria-hidden="true" />
                <span>Sub-limite</span>
              </Button>
            ) : null}
          </div>

          <CollapsibleContent className="mt-3">
            <div className="space-y-3 border-l-2 border-border pl-4">
              {item.subcategories.map((sub, index) => {
                const subVisual = resolveBudgetCategoryVisual(sub.category)
                const subLabel = formatBudgetCategoryLabel(sub.category, true)
                const subTransactionsUrl = buildBudgetTransactionsUrl(sub)

                return (
                  <div
                    key={sub.id}
                    data-slot="budget-subcategory-row"
                    data-budget-id={sub.id}
                    className={cn(
                      'space-y-2',
                      index > 0 && 'border-t border-border/70 pt-3'
                    )}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex min-w-0 items-center gap-2">
                        <CategoryVisualBadge
                          category={{
                            colorToken: subVisual.colorOption.key,
                            iconKey: subVisual.iconOption.key,
                            type: 'EXPENSE',
                          }}
                          size="sm"
                        />
                        <span
                          className="truncate text-sm font-medium text-foreground"
                          title={subLabel}
                        >
                          {subLabel}
                        </span>
                        {sub.category.isArchived ? (
                          <Badge variant="secondary" className="text-[11px]">
                            Arquivada
                          </Badge>
                        ) : null}
                        <BudgetPacingBadge
                          status={sub.status}
                          isAccelerating={isBudgetAcceleratingWarning(
                            sub,
                            periodType
                          )}
                          compact
                        />
                      </div>

                      <div className="flex items-center gap-2">
                        <span className="numeric text-xs text-muted-foreground">
                          <strong className="font-semibold text-foreground">
                            <MoneyValue
                              cents={sub.consumedTotalCents}
                              scope="detail"
                            />
                          </strong>{' '}
                          / <MoneyValue cents={sub.limitCents} scope="detail" />{' '}
                          ({formatBudgetPercentage(sub.consumedRatio)})
                        </span>

                        <BudgetActionsMenu
                          item={sub}
                          label={subLabel}
                          isEditingLocked={isEditingLocked}
                          canAddSubcategory={false}
                          onEdit={onEdit}
                          onDelete={onDelete}
                          onAddSubcategoryBudget={onAddSubcategoryBudget}
                        />
                      </div>
                    </div>

                    <BudgetProgressBar
                      categoryName={subLabel}
                      limitCents={sub.limitCents}
                      spentEffectiveCents={sub.spentEffectiveCents}
                      committedPendingCents={sub.committedPendingCents}
                      consumedRatio={sub.consumedRatio}
                      status={sub.status}
                      periodType={periodType}
                      calendar={calendar}
                      compact
                      showBreakdownLegend={false}
                    />

                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
                      <BudgetDecisionCopy
                        item={sub}
                        periodType={periodType}
                        compact
                      />

                      <div className="flex items-center gap-2">
                        <span className="numeric">
                          {sub.transactionCount}{' '}
                          {sub.transactionCount === 1
                            ? 'lançamento'
                            : 'lançamentos'}
                        </span>
                        <span aria-hidden="true">·</span>
                        <Link
                          to={subTransactionsUrl}
                          className="font-medium text-primary hover:underline focus-visible:rounded-sm focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring"
                        >
                          Ver lançamentos
                        </Link>
                      </div>
                    </div>
                  </div>
                )
              })}
            </div>
          </CollapsibleContent>
        </Collapsible>
      ) : null}
    </article>
  )
}
