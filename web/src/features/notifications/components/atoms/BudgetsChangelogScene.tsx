import {
  AlertOctagon,
  AlertTriangle,
  ArrowDownWideNarrow,
  ArrowRight,
  CalendarDays,
  Car,
  CheckCircle2,
  ChevronDown,
  Copy,
  Gamepad2,
  Home,
  Landmark,
  LayoutDashboard,
  MoreVertical,
  Plus,
  ShieldCheck,
  ShoppingCart,
  Utensils,
  type LucideIcon,
} from 'lucide-react'
import { cn } from '@/shared/lib/utils'
import type { BudgetsIllustrationKind } from '../../types/notifications.types'

interface BudgetsChangelogSceneProps {
  kind: BudgetsIllustrationKind
}

type ScenePacingStatus = 'exceeded' | 'warning' | 'on-track' | 'limit-reached'

// Mirrors BudgetPacingBadge / BudgetProgressBar token pairs.
const PACING_STYLES: Record<
  ScenePacingStatus,
  { icon: LucideIcon; badge: string; effective: string; pending: string }
> = {
  exceeded: {
    icon: AlertOctagon,
    badge: 'border-state-expense/30 bg-state-expense/15 text-state-expense',
    effective: 'bg-state-expense',
    pending: 'bg-state-expense/45',
  },
  warning: {
    icon: AlertTriangle,
    badge: 'border-state-warning/30 bg-state-warning/15 text-state-warning',
    effective: 'bg-state-warning',
    pending: 'bg-state-warning/45',
  },
  'on-track': {
    icon: CheckCircle2,
    badge: 'border-state-income/30 bg-state-income/15 text-state-income',
    effective: 'bg-state-income',
    pending: 'bg-state-income/45',
  },
  'limit-reached': {
    icon: CheckCircle2,
    badge: 'border-state-info/30 bg-state-info/15 text-state-info',
    effective: 'bg-state-info',
    pending: 'bg-state-info/45',
  },
}

// Mirrors BudgetItemCard's BudgetDecisionCopy tones.
const DECISION_CLASS: Record<ScenePacingStatus, string> = {
  exceeded: 'text-state-expense',
  warning: 'text-foreground',
  'on-track': 'text-foreground',
  'limit-reached': 'text-state-info',
}

const BADGE_BASE =
  'inline-flex h-5 shrink-0 items-center gap-1 rounded-full border px-1.5 text-[10px] font-medium whitespace-nowrap'

// Dia 9 de 31 (29% do mês).
const DAY_MARKER_LEFT = '29%'

interface SceneBudgetRow {
  id: string
  parentLabel?: string
  label: string
  icon: LucideIcon
  swatchClassName: string
  status: ScenePacingStatus
  statusLabel: string
  consumed: string
  limit: string
  usedPercent: string
  effectivePercent: number
  pendingPercent: number
  decision: string
  dailyAllowance?: string
  desktopOnly?: boolean
}

const LAZER_ROW: SceneBudgetRow = {
  id: 'lazer',
  label: 'Lazer',
  icon: Gamepad2,
  swatchClassName: 'bg-account-violet',
  status: 'exceeded',
  statusLabel: 'Estourado',
  consumed: 'R$ 460,00',
  limit: 'R$ 400,00',
  usedPercent: '115%',
  effectivePercent: 95,
  pendingPercent: 5,
  decision: 'Estourado em R$ 60,00',
}

const RESTAURANTES_ROW: SceneBudgetRow = {
  id: 'restaurantes',
  parentLabel: 'Alimentação',
  label: 'Restaurantes',
  icon: Utensils,
  swatchClassName: 'bg-account-orange',
  status: 'warning',
  statusLabel: 'Ritmo acelerado',
  consumed: 'R$ 310,00',
  limit: 'R$ 500,00',
  usedPercent: '62%',
  effectivePercent: 50,
  pendingPercent: 12,
  decision: 'Restam R$ 190,00',
  dailyAllowance: '~R$ 8,64/dia',
}

const PACING_ROWS: SceneBudgetRow[] = [
  LAZER_ROW,
  RESTAURANTES_ROW,
  {
    id: 'transporte',
    label: 'Transporte',
    icon: Car,
    swatchClassName: 'bg-account-sky',
    status: 'on-track',
    statusLabel: 'No ritmo',
    consumed: 'R$ 140,00',
    limit: 'R$ 600,00',
    usedPercent: '23%',
    effectivePercent: 18.3,
    pendingPercent: 5,
    decision: 'Restam R$ 460,00',
    dailyAllowance: '~R$ 20,91/dia',
  },
  {
    id: 'aluguel',
    label: 'Aluguel',
    icon: Home,
    swatchClassName: 'bg-account-indigo',
    status: 'limit-reached',
    statusLabel: 'Limite atingido',
    consumed: 'R$ 1.800,00',
    limit: 'R$ 1.800,00',
    usedPercent: '100%',
    effectivePercent: 100,
    pendingPercent: 0,
    decision: 'Limite totalmente utilizado',
    desktopOnly: true,
  },
]

// Sub-limit rows use the compact badge, which never shows "Ritmo acelerado".
const SUBCATEGORY_ROWS: SceneBudgetRow[] = [
  {
    id: 'mercado',
    label: 'Mercado',
    icon: ShoppingCart,
    swatchClassName: 'bg-account-lime',
    status: 'on-track',
    statusLabel: 'No ritmo',
    consumed: 'R$ 410,00',
    limit: 'R$ 800,00',
    usedPercent: '51%',
    effectivePercent: 47.5,
    pendingPercent: 3.75,
    decision: 'Restam R$ 390,00',
    dailyAllowance: '~R$ 17,73/dia',
  },
  { ...RESTAURANTES_ROW, statusLabel: 'Atenção' },
]

const DASHBOARD_ALERTS: SceneBudgetRow[] = [
  LAZER_ROW,
  { ...RESTAURANTES_ROW, statusLabel: 'Atenção', desktopOnly: true },
]

export const BudgetsChangelogScene = ({ kind }: BudgetsChangelogSceneProps) => {
  if (kind === 'budgets-safe-to-spend') {
    return (
      <div className="min-w-0 space-y-2 @lg:space-y-2.5">
        <div className="min-w-0 rounded-2xl border border-border bg-card p-3 shadow-sm @lg:p-4">
          <div className="flex min-w-0 flex-col gap-2.5 @lg:flex-row @lg:items-center @lg:justify-between @lg:gap-5">
            <div className="min-w-0">
              <div className="flex min-w-0 items-center justify-between gap-2 @lg:justify-start">
                <span className="truncate text-[11px] font-medium text-muted-foreground @lg:text-xs">
                  Livre para gastar hoje
                </span>
                <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-border bg-secondary/60 px-2 py-0.5 text-[10px] font-medium text-foreground">
                  <CalendarDays
                    className="h-3 w-3 text-primary"
                    aria-hidden="true"
                  />
                  Dezembro 2026
                </span>
              </div>
              <p className="numeric mt-1 truncate text-2xl font-semibold tracking-tight text-state-income @lg:text-3xl">
                R$ 2.420,00
              </p>
              <p className="numeric mt-0.5 hidden truncate text-[11px] text-muted-foreground @lg:block">
                Dia 9 de 31 · 22 dias restantes no mês
              </p>
            </div>

            <div className="min-w-0 space-y-0.5 border-t border-border pt-2 text-[11px] @lg:w-52 @lg:shrink-0 @lg:space-y-1.5 @lg:border-t-0 @lg:border-l @lg:pt-0 @lg:pl-4">
              <div className="flex min-w-0 items-center justify-between gap-2">
                <span className="inline-flex min-w-0 items-center gap-1.5 text-muted-foreground">
                  <Landmark className="h-3 w-3 shrink-0" aria-hidden="true" />
                  <span className="truncate">Saldo operacional</span>
                </span>
                <span className="numeric shrink-0 font-semibold text-foreground">
                  R$ 6.480,00
                </span>
              </div>
              <div className="flex min-w-0 items-center justify-between gap-2">
                <span className="truncate text-muted-foreground">
                  Contas pendentes
                </span>
                <span className="numeric shrink-0 font-semibold text-state-expense">
                  -R$ 1.120,00
                </span>
              </div>
              <div className="flex min-w-0 items-center justify-between gap-2">
                <span className="truncate text-muted-foreground">
                  Envelopes restantes
                </span>
                <span className="numeric shrink-0 font-semibold text-state-warning">
                  -R$ 2.940,00
                </span>
              </div>
            </div>
          </div>
        </div>

        <div className="grid min-w-0 grid-cols-2 gap-2 @lg:gap-2.5">
          <div className="min-w-0 rounded-xl border border-border bg-card px-2 py-2 @lg:px-3 @lg:py-2.5">
            <p className="truncate text-[10px] text-muted-foreground @lg:text-[11px]">
              Projetado
              <span className="hidden @lg:inline"> c/ receitas pendentes</span>
            </p>
            <p className="numeric mt-1 truncate text-sm font-semibold text-state-income @lg:text-base">
              R$ 3.270,00
            </p>
            <p className="numeric mt-0.5 truncate text-[10px] text-muted-foreground">
              +R$ 850,00 pendentes
            </p>
          </div>

          <div className="min-w-0 rounded-xl border border-border bg-card px-2 py-2 @lg:px-3 @lg:py-2.5">
            <p className="flex min-w-0 items-center gap-1 text-[10px] text-muted-foreground @lg:text-[11px]">
              <ShieldCheck className="h-3 w-3 shrink-0" aria-hidden="true" />
              <span className="min-w-0 truncate">
                Reserva
                <span className="hidden @lg:inline"> (Investimentos)</span>
              </span>
            </p>
            <p className="numeric mt-1 truncate text-sm font-semibold text-foreground @lg:text-base">
              R$ 12.500,00
            </p>
            <p className="mt-0.5 truncate text-[10px] text-muted-foreground">
              Fora do saldo livre
            </p>
          </div>
        </div>
      </div>
    )
  }

  if (kind === 'budgets-pacing') {
    return (
      <div className="min-w-0 space-y-1.5 @lg:space-y-2">
        <div className="flex min-w-0 items-center justify-between gap-2 px-0.5">
          <span className="hidden min-w-0 items-center gap-1.5 text-[11px] font-medium text-muted-foreground @lg:inline-flex">
            <ArrowDownWideNarrow
              className="h-3.5 w-3.5 shrink-0"
              aria-hidden="true"
            />
            <span className="truncate">Urgência (Pacing)</span>
          </span>
          <div className="flex min-w-0 items-center gap-2.5 text-[10px] text-muted-foreground">
            <span className="inline-flex shrink-0 items-center gap-1">
              <span
                aria-hidden="true"
                className="h-1.5 w-2.5 rounded-full bg-muted-foreground"
              />
              Pago
            </span>
            <span className="inline-flex shrink-0 items-center gap-1">
              <span
                aria-hidden="true"
                className="h-1.5 w-2.5 rounded-full bg-muted-foreground/45"
              />
              Pendente
            </span>
            <span className="inline-flex min-w-0 items-center gap-1">
              <span
                aria-hidden="true"
                className="h-2.5 w-0.5 shrink-0 rounded-full bg-foreground/75"
              />
              <span className="numeric truncate">Dia 9 de 31 (29% do mês)</span>
            </span>
          </div>
        </div>

        <div className="grid min-w-0 grid-cols-1 gap-1.5 @lg:grid-cols-2 @lg:gap-2">
          {PACING_ROWS.map((row) => {
            const styles = PACING_STYLES[row.status]
            const StatusIcon = styles.icon
            const CategoryIcon = row.icon
            const decisionClassName = cn(
              'numeric min-w-0 truncate font-medium',
              DECISION_CLASS[row.status]
            )

            return (
              <div
                key={row.id}
                className={cn(
                  'min-w-0 rounded-xl border border-border bg-card px-2.5 py-1.5 shadow-sm @lg:px-3 @lg:py-2.5',
                  row.desktopOnly && 'hidden @lg:block'
                )}
              >
                <div className="flex min-w-0 items-center gap-2">
                  <span
                    className={cn(
                      'flex h-5 w-5 shrink-0 items-center justify-center rounded-md text-foreground @lg:h-6 @lg:w-6 @lg:rounded-lg',
                      row.swatchClassName
                    )}
                  >
                    <CategoryIcon className="h-3 w-3" aria-hidden="true" />
                  </span>
                  <span className="min-w-0 flex-1 truncate text-xs font-semibold text-foreground">
                    {row.label}
                  </span>
                  <span className={cn(BADGE_BASE, styles.badge)}>
                    <StatusIcon className="h-3 w-3" aria-hidden="true" />
                    {row.statusLabel}
                  </span>
                </div>

                <div className="relative mt-1.5 h-1.5 w-full rounded-full bg-secondary @lg:mt-2 @lg:h-2">
                  <div className="flex h-full w-full overflow-hidden rounded-full">
                    <div
                      className={cn('h-full', styles.effective)}
                      style={{ width: `${row.effectivePercent}%` }}
                    />
                    {row.pendingPercent > 0 ? (
                      <div
                        className={cn('h-full', styles.pending)}
                        style={{ width: `${row.pendingPercent}%` }}
                      />
                    ) : null}
                  </div>
                  <span
                    aria-hidden="true"
                    className="absolute top-1/2 h-2.5 w-0.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-foreground/75 @lg:h-3.5"
                    style={{ left: DAY_MARKER_LEFT }}
                  />
                </div>

                <div className="mt-1 flex min-w-0 items-center justify-between gap-2 text-[11px] @lg:mt-1.5">
                  <span className={cn(decisionClassName, '@lg:hidden')}>
                    {row.decision}
                  </span>
                  <span className="numeric min-w-0 shrink-0 truncate text-[10px] text-muted-foreground @lg:order-first @lg:text-[11px]">
                    <span className="font-semibold text-foreground">
                      {row.consumed}
                    </span>{' '}
                    / {row.limit}
                  </span>
                  <span className="numeric hidden shrink-0 text-muted-foreground @lg:inline">
                    {row.usedPercent}
                  </span>
                </div>

                <p
                  className={cn(
                    decisionClassName,
                    'mt-0.5 hidden text-[11px] @lg:block'
                  )}
                >
                  {row.decision}
                  {row.dailyAllowance ? (
                    <span className="font-normal text-muted-foreground">
                      {' '}
                      · {row.dailyAllowance}
                    </span>
                  ) : null}
                </p>
              </div>
            )
          })}
        </div>
      </div>
    )
  }

  if (kind === 'budgets-subcategory-limits') {
    const parentStyles = PACING_STYLES['on-track']
    const ParentStatusIcon = parentStyles.icon

    return (
      <div className="min-w-0 rounded-2xl border border-border bg-card p-3 shadow-sm @lg:p-3.5">
        <div className="flex min-w-0 items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-2.5">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-account-orange text-foreground @lg:h-9 @lg:w-9">
              <Utensils className="h-4 w-4" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <div className="flex min-w-0 items-center gap-1.5">
                <span className="truncate text-sm font-semibold text-foreground">
                  Alimentação
                </span>
                <span className={cn(BADGE_BASE, parentStyles.badge)}>
                  <ParentStatusIcon className="h-3 w-3" aria-hidden="true" />
                  No ritmo
                </span>
              </div>
              <p className="numeric mt-0.5 truncate text-[11px] text-muted-foreground">
                <span className="font-semibold text-foreground">R$ 760,00</span>{' '}
                / R$ 1.500,00 · 51%
                <span className="hidden @lg:inline"> utilizado</span>
              </p>
            </div>
          </div>
          <div className="hidden shrink-0 items-center gap-2 @lg:flex">
            <div className="text-right text-[11px]">
              <p className="numeric font-medium text-foreground">
                Restam R$ 740,00
              </p>
              <p className="numeric text-muted-foreground">~R$ 33,64/dia</p>
            </div>
            <MoreVertical
              className="h-4 w-4 text-muted-foreground"
              aria-hidden="true"
            />
          </div>
        </div>

        <div className="relative mt-2.5 h-2 w-full rounded-full bg-secondary @lg:h-2.5">
          <div className="flex h-full w-full overflow-hidden rounded-full">
            <div
              className={cn('h-full', parentStyles.effective)}
              style={{ width: '44.7%' }}
            />
            <div
              className={cn('h-full', parentStyles.pending)}
              style={{ width: '6%' }}
            />
          </div>
          <span
            aria-hidden="true"
            className="absolute top-1/2 h-3.5 w-0.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-foreground/75 @lg:h-4"
            style={{ left: DAY_MARKER_LEFT }}
          />
        </div>

        <div className="mt-2.5 border-t border-border pt-2">
          <div className="flex min-w-0 items-start justify-between gap-2">
            <span className="flex min-w-0 items-start gap-1.5 text-[10px] leading-snug text-muted-foreground @lg:text-[11px]">
              <ChevronDown
                className="h-3.5 w-3.5 shrink-0 rotate-180"
                aria-hidden="true"
              />
              <span className="numeric min-w-0">
                Alocado
                <span className="hidden @lg:inline"> em 2 subcategorias</span>:
                R$ 1.300,00 de R$ 1.500,00 ·{' '}
                <span className="font-medium text-foreground">
                  R$ 200,00 livre no teto
                </span>
              </span>
            </span>
            <span className="inline-flex h-6 shrink-0 items-center gap-1 rounded-lg bg-primary/10 px-1.5 text-[11px] font-medium text-primary">
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              <span className="hidden @lg:inline">Sub-limite</span>
            </span>
          </div>

          <div className="mt-2 space-y-2 border-l-2 border-border pl-3">
            {SUBCATEGORY_ROWS.map((row, index) => {
              const styles = PACING_STYLES[row.status]
              const StatusIcon = styles.icon
              const CategoryIcon = row.icon

              return (
                <div
                  key={row.id}
                  className={cn(
                    'min-w-0',
                    index > 0 && 'border-t border-border/70 pt-2'
                  )}
                >
                  <div className="flex min-w-0 items-center gap-1.5">
                    <span
                      className={cn(
                        'flex h-5 w-5 shrink-0 items-center justify-center rounded-md text-foreground',
                        row.swatchClassName
                      )}
                    >
                      <CategoryIcon className="h-3 w-3" aria-hidden="true" />
                    </span>
                    <span className="min-w-0 truncate text-xs font-medium text-foreground">
                      {row.label}
                    </span>
                    <span className={cn(BADGE_BASE, styles.badge)}>
                      <StatusIcon className="h-3 w-3" aria-hidden="true" />
                      {row.statusLabel}
                    </span>
                    <span className="numeric ml-auto hidden shrink-0 text-[11px] text-muted-foreground @lg:inline">
                      <span className="font-semibold text-foreground">
                        {row.consumed}
                      </span>{' '}
                      / {row.limit} ({row.usedPercent})
                    </span>
                  </div>

                  <div className="mt-1 flex min-w-0 items-center gap-2 @lg:mt-1.5 @lg:gap-3">
                    <div className="relative h-1.5 min-w-0 flex-1 rounded-full bg-secondary">
                      <div className="flex h-full w-full overflow-hidden rounded-full">
                        <div
                          className={cn('h-full', styles.effective)}
                          style={{ width: `${row.effectivePercent}%` }}
                        />
                        <div
                          className={cn('h-full', styles.pending)}
                          style={{ width: `${row.pendingPercent}%` }}
                        />
                      </div>
                      <span
                        aria-hidden="true"
                        className="absolute top-1/2 h-2.5 w-0.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-foreground/75"
                        style={{ left: DAY_MARKER_LEFT }}
                      />
                    </div>
                    <span className="numeric shrink-0 text-[10px] text-muted-foreground @lg:hidden">
                      <span className="font-semibold text-foreground">
                        {row.consumed}
                      </span>{' '}
                      / {row.limit}
                    </span>
                    <span className="numeric hidden w-48 shrink-0 truncate text-right text-[11px] font-medium text-foreground @lg:block">
                      {row.decision}
                      <span className="font-normal text-muted-foreground">
                        {' '}
                        · {row.dailyAllowance}
                      </span>
                    </span>
                  </div>
                </div>
              )
            })}
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="grid min-w-0 grid-cols-1 gap-2 @lg:grid-cols-[1.3fr_1fr] @lg:items-start @lg:gap-3">
      <div className="min-w-0 rounded-2xl border border-border bg-card p-3 shadow-sm @lg:p-3.5">
        <div className="flex min-w-0 items-center justify-between gap-2">
          <span className="truncate text-[11px] font-medium text-muted-foreground">
            Livre para gastar hoje
          </span>
          <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-border bg-secondary/60 px-2 py-0.5 text-[10px] font-medium text-foreground">
            <LayoutDashboard
              className="h-3 w-3 text-primary"
              aria-hidden="true"
            />
            Painel
          </span>
        </div>
        <p className="numeric truncate text-xl font-semibold tracking-tight text-state-income">
          R$ 2.420,00
        </p>

        <div className="mt-2 border-t border-border pt-2">
          <p className="hidden text-[10px] font-medium text-muted-foreground @lg:block">
            Orçamentos que pedem atenção
          </p>
          <ul className="space-y-2 @lg:mt-1.5">
            {DASHBOARD_ALERTS.map((alert) => {
              const styles = PACING_STYLES[alert.status]
              const StatusIcon = styles.icon
              const CategoryIcon = alert.icon

              return (
                <li
                  key={alert.id}
                  className={cn(
                    'min-w-0',
                    alert.desktopOnly && 'hidden @lg:block'
                  )}
                >
                  <div className="flex min-w-0 items-center gap-1.5">
                    <span
                      className={cn(
                        'flex h-5 w-5 shrink-0 items-center justify-center rounded-md text-foreground',
                        alert.swatchClassName
                      )}
                    >
                      <CategoryIcon className="h-3 w-3" aria-hidden="true" />
                    </span>
                    <span className="min-w-0 flex-1 truncate text-[11px] font-medium text-foreground">
                      {alert.parentLabel ? `${alert.parentLabel} › ` : null}
                      {alert.label}
                    </span>
                    <span className={cn(BADGE_BASE, styles.badge)}>
                      <StatusIcon className="h-3 w-3" aria-hidden="true" />
                      {alert.statusLabel}
                    </span>
                  </div>
                  <div className="mt-1 flex min-w-0 items-center gap-2">
                    <div className="relative h-1.5 min-w-0 flex-1 rounded-full bg-secondary">
                      <div className="flex h-full w-full overflow-hidden rounded-full">
                        <div
                          className={cn('h-full', styles.effective)}
                          style={{ width: `${alert.effectivePercent}%` }}
                        />
                        <div
                          className={cn('h-full', styles.pending)}
                          style={{ width: `${alert.pendingPercent}%` }}
                        />
                      </div>
                      <span
                        aria-hidden="true"
                        className="absolute top-1/2 h-2.5 w-0.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-foreground/75"
                        style={{ left: DAY_MARKER_LEFT }}
                      />
                    </div>
                    <span className="numeric shrink-0 text-[10px] text-muted-foreground">
                      <span className="font-semibold text-foreground">
                        {alert.consumed}
                      </span>{' '}
                      / {alert.limit}
                    </span>
                  </div>
                </li>
              )
            })}
          </ul>
        </div>

        <div className="mt-2 flex min-w-0 items-center justify-between gap-2 border-t border-border pt-1.5 text-[11px] font-medium text-primary">
          <span className="truncate">Ver orçamentos</span>
          <ArrowRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        </div>
      </div>

      <div className="min-w-0 rounded-2xl border border-border bg-card p-3 shadow-sm @lg:p-3.5">
        <div className="flex min-w-0 items-center gap-2">
          <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-primary/15 text-primary">
            <Copy className="h-3.5 w-3.5" aria-hidden="true" />
          </span>
          <span className="min-w-0 truncate text-xs font-semibold text-foreground">
            Copiar orçamentos
          </span>
          <span className="numeric ml-auto shrink-0 truncate text-[10px] text-muted-foreground @lg:hidden">
            Dez → Jan
          </span>
        </div>

        <p className="mt-2 hidden text-[11px] leading-snug text-muted-foreground @lg:block">
          De <span className="font-medium text-foreground">Dezembro 2026</span>{' '}
          para{' '}
          <span className="font-semibold text-foreground">Janeiro 2027</span>.
        </p>

        <p className="numeric mt-1 pl-8 text-[11px] text-muted-foreground @lg:hidden">
          <span className="font-semibold text-state-income">8</span> copiados ·{' '}
          <span className="font-semibold text-foreground">1</span> já existente
        </p>

        <div className="mt-2.5 hidden min-w-0 grid-cols-2 gap-2 @lg:grid">
          <div className="min-w-0 rounded-xl border border-border bg-secondary/40 p-2">
            <p className="truncate text-[10px] text-muted-foreground">
              Copiados
            </p>
            <p className="numeric mt-0.5 text-base font-semibold text-state-income">
              8
            </p>
          </div>
          <div className="min-w-0 rounded-xl border border-border bg-secondary/40 p-2">
            <p className="truncate text-[10px] text-muted-foreground">
              Já existentes
            </p>
            <p className="numeric mt-0.5 text-base font-semibold text-foreground">
              1
            </p>
          </div>
          <div className="min-w-0 rounded-xl border border-border bg-secondary/40 p-2">
            <p className="truncate text-[10px] text-muted-foreground">
              Arquivadas
            </p>
            <p className="numeric mt-0.5 text-base font-semibold text-foreground">
              0
            </p>
          </div>
          <div className="min-w-0 rounded-xl border border-border bg-secondary/40 p-2">
            <p className="truncate text-[10px] text-muted-foreground">
              Conflitos
            </p>
            <p className="numeric mt-0.5 text-base font-semibold text-foreground">
              0
            </p>
          </div>
        </div>
      </div>
    </div>
  )
}
