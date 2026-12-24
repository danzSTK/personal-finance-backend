import {
  AlertOctagon,
  AlertTriangle,
  CheckCircle2,
  type LucideIcon,
} from 'lucide-react'
import { Badge } from '@/shared/components/ui/badge'
import { cn } from '@/shared/lib/utils'
import { BUDGET_STATUS_LABELS } from '../../constants/budget.constants'
import type { BudgetPacingStatus } from '../../types/budget.types'

export interface BudgetPacingBadgeProps {
  status: BudgetPacingStatus
  isAccelerating?: boolean
  compact?: boolean
  className?: string
}

const STATUS_STYLE_MAP: Record<
  BudgetPacingStatus,
  { icon: LucideIcon; className: string }
> = {
  EXCEEDED: {
    icon: AlertOctagon,
    className:
      'border-state-expense/30 bg-state-expense/15 text-state-expense',
  },
  LIMIT_REACHED: {
    icon: CheckCircle2,
    className: 'border-state-info/30 bg-state-info/15 text-state-info',
  },
  WARNING: {
    icon: AlertTriangle,
    className:
      'border-state-warning/30 bg-state-warning/15 text-state-warning',
  },
  ON_TRACK: {
    icon: CheckCircle2,
    className: 'border-state-income/30 bg-state-income/15 text-state-income',
  },
}

/** Semantic pacing status pill pairing icon, PT-BR label, and Danfy Dark status tokens. */
export function BudgetPacingBadge({
  status,
  isAccelerating = false,
  compact = false,
  className,
}: BudgetPacingBadgeProps) {
  const { icon: Icon, className: statusClassName } = STATUS_STYLE_MAP[status]
  const label =
    status === 'WARNING' && isAccelerating && !compact
      ? 'Ritmo acelerado'
      : BUDGET_STATUS_LABELS[status]

  return (
    <Badge
      variant="outline"
      data-slot="budget-pacing-badge"
      data-status={status}
      className={cn(
        'gap-1 font-medium',
        compact ? 'h-5 px-2 text-[11px]' : 'h-6 px-2.5 text-xs',
        statusClassName,
        className
      )}
    >
      <Icon className={compact ? 'size-3' : 'size-3.5'} aria-hidden="true" />
      <span>{label}</span>
    </Badge>
  )
}
