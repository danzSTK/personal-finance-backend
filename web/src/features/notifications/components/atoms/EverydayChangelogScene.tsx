import {
  BriefcaseBusiness,
  CalendarDays,
  CheckCircle2,
  ChevronRight,
  CircleEllipsis,
  Clock3,
  Eye,
  Home,
  Plus,
  QrCode,
  ReceiptText,
  ShoppingCart,
  Tags,
  Target,
  Utensils,
  WalletCards,
} from 'lucide-react'
import { cn } from '@/shared/lib/utils'
import type { EverydayIllustrationKind } from '../../types/notifications.types'

interface EverydayChangelogSceneProps {
  kind: EverydayIllustrationKind
}

// Day totals follow getTransactionDayTotal (income − expense, any status).
// Swatches mirror CategoryVisualBadge (solid account color, foreground glyph);
// Delivery inherits Alimentação.
const DAY_GROUPS = [
  {
    id: 'today',
    label: '09/12/2026',
    total: '- R$ 234,90',
    tone: 'expense',
    transactions: [
      {
        id: 'market',
        description: 'Supermercado Bom Preço',
        subtitle: 'Mercado | Nubank',
        amount: '− R$ 148,90',
        tone: 'expense',
        status: 'effective',
        icon: ShoppingCart,
        iconClassName: 'bg-account-lime text-foreground',
      },
      {
        id: 'delivery',
        description: 'Pedido de delivery',
        subtitle: 'Delivery | Nubank',
        amount: '− R$ 86,00',
        tone: 'expense',
        status: 'pending',
        icon: Utensils,
        iconClassName: 'bg-account-orange text-foreground',
      },
    ],
  },
  {
    id: 'yesterday',
    label: '08/12/2026',
    total: '+ R$ 5.250,00',
    tone: 'income',
    transactions: [
      {
        id: 'salary',
        description: 'Salário dezembro',
        subtitle: 'Salário | Itaú',
        amount: '+ R$ 5.250,00',
        tone: 'income',
        status: 'effective',
        icon: BriefcaseBusiness,
        iconClassName: 'bg-account-emerald text-foreground',
      },
    ],
  },
] as const

const TONE_TEXT_CLASSNAME = {
  income: 'text-state-income',
  expense: 'text-state-expense',
} as const

const MORE_MENU_ITEMS = [
  {
    id: 'accounts',
    label: 'Contas',
    icon: WalletCards,
  },
  {
    id: 'fiscal-notes',
    label: 'Notas fiscais',
    icon: QrCode,
  },
  {
    id: 'categories',
    label: 'Categorias',
    icon: Tags,
  },
  {
    id: 'privacy',
    label: 'Ocultar valores',
    icon: Eye,
  },
] as const

export const EverydayChangelogScene = ({
  kind,
}: EverydayChangelogSceneProps) => {
  if (kind === 'everyday-daily-total') {
    return (
      <div className="min-w-0 rounded-2xl border border-border bg-card p-3 shadow-sm @lg:p-4">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-2">
          <span className="inline-flex min-w-0 items-center gap-2 text-xs font-semibold text-foreground @lg:text-sm">
            <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-primary/15 text-primary">
              <ReceiptText className="h-3.5 w-3.5" aria-hidden="true" />
            </span>
            <span className="truncate">Transações</span>
          </span>
          <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-primary/30 bg-primary/10 px-2 py-0.5 text-[10px] font-medium text-primary">
            <CalendarDays className="h-3 w-3" aria-hidden="true" />
            Total líquido por dia
          </span>
        </div>

        <div className="mt-1.5 space-y-1.5">
          {DAY_GROUPS.map((group) => (
            <div key={group.id} className="min-w-0">
              <div className="flex min-w-0 items-center gap-2 py-1">
                <span className="h-px flex-1 bg-border" />
                <span className="inline-flex shrink-0 items-center gap-1.5 text-[11px]">
                  <span className="numeric font-medium tracking-wide text-muted-foreground">
                    {group.label}
                  </span>
                  <span className="text-muted-foreground/60">·</span>
                  <span
                    className={cn(
                      'numeric font-semibold',
                      TONE_TEXT_CLASSNAME[group.tone]
                    )}
                  >
                    {group.total}
                  </span>
                </span>
                <span className="h-px flex-1 bg-border" />
              </div>

              {group.transactions.map((transaction) => {
                const Icon = transaction.icon
                const StatusIcon =
                  transaction.status === 'effective' ? CheckCircle2 : Clock3

                return (
                  <div
                    key={transaction.id}
                    className="flex min-w-0 items-center gap-2.5 border-b border-border py-1.5 last:border-b-0"
                  >
                    <span
                      className={cn(
                        'flex h-7 w-7 shrink-0 items-center justify-center rounded-lg',
                        transaction.iconClassName
                      )}
                    >
                      <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[11px] font-semibold text-foreground">
                        {transaction.description}
                      </span>
                      <span className="hidden truncate text-[10px] text-muted-foreground @lg:block">
                        {transaction.subtitle}
                      </span>
                    </span>
                    <span className="flex shrink-0 items-center gap-1.5">
                      <span
                        className={cn(
                          'numeric whitespace-nowrap text-[11px] font-semibold',
                          TONE_TEXT_CLASSNAME[transaction.tone]
                        )}
                      >
                        {transaction.amount}
                      </span>
                      <span
                        className={cn(
                          'flex h-4 w-4 items-center justify-center rounded-full',
                          transaction.status === 'effective'
                            ? 'bg-state-income/10 text-state-income'
                            : 'bg-state-info/10 text-state-info'
                        )}
                      >
                        <StatusIcon className="h-3 w-3" aria-hidden="true" />
                      </span>
                    </span>
                  </div>
                )
              })}
            </div>
          ))}
        </div>
      </div>
    )
  }

  return (
    <div className="grid min-w-0 grid-cols-1 items-center gap-2 @lg:grid-cols-[minmax(0,17rem)_minmax(0,1fr)] @lg:gap-3">
      <div className="mx-auto w-full max-w-[20rem] rounded-[1.75rem] border border-border bg-app-elevated p-1 shadow-sm @lg:max-w-none">
        <div className="overflow-hidden rounded-[1.5rem] border border-border bg-app-surface">
          <div className="mx-auto mt-1.5 h-1.5 w-14 rounded-full bg-border" />

          <div className="px-3 pt-2 pb-3">
            <div className="flex min-w-0 items-center justify-between gap-2">
              <span className="truncate text-xs font-semibold text-foreground">
                Orçamentos
              </span>
              <span className="shrink-0 text-[10px] text-muted-foreground">
                Dezembro 2026
              </span>
            </div>
            <div className="mt-1.5 rounded-xl border border-border bg-card px-2.5 py-2">
              <div className="flex min-w-0 items-baseline justify-between gap-2">
                <span className="truncate text-[10px] text-muted-foreground">
                  Livre para gastar hoje
                </span>
                <span className="numeric shrink-0 text-[10px] text-muted-foreground">
                  Dia 9 de 31
                </span>
              </div>
              <p className="numeric mt-0.5 text-sm font-semibold text-state-income">
                R$ 2.420,00
              </p>
              <div className="mt-1 h-1 overflow-hidden rounded-full bg-secondary">
                <div
                  className="h-full rounded-full bg-primary/70"
                  style={{ width: '29%' }}
                />
              </div>
            </div>
          </div>

          <div className="grid grid-cols-5 items-end border-t border-border bg-card/95 px-0.5 pt-2 pb-2">
            <span className="flex min-w-0 flex-col items-center gap-1 rounded-xl py-1.5 text-[9px] leading-none font-medium tracking-tight whitespace-nowrap text-muted-foreground">
              <Home className="h-4 w-4" aria-hidden="true" />
              Principal
            </span>
            <span className="flex min-w-0 flex-col items-center gap-1 rounded-xl py-1.5 text-[9px] leading-none font-medium tracking-tight whitespace-nowrap text-muted-foreground">
              <ReceiptText className="h-4 w-4" aria-hidden="true" />
              Transações
            </span>
            <span className="mx-auto -mt-5 flex h-10 w-10 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-lg shadow-primary/25">
              <Plus className="h-5 w-5" aria-hidden="true" />
            </span>
            <span className="relative flex min-w-0 flex-col items-center gap-1 rounded-xl bg-primary/15 py-1.5 text-[9px] leading-none font-semibold tracking-tight whitespace-nowrap text-primary ring-1 ring-primary/30">
              <span className="absolute -top-2 left-1/2 -translate-x-1/2 rounded-full bg-primary px-1 text-[7px] leading-3 font-semibold tracking-normal text-primary-foreground">
                Novo
              </span>
              <Target className="h-4 w-4" aria-hidden="true" />
              Orçamentos
            </span>
            <span className="flex min-w-0 flex-col items-center gap-1 rounded-xl py-1.5 text-[9px] leading-none font-medium tracking-tight whitespace-nowrap text-muted-foreground">
              <CircleEllipsis className="h-4 w-4" aria-hidden="true" />
              Mais
            </span>
          </div>
        </div>
      </div>

      <div className="mx-auto flex w-full max-w-[20rem] min-w-0 items-center gap-2 rounded-xl border border-border bg-card px-2.5 py-2 shadow-sm @lg:hidden">
        <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-secondary text-muted-foreground">
          <CircleEllipsis className="h-3.5 w-3.5" aria-hidden="true" />
        </span>
        <span className="min-w-0 flex-1 truncate text-[11px] text-muted-foreground">
          <span className="font-medium text-foreground">Mais:</span> Contas ·
          Notas fiscais · Categorias
        </span>
        <ChevronRight
          className="h-3.5 w-3.5 shrink-0 text-muted-foreground"
          aria-hidden="true"
        />
      </div>

      <div className="hidden min-w-0 rounded-2xl border border-border bg-card p-2.5 shadow-sm @lg:block">
        <div className="mx-auto h-1 w-10 rounded-full bg-border" />
        <p className="mt-1.5 px-0.5 text-xs font-semibold text-foreground">
          Mais
        </p>
        <div className="mt-1.5 overflow-hidden rounded-xl border border-border bg-app-surface">
          {MORE_MENU_ITEMS.map((item) => {
            const Icon = item.icon

            return (
              <div
                key={item.id}
                className="flex min-w-0 items-center gap-2 border-b border-border px-2 py-1.5 last:border-b-0"
              >
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-secondary text-foreground">
                  <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                </span>
                <span className="min-w-0 flex-1 truncate text-[11px] font-medium text-foreground">
                  {item.label}
                </span>
                <ChevronRight
                  className="h-3 w-3 shrink-0 text-muted-foreground"
                  aria-hidden="true"
                />
              </div>
            )
          })}
        </div>
      </div>
    </div>
  )
}
