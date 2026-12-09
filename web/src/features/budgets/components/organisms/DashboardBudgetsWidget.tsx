import { useMemo } from 'react'
import { Link } from 'react-router-dom'
import {
  AlertOctagon,
  ArrowRight,
  CalendarClock,
  CheckCircle2,
  ShieldCheck,
  Target,
} from 'lucide-react'
import { CategoryVisualBadge } from '@/features/categories'
import { MoneyValue } from '@/shared/components/atoms/MoneyValue'
import { ApiErrorAlert } from '@/shared/components/molecules/ApiErrorAlert'
import { Badge } from '@/shared/components/ui/badge'
import { Button } from '@/shared/components/ui/button'
import { Card, CardContent } from '@/shared/components/ui/card'
import { Skeleton } from '@/shared/components/ui/skeleton'
import { resolveApiError } from '@/shared/errors'
import { cn } from '@/shared/lib/utils'
import { useBudgetsOverview } from '../../api/queries'
import { BUDGET_PACING_PRIORITY } from '../../constants/budget.constants'
import {
  flattenBudgetItems,
  formatBudgetCategoryLabel,
  formatBudgetYearMonthLabel,
  isBudgetAcceleratingWarning,
  resolveBudgetCategoryVisual,
} from '../../utils/budget.utils'
import { BudgetPacingBadge } from '../atoms/BudgetPacingBadge'
import { BudgetProgressBar } from '../molecules/BudgetProgressBar'

export interface DashboardBudgetsWidgetProps {
  yearMonth: string
  budgetsRoute?: string
  className?: string
}

const MAX_URGENT_ALERTS = 3

/** Compact Dashboard card showing Safe-to-Spend (or closing/planning) and top pacing alerts. */
export function DashboardBudgetsWidget({
  yearMonth,
  budgetsRoute = '/budgets',
  className,
}: DashboardBudgetsWidgetProps) {
  const overviewQuery = useBudgetsOverview(yearMonth)
  const overview = overviewQuery.data
  const targetHref = `${budgetsRoute}?month=${yearMonth}`

  const { totalCount, urgentAlerts, extraAlertsCount } = useMemo(() => {
    if (!overview) {
      return { totalCount: 0, urgentAlerts: [], extraAlertsCount: 0 }
    }

    const flattened = flattenBudgetItems(overview.items)
    const alerts = flattened
      .filter((item) => item.status === 'EXCEEDED' || item.status === 'WARNING')
      .sort((a, b) => {
        const priorityDiff =
          BUDGET_PACING_PRIORITY[a.status] - BUDGET_PACING_PRIORITY[b.status]
        if (priorityDiff !== 0) {
          return priorityDiff
        }

        return b.consumedRatio - a.consumedRatio
      })

    return {
      totalCount: flattened.length,
      urgentAlerts: alerts.slice(0, MAX_URGENT_ALERTS),
      extraAlertsCount: Math.max(0, alerts.length - MAX_URGENT_ALERTS),
    }
  }, [overview])

  if (overviewQuery.isLoading) {
    return (
      <Card
        aria-label="Carregando resumo de orçamentos"
        className={cn('border-border bg-card', className)}
      >
        <CardContent className="space-y-4">
          <div className="flex items-start justify-between gap-4">
            <div className="space-y-2">
              <Skeleton className="h-4 w-36" />
              <Skeleton className="h-9 w-44" />
            </div>
            <Skeleton className="h-8 w-32 rounded-xl" />
          </div>
          <div className="grid grid-cols-3 gap-3">
            <Skeleton className="h-12 rounded-xl" />
            <Skeleton className="h-12 rounded-xl" />
            <Skeleton className="h-12 rounded-xl" />
          </div>
          <Skeleton className="h-14 rounded-xl" />
        </CardContent>
      </Card>
    )
  }

  if (overviewQuery.isError || !overview) {
    const errorPresentation = resolveApiError(
      overviewQuery.error,
      'budgets.overview'
    )

    return (
      <Card className={cn('border-border bg-card', className)}>
        <CardContent>
          <ApiErrorAlert
            error={errorPresentation}
            onRetry={() => void overviewQuery.refetch()}
          />
        </CardContent>
      </Card>
    )
  }

  const { summary, calendar, periodType } = overview

  if (summary.object === 'budget.summary.current') {
    const isDeficit = summary.safeToSpendCents < 0
    const totalConsumedCents = overview.items.reduce(
      (sum, item) => sum + item.consumedTotalCents,
      0
    )

    return (
      <Card
        aria-label="Resumo de saldo livre e orçamentos"
        className={cn('border-border bg-card', className)}
      >
        <CardContent className="space-y-4">
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-medium text-muted-foreground">
                Livre para gastar hoje
              </span>
              {isDeficit ? (
                <Badge
                  variant="outline"
                  className="h-5 gap-1 border-state-expense/30 bg-state-expense/15 px-2 text-[11px] text-state-expense"
                >
                  <AlertOctagon className="size-3" aria-hidden="true" />
                  <span>Déficit</span>
                </Badge>
              ) : null}
            </div>
            <p
              className={cn(
                'numeric text-3xl font-semibold tracking-tight sm:text-4xl',
                isDeficit ? 'text-state-expense' : 'text-state-income'
              )}
            >
              <MoneyValue cents={summary.safeToSpendCents} scope="balance" />
            </p>
          </div>

          <div className="grid grid-cols-2 gap-x-4 gap-y-3 border-t border-border pt-3.5 sm:grid-cols-3">
            <div className="min-w-0">
              <p className="text-[11px] text-muted-foreground">
                Saldo operacional
              </p>
              <p className="numeric mt-0.5 text-sm font-semibold text-foreground">
                <MoneyValue
                  cents={summary.operationalBalanceCents}
                  scope="balance"
                />
              </p>
            </div>
            <div className="min-w-0 sm:border-l sm:border-border sm:pl-4">
              <p className="text-[11px] text-muted-foreground">Comprometido</p>
              <p
                className={cn(
                  'numeric mt-0.5 text-sm font-semibold',
                  summary.committedTotalCents > 0
                    ? isDeficit
                      ? 'text-state-expense'
                      : 'text-state-warning'
                    : 'text-muted-foreground'
                )}
              >
                <MoneyValue
                  cents={summary.committedTotalCents}
                  scope="balance"
                  sign={summary.committedTotalCents > 0 ? 'minus' : 'none'}
                />
              </p>
            </div>
            <div className="col-span-2 min-w-0 border-t border-border/70 pt-2.5 sm:col-span-1 sm:border-t-0 sm:border-l sm:border-border sm:pt-0 sm:pl-4">
              <div className="flex items-center gap-1 text-[11px] text-muted-foreground">
                <ShieldCheck className="size-3 shrink-0" aria-hidden="true" />
                <span className="truncate">Reserva (fora do livre)</span>
              </div>
              <p className="numeric mt-0.5 text-sm font-semibold text-foreground">
                <MoneyValue
                  cents={summary.reserveBalanceCents}
                  scope="balance"
                />
              </p>
            </div>
          </div>

          <div className="border-t border-border pt-3.5">
            {overview.items.length === 0 ? (
              <div className="flex flex-col gap-3 rounded-xl border border-dashed border-border bg-secondary/20 p-3.5 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex items-start gap-2.5">
                  <span
                    aria-hidden="true"
                    className="inline-flex size-8 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary"
                  >
                    <Target className="size-4" />
                  </span>
                  <p className="text-sm text-muted-foreground">
                    Defina limites por categoria para acompanhar seu ritmo de
                    gastos.
                  </p>
                </div>
                <Button
                  asChild
                  variant="outline"
                  size="sm"
                  className="h-10 shrink-0 rounded-xl"
                >
                  <Link to={targetHref}>Definir limites</Link>
                </Button>
              </div>
            ) : urgentAlerts.length > 0 ? (
              <div className="space-y-3">
                <p className="text-xs font-medium text-muted-foreground">
                  Orçamentos que pedem atenção
                </p>
                <ul className="space-y-2.5">
                  {urgentAlerts.map((alert) => {
                    const visual = resolveBudgetCategoryVisual(alert.category)
                    const label = formatBudgetCategoryLabel(
                      alert.category,
                      false
                    )

                    return (
                      <li key={alert.id} className="space-y-1.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex min-w-0 items-center gap-2">
                            <CategoryVisualBadge
                              category={{
                                colorToken: visual.colorOption.key,
                                iconKey: visual.iconOption.key,
                                type: 'EXPENSE',
                              }}
                              size="sm"
                            />
                            <span
                              className="truncate text-sm font-medium text-foreground"
                              title={label}
                            >
                              {label}
                            </span>
                            <BudgetPacingBadge
                              status={alert.status}
                              isAccelerating={isBudgetAcceleratingWarning(
                                alert,
                                periodType
                              )}
                              compact
                            />
                          </div>
                          <span className="numeric shrink-0 text-xs text-muted-foreground">
                            <strong className="font-semibold text-foreground">
                              <MoneyValue
                                cents={alert.consumedTotalCents}
                                scope="detail"
                              />
                            </strong>{' '}
                            / <MoneyValue cents={alert.limitCents} scope="detail" />
                          </span>
                        </div>

                        <BudgetProgressBar
                          categoryName={label}
                          limitCents={alert.limitCents}
                          spentEffectiveCents={alert.spentEffectiveCents}
                          committedPendingCents={alert.committedPendingCents}
                          consumedRatio={alert.consumedRatio}
                          status={alert.status}
                          periodType={periodType}
                          calendar={calendar}
                          compact
                          showBreakdownLegend={false}
                        />
                      </li>
                    )
                  })}
                </ul>

                {extraAlertsCount > 0 ? (
                  <p className="text-xs text-muted-foreground">
                    +{extraAlertsCount}{' '}
                    {extraAlertsCount === 1
                      ? 'outro orçamento em atenção'
                      : 'outros orçamentos em atenção'}
                  </p>
                ) : null}
              </div>
            ) : (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-state-income/25 bg-state-income/10 px-3.5 py-2.5">
                <div className="flex items-center gap-2 text-sm text-state-income">
                  <CheckCircle2 className="size-4 shrink-0" aria-hidden="true" />
                  <span className="font-medium">
                    {totalCount === 1
                      ? '1 orçamento está no ritmo.'
                      : `Todos os ${totalCount} orçamentos estão no ritmo.`}
                  </span>
                </div>
                <span className="numeric text-xs text-muted-foreground">
                  <MoneyValue cents={totalConsumedCents} scope="balance" /> de{' '}
                  <MoneyValue cents={summary.totalBudgetedCents} scope="balance" />
                </span>
              </div>
            )}
          </div>

          {overview.items.length > 0 ? (
            <div className="border-t border-border pt-2">
              <Button
                asChild
                variant="ghost"
                className="h-10 w-full justify-between rounded-xl px-2 text-sm font-medium text-primary hover:bg-primary/10 hover:text-primary"
              >
                <Link to={targetHref}>
                  <span>Ver orçamentos</span>
                  <ArrowRight className="size-4" aria-hidden="true" />
                </Link>
              </Button>
            </div>
          ) : null}
        </CardContent>
      </Card>
    )
  }

  if (summary.object === 'budget.summary.past') {
    const isPositive = summary.netVarianceCents >= 0

    return (
      <Card
        aria-label="Resumo de fechamento dos orçamentos"
        className={cn('border-border bg-card', className)}
      >
        <CardContent className="space-y-4">
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-medium text-muted-foreground">
                {isPositive ? 'Economia líquida' : 'Estouro líquido'} ·{' '}
                {formatBudgetYearMonthLabel(overview.yearMonth)}
              </span>
              {summary.budgetsCount > 0 ? (
                <Badge
                  variant="outline"
                  className={cn(
                    'h-5 px-2 text-[11px]',
                    summary.exceededBudgetsCount === 0
                      ? 'border-state-income/30 bg-state-income/15 text-state-income'
                      : 'border-state-expense/30 bg-state-expense/15 text-state-expense'
                  )}
                >
                  {summary.exceededBudgetsCount === 0
                    ? 'Todos dentro do limite'
                    : `${summary.exceededBudgetsCount} de ${summary.budgetsCount} estourados`}
                </Badge>
              ) : null}
            </div>
            <p
              className={cn(
                'numeric text-3xl font-semibold tracking-tight sm:text-4xl',
                isPositive ? 'text-state-income' : 'text-state-expense'
              )}
            >
              <MoneyValue
                cents={summary.netVarianceCents}
                scope="balance"
                sign="auto"
                signSpacing="none"
              />
            </p>
          </div>

          <div className="grid grid-cols-2 gap-4 border-t border-border pt-3.5">
            <div>
              <p className="text-[11px] text-muted-foreground">Total orçado</p>
              <p className="numeric mt-0.5 text-sm font-semibold text-foreground">
                <MoneyValue cents={summary.totalBudgetedCents} scope="balance" />
              </p>
            </div>
            <div className="border-l border-border pl-4">
              <p className="text-[11px] text-muted-foreground">Realizado</p>
              <p
                className={cn(
                  'numeric mt-0.5 text-sm font-semibold',
                  summary.exceededBudgetsCount > 0
                    ? 'text-state-expense'
                    : 'text-foreground'
                )}
              >
                <MoneyValue cents={summary.totalConsumedCents} scope="balance" />
              </p>
            </div>
          </div>

          <div className="border-t border-border pt-2">
            <Button
              asChild
              variant="ghost"
              className="h-10 w-full justify-between rounded-xl px-2 text-sm font-medium text-primary hover:bg-primary/10 hover:text-primary"
            >
              <Link to={targetHref}>
                <span>Ver orçamentos</span>
                <ArrowRight className="size-4" aria-hidden="true" />
              </Link>
            </Button>
          </div>
        </CardContent>
      </Card>
    )
  }

  const isPlannedDeficit = summary.plannedBalanceCents < 0

  return (
    <Card
      aria-label="Resumo de planejamento dos orçamentos"
      className={cn('border-border bg-card', className)}
    >
      <CardContent className="space-y-4">
        <div className="min-w-0 space-y-1">
          <div className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
            <CalendarClock
              className="size-3.5 text-state-info"
              aria-hidden="true"
            />
            <span>
              Saldo planejado · {formatBudgetYearMonthLabel(overview.yearMonth)}
            </span>
          </div>
          <p
            className={cn(
              'numeric text-3xl font-semibold tracking-tight sm:text-4xl',
              isPlannedDeficit ? 'text-state-expense' : 'text-state-income'
            )}
          >
            <MoneyValue cents={summary.plannedBalanceCents} scope="balance" />
          </p>
        </div>

        <div className="grid grid-cols-2 gap-4 border-t border-border pt-3.5">
          <div>
            <p className="text-[11px] text-muted-foreground">
              Receitas previstas
            </p>
            <p className="numeric mt-0.5 text-sm font-semibold text-state-income">
              <MoneyValue cents={summary.pendingIncomeCents} scope="balance" />
            </p>
          </div>
          <div className="border-l border-border pl-4">
            <p className="text-[11px] text-muted-foreground">Saída planejada</p>
            <p
              className={cn(
                'numeric mt-0.5 text-sm font-semibold',
                summary.plannedOutflowCents > 0
                  ? isPlannedDeficit
                    ? 'text-state-expense'
                    : 'text-state-warning'
                  : 'text-muted-foreground'
              )}
            >
              <MoneyValue
                cents={summary.plannedOutflowCents}
                scope="balance"
                sign={summary.plannedOutflowCents > 0 ? 'minus' : 'none'}
              />
            </p>
          </div>
        </div>

        <div className="border-t border-border pt-2">
          <Button
            asChild
            variant="ghost"
            className="h-10 w-full justify-between rounded-xl px-2 text-sm font-medium text-primary hover:bg-primary/10 hover:text-primary"
          >
            <Link to={targetHref}>
              <span>Ver orçamentos</span>
              <ArrowRight className="size-4" aria-hidden="true" />
            </Link>
          </Button>
        </div>
      </CardContent>
    </Card>
  )
}
