import type { ReactNode } from 'react'
import {
  AlertOctagon,
  CalendarClock,
  CheckCircle2,
  Landmark,
  ShieldCheck,
  TrendingDown,
  TrendingUp,
} from 'lucide-react'
import { MoneyValue } from '@/shared/components/atoms/MoneyValue'
import { Badge } from '@/shared/components/ui/badge'
import { cn } from '@/shared/lib/utils'
import type { BudgetOverviewResponse } from '../../types/budget.types'
import { formatBudgetYearMonthLabel } from '../../utils/budget.utils'

export interface BudgetSummaryHeroProps {
  overview: Pick<
    BudgetOverviewResponse,
    'yearMonth' | 'periodType' | 'calendar' | 'summary'
  >
  className?: string
}

interface SummaryMetricTileProps {
  label: string
  value: ReactNode
  helper?: ReactNode
  valueClassName?: string
  icon?: ReactNode
}

function SummaryMetricTile({
  label,
  value,
  helper,
  valueClassName,
  icon,
}: SummaryMetricTileProps) {
  return (
    <div className="w-[176px] shrink-0 snap-start rounded-2xl border border-border bg-card px-4 py-3 md:w-auto md:min-w-0 md:shrink">
      <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
        {icon}
        <span className="truncate">{label}</span>
      </div>
      <p
        className={cn(
          'numeric mt-1 text-base font-semibold text-foreground',
          valueClassName
        )}
      >
        {value}
      </p>
      {helper ? (
        <p className="mt-0.5 truncate text-[11px] text-muted-foreground">
          {helper}
        </p>
      ) : null}
    </div>
  )
}

const CAROUSEL_TRACK_CLASS =
  'flex w-full min-w-0 max-w-full flex-nowrap snap-x snap-mandatory gap-2.5 overflow-x-auto overscroll-x-contain pb-1 [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden md:overflow-visible md:pb-0'

/** Adaptive summary hero discriminating CURRENT (Safe-to-Spend), PAST (closing), and FUTURE (planning). */
export function BudgetSummaryHero({
  overview,
  className,
}: BudgetSummaryHeroProps) {
  const { summary, calendar, yearMonth } = overview

  if (summary.object === 'budget.summary.current') {
    const isDeficit = summary.safeToSpendCents < 0
    const isProjectedDeficit = summary.projectedSafeToSpendCents < 0

    return (
      <section
        aria-label="Resumo de saldo livre do mês atual"
        className={cn('min-w-0 space-y-3', className)}
      >
        <div className="rounded-2xl border border-border bg-card p-5 sm:p-6">
          <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
            <div className="min-w-0 space-y-1.5">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-sm font-medium text-muted-foreground">
                  Livre para gastar hoje
                </span>
                {isDeficit ? (
                  <Badge
                    variant="outline"
                    className="gap-1 border-state-expense/30 bg-state-expense/15 text-state-expense"
                  >
                    <AlertOctagon className="size-3" aria-hidden="true" />
                    <span>Déficit a cobrir</span>
                  </Badge>
                ) : null}
              </div>

              <p
                className={cn(
                  'numeric text-3xl font-semibold tracking-tight sm:text-4xl',
                  isDeficit ? 'text-state-expense' : 'text-state-income'
                )}
              >
                <MoneyValue
                  cents={summary.safeToSpendCents}
                  scope="balance"
                  className={isDeficit ? 'text-state-expense' : 'text-state-income'}
                />
              </p>

              <p className="text-xs text-muted-foreground">
                Dia {calendar.dayOfMonth} de {calendar.daysInMonth} ·{' '}
                {calendar.remainingDays === 1
                  ? '1 dia restante no mês'
                  : `${calendar.remainingDays} dias restantes no mês`}
              </p>
            </div>

            <div className="grid grid-cols-2 gap-4 border-t border-border pt-3.5 md:flex md:shrink-0 md:items-center md:gap-6 md:border-t-0 md:pt-0">
              <div className="min-w-0 md:text-right">
                <div className="flex items-center gap-1.5 text-xs text-muted-foreground md:justify-end">
                  <Landmark className="size-3.5 shrink-0" aria-hidden="true" />
                  <span className="truncate">Saldo operacional</span>
                </div>
                <p className="numeric mt-0.5 text-base font-semibold text-foreground sm:text-lg">
                  <MoneyValue
                    cents={summary.operationalBalanceCents}
                    scope="balance"
                  />
                </p>
                <p className="hidden text-[11px] text-muted-foreground md:block">
                  Bancos e carteira ativos
                </p>
              </div>

              <div className="min-w-0 border-l border-border pl-4 md:pl-6 md:text-right">
                <p className="truncate text-xs text-muted-foreground">
                  Comprometido total
                </p>
                <p
                  className={cn(
                    'numeric mt-0.5 text-base font-semibold sm:text-lg',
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
                    className={
                      summary.committedTotalCents > 0
                        ? isDeficit
                          ? 'text-state-expense'
                          : 'text-state-warning'
                        : 'text-muted-foreground'
                    }
                  />
                </p>
                <p className="hidden text-[11px] text-muted-foreground md:block">
                  Pendentes + envelopes livres
                </p>
              </div>
            </div>
          </div>
        </div>

        <div
          data-slot="budget-summary-carousel"
          className={cn(CAROUSEL_TRACK_CLASS, 'md:grid md:grid-cols-4')}
        >
          <SummaryMetricTile
            label="Contas pendentes"
            value={
              <MoneyValue
                cents={summary.pendingExpensesCents}
                scope="balance"
                sign={summary.pendingExpensesCents > 0 ? 'minus' : 'none'}
                className={
                  summary.pendingExpensesCents > 0
                    ? 'text-state-expense'
                    : 'text-muted-foreground'
                }
              />
            }
            valueClassName={
              summary.pendingExpensesCents > 0
                ? 'text-state-expense'
                : 'text-muted-foreground'
            }
          />

          <SummaryMetricTile
            label="Envelopes restantes"
            value={
              <MoneyValue
                cents={summary.unspentBudgetsCents}
                scope="balance"
                sign={summary.unspentBudgetsCents > 0 ? 'minus' : 'none'}
                className={
                  summary.unspentBudgetsCents > 0
                    ? 'text-state-warning'
                    : 'text-muted-foreground'
                }
              />
            }
            valueClassName={
              summary.unspentBudgetsCents > 0
                ? 'text-state-warning'
                : 'text-muted-foreground'
            }
            helper={
              <span className="numeric">
                De <MoneyValue cents={summary.totalBudgetedCents} scope="balance" />{' '}
                orçados
              </span>
            }
          />

          <SummaryMetricTile
            label="Projetado c/ receitas"
            value={
              <MoneyValue
                cents={summary.projectedSafeToSpendCents}
                scope="balance"
                className={
                  isProjectedDeficit ? 'text-state-expense' : 'text-state-income'
                }
              />
            }
            valueClassName={
              isProjectedDeficit ? 'text-state-expense' : 'text-state-income'
            }
            helper={
              summary.pendingIncomeCents > 0 ? (
                <span className="numeric">
                  <MoneyValue
                    cents={summary.pendingIncomeCents}
                    scope="balance"
                    sign="plus"
                  />{' '}
                  pendentes
                </span>
              ) : undefined
            }
          />

          <SummaryMetricTile
            label="Reserva (Investimentos)"
            icon={<ShieldCheck className="size-3.5 shrink-0" aria-hidden="true" />}
            value={
              <MoneyValue cents={summary.reserveBalanceCents} scope="balance" />
            }
          />
        </div>
      </section>
    )
  }

  if (summary.object === 'budget.summary.past') {
    const isPositive = summary.netVarianceCents >= 0
    const allWithinLimit =
      summary.budgetsCount > 0 && summary.exceededBudgetsCount === 0
    const hasPending = summary.totalCommittedPendingCents > 0

    return (
      <section
        aria-label="Resumo de fechamento do mês encerrado"
        className={cn('min-w-0 space-y-3', className)}
      >
        <div className="rounded-2xl border border-border bg-card p-5 sm:p-6">
          <div className="min-w-0 space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-sm font-medium text-muted-foreground">
                {isPositive ? 'Economia líquida' : 'Estouro líquido'}
              </span>
              {summary.budgetsCount > 0 ? (
                allWithinLimit ? (
                  <Badge
                    variant="outline"
                    className="gap-1 border-state-income/30 bg-state-income/15 text-state-income"
                  >
                    <CheckCircle2 className="size-3" aria-hidden="true" />
                    <span>Todos dentro do limite</span>
                  </Badge>
                ) : (
                  <Badge
                    variant="outline"
                    className="gap-1 border-state-expense/30 bg-state-expense/15 text-state-expense"
                  >
                    <AlertOctagon className="size-3" aria-hidden="true" />
                    <span>
                      {summary.exceededBudgetsCount} de {summary.budgetsCount}{' '}
                      estourados
                    </span>
                  </Badge>
                )
              ) : null}
            </div>

            <div className="flex items-center gap-2">
              {isPositive ? (
                <TrendingUp
                  className="size-6 shrink-0 text-state-income"
                  aria-hidden="true"
                />
              ) : (
                <TrendingDown
                  className="size-6 shrink-0 text-state-expense"
                  aria-hidden="true"
                />
              )}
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
                  className={
                    isPositive ? 'text-state-income' : 'text-state-expense'
                  }
                />
              </p>
            </div>

            <p className="text-xs text-muted-foreground">
              Fechamento de {formatBudgetYearMonthLabel(yearMonth)}
            </p>
          </div>
        </div>

        <div
          data-slot="budget-summary-carousel"
          className={cn(
            CAROUSEL_TRACK_CLASS,
            hasPending ? 'md:grid md:grid-cols-4' : 'md:grid md:grid-cols-3'
          )}
        >
          <SummaryMetricTile
            label="Total orçado"
            value={
              <MoneyValue cents={summary.totalBudgetedCents} scope="balance" />
            }
          />
          <SummaryMetricTile
            label="Efetivado"
            value={
              <MoneyValue
                cents={summary.totalSpentEffectiveCents}
                scope="balance"
              />
            }
          />
          {hasPending ? (
            <SummaryMetricTile
              label="Pendentes no mês"
              value={
                <MoneyValue
                  cents={summary.totalCommittedPendingCents}
                  scope="balance"
                  className="text-state-warning"
                />
              }
              valueClassName="text-state-warning"
            />
          ) : null}
          <SummaryMetricTile
            label="Total consumido"
            value={
              <MoneyValue
                cents={summary.totalConsumedCents}
                scope="balance"
                className={!isPositive ? 'text-state-expense' : undefined}
              />
            }
            valueClassName={!isPositive ? 'text-state-expense' : undefined}
          />
        </div>
      </section>
    )
  }

  const isPlannedDeficit = summary.plannedBalanceCents < 0

  return (
    <section
      aria-label="Resumo de planejamento do mês futuro"
      className={cn('min-w-0 space-y-3', className)}
    >
      <div className="rounded-2xl border border-border bg-card p-5 sm:p-6">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <CalendarClock
              className="size-4 text-state-info"
              aria-hidden="true"
            />
            <span className="text-sm font-medium text-muted-foreground">
              Saldo planejado
            </span>
            {isPlannedDeficit ? (
              <Badge
                variant="outline"
                className="gap-1 border-state-expense/30 bg-state-expense/15 text-state-expense"
              >
                <AlertOctagon className="size-3" aria-hidden="true" />
                <span>Déficit planejado</span>
              </Badge>
            ) : null}
          </div>

          <p
            className={cn(
              'numeric text-3xl font-semibold tracking-tight sm:text-4xl',
              isPlannedDeficit ? 'text-state-expense' : 'text-state-income'
            )}
          >
            <MoneyValue
              cents={summary.plannedBalanceCents}
              scope="balance"
              className={
                isPlannedDeficit ? 'text-state-expense' : 'text-state-income'
              }
            />
          </p>

          <p className="text-xs text-muted-foreground">
            Planejamento de {formatBudgetYearMonthLabel(yearMonth)} (receitas
            previstas menos saída planejada)
          </p>
        </div>
      </div>

      <div
        data-slot="budget-summary-carousel"
        className={cn(CAROUSEL_TRACK_CLASS, 'md:grid md:grid-cols-4')}
      >
        <SummaryMetricTile
          label="Receitas previstas"
          value={
            <MoneyValue
              cents={summary.pendingIncomeCents}
              scope="balance"
              className="text-state-income"
            />
          }
          valueClassName="text-state-income"
        />
        <SummaryMetricTile
          label="Saída planejada"
          value={
            <MoneyValue
              cents={summary.plannedOutflowCents}
              scope="balance"
              sign={summary.plannedOutflowCents > 0 ? 'minus' : 'none'}
              className={
                summary.plannedOutflowCents > 0
                  ? isPlannedDeficit
                    ? 'text-state-expense'
                    : 'text-state-warning'
                  : 'text-muted-foreground'
              }
            />
          }
          valueClassName={
            summary.plannedOutflowCents > 0
              ? isPlannedDeficit
                ? 'text-state-expense'
                : 'text-state-warning'
              : 'text-muted-foreground'
          }
        />
        <SummaryMetricTile
          label="Total orçado"
          value={
            <MoneyValue cents={summary.totalBudgetedCents} scope="balance" />
          }
        />
        <SummaryMetricTile
          label="Despesas pendentes"
          value={
            <MoneyValue
              cents={summary.pendingExpensesCents}
              scope="balance"
              sign={summary.pendingExpensesCents > 0 ? 'minus' : 'none'}
              className={
                summary.pendingExpensesCents > 0
                  ? 'text-state-expense'
                  : 'text-muted-foreground'
              }
            />
          }
          valueClassName={
            summary.pendingExpensesCents > 0
              ? 'text-state-expense'
              : 'text-muted-foreground'
          }
        />
      </div>
    </section>
  )
}
