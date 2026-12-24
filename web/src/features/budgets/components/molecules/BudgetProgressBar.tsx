import { MoneyValue } from '@/shared/components/atoms/MoneyValue'
import { useMoneyFormatter } from '@/shared/hooks/useMoneyPrivacy'
import { cn } from '@/shared/lib/utils'
import type {
  BudgetCalendar,
  BudgetPacingStatus,
  BudgetPeriodType,
} from '../../types/budget.types'

export interface BudgetProgressBarProps {
  categoryName: string
  limitCents: number
  spentEffectiveCents: number
  committedPendingCents: number
  consumedRatio: number
  status: BudgetPacingStatus
  periodType: BudgetPeriodType
  calendar?: Pick<
    BudgetCalendar,
    'dayOfMonth' | 'daysInMonth' | 'timeElapsedRatio'
  >
  compact?: boolean
  showBreakdownLegend?: boolean
  className?: string
}

const BAR_COLOR_MAP: Record<
  BudgetPacingStatus,
  { effective: string; pending: string }
> = {
  EXCEEDED: {
    effective: 'bg-state-expense',
    pending: 'bg-state-expense/45',
  },
  LIMIT_REACHED: {
    effective: 'bg-state-info',
    pending: 'bg-state-info/45',
  },
  WARNING: {
    effective: 'bg-state-warning',
    pending: 'bg-state-warning/45',
  },
  ON_TRACK: {
    effective: 'bg-state-income',
    pending: 'bg-state-income/45',
  },
}

const clampPercentage = (value: number): number => {
  if (!Number.isFinite(value)) {
    return 0
  }

  return Math.min(100, Math.max(0, value))
}

/** Dual-layer budget consumption bar (effective + pending) with optional current-month day marker. */
export function BudgetProgressBar({
  categoryName,
  limitCents,
  spentEffectiveCents,
  committedPendingCents,
  consumedRatio,
  status,
  periodType,
  calendar,
  compact = false,
  showBreakdownLegend = true,
  className,
}: BudgetProgressBarProps) {
  const safeLimit = limitCents > 0 ? limitCents : 1
  const effectivePercent = clampPercentage(
    (Math.max(0, spentEffectiveCents) / safeLimit) * 100
  )
  const remainingVisualSpace = Math.max(0, 100 - effectivePercent)
  const pendingPercent = Math.min(
    remainingVisualSpace,
    clampPercentage((Math.max(0, committedPendingCents) / safeLimit) * 100)
  )

  const colors = BAR_COLOR_MAP[status]
  const showTimeMarker =
    periodType === 'CURRENT' &&
    calendar !== undefined &&
    calendar.timeElapsedRatio > 0 &&
    calendar.timeElapsedRatio <= 1

  const markerPercent =
    showTimeMarker && calendar
      ? clampPercentage(calendar.timeElapsedRatio * 100)
      : 0

  const { isMasked, formatCents, formatAccessibleCents } = useMoneyFormatter()
  const masked = isMasked('detail')

  const consumedTotalCents =
    Math.max(0, spentEffectiveCents) + Math.max(0, committedPendingCents)
  const ariaValueNow = Number.isFinite(consumedRatio)
    ? Math.max(0, Math.round(consumedRatio * 100))
    : 0

  const effectiveFormatted = formatCents(spentEffectiveCents, {
    scope: 'detail',
  })
  const pendingFormatted = formatCents(committedPendingCents, {
    scope: 'detail',
  })
  const consumedFormatted = formatCents(consumedTotalCents, { scope: 'detail' })
  const limitFormatted = formatCents(limitCents, { scope: 'detail' })

  const breakdownHint = masked
    ? committedPendingCents > 0
      ? 'Valores pagos e pendentes ocultos'
      : 'Valor pago oculto'
    : committedPendingCents > 0
      ? `${effectiveFormatted} pagos + ${pendingFormatted} pendentes`
      : `${effectiveFormatted} pagos`

  const ariaLabel = masked
    ? `Orçamento de ${categoryName}: ${formatAccessibleCents(consumedTotalCents, 'detail')} (${ariaValueNow}% consumido)`
    : `Orçamento de ${categoryName}: ${consumedFormatted} consumidos de ${limitFormatted} (${effectiveFormatted} efetivados e ${pendingFormatted} pendentes)`

  const markerHint =
    showTimeMarker && calendar
      ? `Dia ${calendar.dayOfMonth} de ${calendar.daysInMonth} (${Math.round(calendar.timeElapsedRatio * 100)}% do mês)`
      : undefined

  return (
    <div className={cn('space-y-1.5', className)}>
      <div
        role="progressbar"
        aria-valuenow={ariaValueNow}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-label={ariaLabel}
        title={breakdownHint}
        className={cn(
          'relative w-full rounded-full bg-secondary',
          compact ? 'h-1.5' : 'h-2.5'
        )}
      >
        <div className="flex h-full w-full overflow-hidden rounded-full">
          <div
            data-slot="effective-bar"
            className={cn(
              'h-full transition-[width] duration-300 ease-out',
              colors.effective
            )}
            style={{ width: `${effectivePercent}%` }}
          />
          {committedPendingCents > 0 ? (
            <div
              data-slot="pending-bar"
              className={cn(
                'h-full transition-[width] duration-300 ease-out',
                colors.pending
              )}
              style={{ width: `${pendingPercent}%` }}
            />
          ) : null}
        </div>

        {showTimeMarker ? (
          <span
            data-slot="time-marker"
            aria-hidden="true"
            title={markerHint}
            className={cn(
              'pointer-events-none absolute top-1/2 w-0.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-foreground/75',
              compact ? 'h-2.5' : 'h-4'
            )}
            style={{ left: `${markerPercent}%` }}
          />
        ) : null}
      </div>

      {showBreakdownLegend && !compact && committedPendingCents > 0 ? (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
          <span className="inline-flex items-center gap-1.5">
            <span
              aria-hidden="true"
              className={cn('size-2 rounded-full', colors.effective)}
            />
            <span className="numeric">
              <MoneyValue cents={spentEffectiveCents} scope="detail" /> pagos
            </span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span
              aria-hidden="true"
              className={cn('size-2 rounded-full', colors.pending)}
            />
            <span className="numeric">
              <MoneyValue cents={committedPendingCents} scope="detail" />{' '}
              pendentes
            </span>
          </span>
          {markerHint ? (
            <span className="ml-auto hidden text-muted-foreground/80 sm:inline">
              {markerHint}
            </span>
          ) : null}
        </div>
      ) : null}
    </div>
  )
}
