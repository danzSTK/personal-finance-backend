import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { useSearchParams } from 'react-router-dom'
import {
  ArrowUpDown,
  ChevronLeft,
  ChevronRight,
  Copy,
  EllipsisVertical,
  Lock,
  LockOpen,
  Plus,
  Target,
} from 'lucide-react'
import { ApiErrorAlert } from '@/shared/components/molecules/ApiErrorAlert'
import { MonthYearPicker } from '@/shared/components/molecules/MonthYearPicker'
import { ResponsiveActionMenu } from '@/shared/components/molecules/ResponsiveActionMenu'
import { Badge } from '@/shared/components/ui/badge'
import { Button } from '@/shared/components/ui/button'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/shared/components/ui/select'
import { Skeleton } from '@/shared/components/ui/skeleton'
import { resolveApiError } from '@/shared/errors'
import { cn } from '@/shared/lib/utils'
import { getCurrentYearMonth } from '@/shared/utils/dateOnly'
import { useBudgetsOverview } from '../../api/queries'
import {
  BUDGET_SORT_OPTIONS,
  BUDGET_STATUS_LABELS,
} from '../../constants/budget.constants'
import type { BudgetOverviewItem } from '../../types/budget.types'
import type {
  BudgetDeleteState,
  BudgetSheetState,
  BudgetSortOption,
  BudgetStatusFilter,
} from '../../types/budget-ui.types'
import {
  countBudgetsByStatus,
  filterBudgetItemsByStatus,
  formatBudgetYearMonthLabel,
  isValidYearMonthString,
  parseYearMonthString,
  shiftYearMonthString,
  sortBudgetItems,
  yearMonthToString,
} from '../../utils/budget.utils'
import { BudgetSummaryHero } from '../molecules/BudgetSummaryHero'
import { BudgetDeleteDialog } from '../organisms/BudgetDeleteDialog'
import { BudgetFormSheet } from '../organisms/BudgetFormSheet'
import { BudgetItemCard } from '../organisms/BudgetItemCard'
import { CopyBudgetsDialog } from '../organisms/CopyBudgetsDialog'

const STATUS_FILTER_ORDER: readonly BudgetStatusFilter[] = [
  'ALL',
  'EXCEEDED',
  'WARNING',
  'ON_TRACK',
  'LIMIT_REACHED',
]

const getStatusFilterLabel = (status: BudgetStatusFilter): string =>
  status === 'ALL' ? 'Todos' : BUDGET_STATUS_LABELS[status]

const shouldAutoExpandParent = (
  item: BudgetOverviewItem,
  statusFilter: BudgetStatusFilter
): boolean => {
  if (item.subcategories.length === 0) {
    return false
  }

  if (statusFilter !== 'ALL') {
    return true
  }

  return item.subcategories.some(
    (sub) => sub.status === 'EXCEEDED' || sub.status === 'WARNING'
  )
}

interface PeriodButtonProps {
  label: string
  onClick: () => void
  children: ReactNode
}

function PeriodButton({ label, onClick, children }: PeriodButtonProps) {
  return (
    <Button
      type="button"
      variant="ghost"
      size="icon"
      className="h-11 w-11 rounded-full text-primary hover:bg-primary/10 hover:text-primary"
      onClick={onClick}
      aria-label={label}
      title={label}
    >
      {children}
    </Button>
  )
}

/** Main monthly budgets page with adaptive Safe-to-Spend hero, pacing sorting/filters, and CRUD workflows. */
export function BudgetsPage() {
  const [searchParams, setSearchParams] = useSearchParams()
  const rawMonthParam = searchParams.get('month')
  const requestedYearMonth = isValidYearMonthString(rawMonthParam)
    ? rawMonthParam
    : undefined

  const overviewQuery = useBudgetsOverview(requestedYearMonth)
  const overview = overviewQuery.data

  const activeYearMonth =
    overview?.yearMonth ??
    requestedYearMonth ??
    yearMonthToString(getCurrentYearMonth())

  const activeYearMonthValue = useMemo(
    () => parseYearMonthString(activeYearMonth) ?? getCurrentYearMonth(),
    [activeYearMonth]
  )

  const [sortBy, setSortBy] = useState<BudgetSortOption>('pacing')
  const [statusFilter, setStatusFilter] = useState<BudgetStatusFilter>('ALL')
  const [expandedOverrides, setExpandedOverrides] = useState<
    Record<string, boolean>
  >({})
  const [isPastEditingUnlocked, setIsPastEditingUnlocked] = useState(false)
  const [sheetState, setSheetState] = useState<BudgetSheetState>(null)
  const [deleteState, setDeleteState] = useState<BudgetDeleteState>(null)
  const [isCopyDialogOpen, setIsCopyDialogOpen] = useState(false)

  useEffect(() => {
    setIsPastEditingUnlocked(false)
    setExpandedOverrides({})
    setStatusFilter('ALL')
  }, [activeYearMonth])

  const isPastPeriod = overview?.periodType === 'PAST'
  const isEditingLocked = isPastPeriod && !isPastEditingUnlocked

  const handleYearMonthChange = (nextYearMonth: string) => {
    setIsPastEditingUnlocked(false)
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev)
        next.set('month', nextYearMonth)
        return next
      },
      { replace: false }
    )
  }

  const statusCounts = useMemo(
    () => countBudgetsByStatus(overview?.items ?? []),
    [overview?.items]
  )

  const visibleItems = useMemo(() => {
    if (!overview) {
      return []
    }

    const sorted = sortBudgetItems(overview.items, sortBy)
    return filterBudgetItemsByStatus(sorted, statusFilter)
  }, [overview, sortBy, statusFilter])

  const handleToggleExpand = (budgetId: string) => {
    const targetItem = visibleItems.find((item) => item.id === budgetId)
    const fallbackExpanded = targetItem
      ? shouldAutoExpandParent(targetItem, statusFilter)
      : false

    setExpandedOverrides((prev) => {
      const current = prev[budgetId] ?? fallbackExpanded
      return {
        ...prev,
        [budgetId]: !current,
      }
    })
  }

  const isCardExpanded = (item: BudgetOverviewItem): boolean =>
    expandedOverrides[item.id] ?? shouldAutoExpandParent(item, statusFilter)

  const periodStatusBadge =
    overview?.periodType === 'PAST' ? (
      <Badge
        variant="outline"
        className="border-state-warning/30 bg-state-warning/15 text-state-warning"
      >
        Mês encerrado
      </Badge>
    ) : overview?.periodType === 'FUTURE' ? (
      <Badge
        variant="outline"
        className="border-state-info/30 bg-state-info/15 text-state-info"
      >
        Planejamento
      </Badge>
    ) : null

  return (
    <div className="min-w-0 max-w-full space-y-5 overflow-x-hidden">
      <header className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <div className="flex min-w-0 items-center gap-2.5">
          <h1 className="text-2xl font-semibold tracking-tight text-foreground">
            Orçamentos
          </h1>
          {periodStatusBadge}
        </div>

        <div className="flex items-center justify-center gap-4 md:justify-end">
          <PeriodButton
            label="Mês anterior"
            onClick={() =>
              handleYearMonthChange(shiftYearMonthString(activeYearMonth, -1))
            }
          >
            <ChevronLeft className="h-5 w-5" />
          </PeriodButton>

          <MonthYearPicker
            value={activeYearMonthValue}
            onChange={(next) =>
              handleYearMonthChange(yearMonthToString(next))
            }
            showCalendarIcon={false}
            triggerClassName="min-w-36"
            ariaLabel={`Selecionar competência dos orçamentos, atual ${formatBudgetYearMonthLabel(activeYearMonth)}`}
          />

          <PeriodButton
            label="Próximo mês"
            onClick={() =>
              handleYearMonthChange(shiftYearMonthString(activeYearMonth, 1))
            }
          >
            <ChevronRight className="h-5 w-5" />
          </PeriodButton>
        </div>
      </header>

      {isPastPeriod ? (
        <div
          role="status"
          data-slot="past-period-banner"
          className={cn(
            'flex flex-col gap-3 rounded-2xl border p-4 sm:flex-row sm:items-center sm:justify-between',
            isEditingLocked
              ? 'border-state-warning/30 bg-state-warning/10'
              : 'border-border bg-secondary/40'
          )}
        >
          <div className="flex items-start gap-3">
            <span
              aria-hidden="true"
              className={cn(
                'inline-flex size-9 shrink-0 items-center justify-center rounded-xl',
                isEditingLocked
                  ? 'bg-state-warning/15 text-state-warning'
                  : 'bg-secondary text-foreground'
              )}
            >
              {isEditingLocked ? (
                <Lock className="size-4" />
              ) : (
                <LockOpen className="size-4" />
              )}
            </span>
            <p className="text-sm leading-6 text-foreground">
              {isEditingLocked
                ? 'Este mês já foi encerrado. Para evitar alterações acidentais no histórico, a edição está bloqueada.'
                : 'Edição retroativa desbloqueada para este mês encerrado. Alterações impactam o fechamento histórico.'}
            </p>
          </div>

          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-9 shrink-0 rounded-xl"
            onClick={() => setIsPastEditingUnlocked((prev) => !prev)}
          >
            {isEditingLocked
              ? 'Desbloquear edição retroativa'
              : 'Bloquear edição'}
          </Button>
        </div>
      ) : null}

      {overviewQuery.isLoading ? (
        <div aria-label="Carregando orçamentos" className="space-y-5">
          <div className="rounded-2xl border border-border bg-card p-5 space-y-4">
            <div className="flex flex-col gap-4 sm:flex-row sm:justify-between">
              <div className="space-y-2">
                <Skeleton className="h-4 w-40" />
                <Skeleton className="h-10 w-52" />
                <Skeleton className="h-3 w-44" />
              </div>
              <Skeleton className="h-14 w-full sm:w-56 rounded-xl" />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            <Skeleton className="h-20 rounded-2xl" />
            <Skeleton className="h-20 rounded-2xl" />
            <Skeleton className="hidden h-20 rounded-2xl md:block" />
            <Skeleton className="hidden h-20 rounded-2xl md:block" />
          </div>

          <div className="space-y-3">
            <Skeleton className="h-36 w-full rounded-2xl" />
            <Skeleton className="h-36 w-full rounded-2xl" />
            <Skeleton className="h-36 w-full rounded-2xl" />
          </div>
        </div>
      ) : overviewQuery.isError || !overview ? (
        <ApiErrorAlert
          error={resolveApiError(overviewQuery.error, 'budgets.overview')}
          onRetry={() => void overviewQuery.refetch()}
        />
      ) : (
        <>
          <BudgetSummaryHero overview={overview} />

          {overview.items.length === 0 ? (
            <section
              aria-label="Nenhum orçamento configurado"
              className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-border bg-card/60 px-6 py-12 text-center"
            >
              <span
                aria-hidden="true"
                className="inline-flex size-12 items-center justify-center rounded-2xl bg-primary/10 text-primary"
              >
                <Target className="size-6" />
              </span>
              <h2 className="mt-4 text-lg font-semibold text-foreground">
                Nenhum orçamento em{' '}
                {formatBudgetYearMonthLabel(overview.yearMonth)}
              </h2>
              <p className="mt-1.5 max-w-md text-sm text-muted-foreground">
                Defina limites por categoria de despesa para acompanhar seu
                ritmo de gastos e proteger seu saldo livre do mês.
              </p>

              <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
                <Button
                  type="button"
                  size="lg"
                  className="h-11 gap-2 rounded-xl"
                  disabled={isEditingLocked}
                  onClick={() => setSheetState({ mode: 'create' })}
                >
                  <Plus className="size-4" aria-hidden="true" />
                  <span>Criar primeiro orçamento</span>
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="lg"
                  className="h-11 gap-2 rounded-xl"
                  disabled={isEditingLocked}
                  onClick={() => setIsCopyDialogOpen(true)}
                >
                  <Copy className="size-4" aria-hidden="true" />
                  <span>Copiar do mês anterior</span>
                </Button>
              </div>
            </section>
          ) : (
            <section
              aria-label="Lista de orçamentos por categoria"
              className="min-w-0 space-y-3.5"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex min-w-0 flex-1 items-center gap-2 sm:flex-none">
                  <ArrowUpDown
                    className="hidden size-4 shrink-0 text-muted-foreground sm:block"
                    aria-hidden="true"
                  />
                  <Select
                    value={sortBy}
                    onValueChange={(next) =>
                      setSortBy(next as BudgetSortOption)
                    }
                  >
                    <SelectTrigger
                      aria-label="Ordenar orçamentos"
                      className="h-11 w-full min-w-0 rounded-xl border-border bg-secondary text-foreground sm:w-52"
                    >
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent align="start">
                      {BUDGET_SORT_OPTIONS.map((option) => (
                        <SelectItem key={option.value} value={option.value}>
                          {option.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="flex shrink-0 items-center gap-2">
                  <Button
                    type="button"
                    className="h-11 w-11 justify-center rounded-xl px-0 sm:w-auto sm:gap-2 sm:px-4"
                    aria-label="Novo orçamento"
                    title="Novo orçamento"
                    disabled={isEditingLocked || overviewQuery.isLoading}
                    onClick={() => setSheetState({ mode: 'create' })}
                  >
                    <Plus className="size-4" aria-hidden="true" />
                    <span className="hidden sm:inline">Novo orçamento</span>
                  </Button>

                  <ResponsiveActionMenu
                    title="Opções do mês"
                    description={`Ações para ${formatBudgetYearMonthLabel(activeYearMonth)}.`}
                    contentClassName="w-56"
                    trigger={
                      <Button
                        type="button"
                        variant="outline"
                        size="icon"
                        className="h-11 w-11 rounded-xl border-border bg-secondary text-foreground hover:bg-accent hover:text-foreground"
                        aria-label="Mais opções de orçamentos"
                        title="Mais opções"
                      >
                        <EllipsisVertical className="h-4 w-4" />
                      </Button>
                    }
                    items={[
                      {
                        key: 'copy-month',
                        label: 'Copiar mês',
                        icon: <Copy className="size-4" aria-hidden="true" />,
                        disabled: isEditingLocked || overviewQuery.isLoading,
                        onSelect: () => setIsCopyDialogOpen(true),
                      },
                    ]}
                  />
                </div>
              </div>

              <div
                role="group"
                aria-label="Filtrar orçamentos por status"
                className="flex w-full min-w-0 max-w-full flex-nowrap items-center gap-1.5 overflow-x-auto overscroll-x-contain pb-1 [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden"
              >
                {STATUS_FILTER_ORDER.map((filterKey) => {
                  const isSelected = statusFilter === filterKey
                  const count = statusCounts[filterKey]

                  return (
                    <button
                      key={filterKey}
                      type="button"
                      aria-pressed={isSelected}
                      onClick={() => setStatusFilter(filterKey)}
                      className={cn(
                        'inline-flex h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-3 text-xs font-medium transition focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring',
                        isSelected
                          ? 'border-primary bg-primary/15 text-primary'
                          : 'border-border bg-card text-muted-foreground hover:bg-secondary hover:text-foreground'
                      )}
                    >
                      <span>{getStatusFilterLabel(filterKey)}</span>
                      <span className="numeric rounded-full bg-secondary/80 px-1.5 py-0.5 text-[11px] text-foreground">
                        {count}
                      </span>
                    </button>
                  )
                })}
              </div>

              {visibleItems.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-border bg-card/60 px-6 py-10 text-center">
                  <p className="text-sm font-medium text-foreground">
                    Nenhum orçamento com este status.
                  </p>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="mt-3 rounded-xl"
                    onClick={() => setStatusFilter('ALL')}
                  >
                    Mostrar todos
                  </Button>
                </div>
              ) : (
                <div className="space-y-3">
                  {visibleItems.map((item) => (
                    <BudgetItemCard
                      key={item.id}
                      item={item}
                      periodType={overview.periodType}
                      calendar={overview.calendar}
                      isEditingLocked={isEditingLocked}
                      expanded={isCardExpanded(item)}
                      onToggleExpand={handleToggleExpand}
                      onEdit={(target) =>
                        setSheetState({ mode: 'edit', item: target })
                      }
                      onDelete={(target) => setDeleteState({ item: target })}
                      onAddSubcategoryBudget={(parentCategoryId) =>
                        setSheetState({
                          mode: 'create',
                          initialParentCategoryId: parentCategoryId,
                        })
                      }
                    />
                  ))}
                </div>
              )}
            </section>
          )}
        </>
      )}

      <BudgetFormSheet
        state={sheetState}
        yearMonth={activeYearMonth}
        overviewItems={overview?.items ?? []}
        onOpenChange={(open) => {
          if (!open) {
            setSheetState(null)
          }
        }}
      />

      <BudgetDeleteDialog
        state={deleteState}
        onOpenChange={(open) => {
          if (!open) {
            setDeleteState(null)
          }
        }}
      />

      <CopyBudgetsDialog
        open={isCopyDialogOpen}
        targetYearMonth={activeYearMonth}
        onOpenChange={setIsCopyDialogOpen}
      />
    </div>
  )
}
