import { Fragment } from 'react'
import {
  AlertOctagon,
  ArrowDownLeft,
  ArrowRight,
  ArrowUpRight,
  Eye,
  EyeOff,
  Gamepad2,
  MonitorSmartphone,
} from 'lucide-react'
import { cn } from '@/shared/lib/utils'
import type { MoneyPrivacyIllustrationKind } from '../../types/notifications.types'

interface MoneyPrivacyChangelogSceneProps {
  kind: MoneyPrivacyIllustrationKind
}

// Saldo atual = Saldo disponível (R$ 6.480,00) + Reserva (R$ 12.500,00).
// The budget alert mirrors the Lazer row of the Budgets scenes (115%).
const PRIVACY_TOGGLE_CARDS = [
  {
    id: 'before',
    label: 'Antes',
    isHidden: false,
    balance: 'R$ 18.980,00',
    income: '+ R$ 6.200,00',
    expense: '- R$ 1.380,00',
    budget: 'R$ 460,00 / R$ 400,00',
  },
  {
    id: 'after',
    label: 'Depois',
    isHidden: true,
    balance: 'R$ ****',
    income: '+ R$ ****',
    expense: '- R$ ****',
    budget: 'R$ **** / R$ ****',
  },
] as const

const PRIVACY_LEVEL_OPTIONS = [
  {
    id: 'all',
    title: 'Todos os valores monetários',
    description: 'Saldos, totais e lançamentos.',
    isSelected: true,
  },
  {
    id: 'balances',
    title: 'Apenas saldos e totais',
    description: 'Mantém transações e orçamentos visíveis.',
    isSelected: false,
  },
] as const

export const MoneyPrivacyChangelogScene = ({
  kind,
}: MoneyPrivacyChangelogSceneProps) => {
  if (kind === 'money-privacy-toggle') {
    return (
      <div className="grid min-w-0 grid-cols-1 items-center gap-1.5 @lg:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] @lg:gap-2.5">
        <div className="flex min-w-0 items-center gap-2 rounded-xl border border-border bg-card px-2.5 py-2 shadow-sm @lg:hidden">
          <span className="shrink-0 rounded-full bg-secondary px-2 py-0.5 text-[10px] font-medium text-muted-foreground">
            Antes
          </span>
          <span className="min-w-0 flex-1 truncate text-[11px] text-muted-foreground">
            Saldo atual em contas
          </span>
          <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-muted-foreground">
            <Eye className="h-3.5 w-3.5" aria-hidden="true" />
          </span>
          <span className="numeric shrink-0 text-xs font-semibold text-foreground">
            R$ 18.980,00
          </span>
        </div>

        {PRIVACY_TOGGLE_CARDS.map((card, index) => (
          <Fragment key={card.id}>
            {index === 1 ? (
              <span className="mx-auto flex h-6 w-6 items-center justify-center rounded-full border border-primary/30 bg-primary/10 text-primary @lg:h-8 @lg:w-8">
                <ArrowRight
                  className="h-3.5 w-3.5 rotate-90 @lg:rotate-0"
                  aria-hidden="true"
                />
              </span>
            ) : null}

            <div
              className={cn(
                'relative min-w-0 rounded-2xl border bg-card p-3 shadow-sm @lg:p-3.5',
                card.isHidden
                  ? 'border-primary/30 shadow-primary/10'
                  : 'hidden border-border @lg:block'
              )}
            >
              <span
                className={cn(
                  'absolute top-2.5 left-2.5 rounded-full px-2 py-0.5 text-[10px] font-medium',
                  card.isHidden
                    ? 'bg-primary/15 text-primary'
                    : 'bg-secondary text-muted-foreground'
                )}
              >
                {card.label}
              </span>

              <p className="truncate px-12 text-center text-[11px] font-medium text-muted-foreground @lg:px-0 @lg:pt-5">
                Saldo atual em contas
              </p>
              <div className="mt-1.5 flex min-w-0 items-center justify-center gap-1.5">
                <span
                  className={cn(
                    'flex h-7 w-7 shrink-0 items-center justify-center rounded-full',
                    card.isHidden
                      ? 'bg-primary/15 text-primary ring-2 ring-primary/25'
                      : 'text-muted-foreground'
                  )}
                >
                  {card.isHidden ? (
                    <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
                  ) : (
                    <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                </span>
                <span className="numeric truncate text-lg font-semibold tracking-tight text-foreground @lg:text-xl">
                  {card.balance}
                </span>
              </div>

              <div className="mt-2.5 grid grid-cols-2 gap-2">
                <div className="flex min-w-0 items-center gap-2 @lg:flex-col @lg:gap-1 @lg:text-center">
                  <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-state-income/15 text-state-income">
                    <ArrowDownLeft
                      className="h-3.5 w-3.5 rotate-180"
                      aria-hidden="true"
                    />
                  </span>
                  <span className="min-w-0">
                    <span className="block text-[10px] font-medium text-muted-foreground">
                      Receitas
                    </span>
                    <span className="numeric block truncate text-xs font-semibold text-state-income">
                      {card.income}
                    </span>
                  </span>
                </div>
                <div className="flex min-w-0 items-center gap-2 @lg:flex-col @lg:gap-1 @lg:text-center">
                  <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-state-expense/15 text-state-expense">
                    <ArrowUpRight
                      className="h-3.5 w-3.5 rotate-180"
                      aria-hidden="true"
                    />
                  </span>
                  <span className="min-w-0">
                    <span className="block text-[10px] font-medium text-muted-foreground">
                      Despesas
                    </span>
                    <span className="numeric block truncate text-xs font-semibold text-state-expense">
                      {card.expense}
                    </span>
                  </span>
                </div>
              </div>

              <div className="mt-2.5 border-t border-border pt-2">
                <div className="flex min-w-0 items-center justify-between gap-2 text-[10px]">
                  <span className="inline-flex min-w-0 items-center gap-1.5 font-medium text-foreground">
                    <span className="flex h-4 w-4 shrink-0 items-center justify-center rounded-md bg-account-violet text-foreground">
                      <Gamepad2 className="h-2.5 w-2.5" aria-hidden="true" />
                    </span>
                    <span className="truncate">Lazer</span>
                  </span>
                  <span className="numeric shrink-0 text-muted-foreground">
                    {card.budget}
                  </span>
                </div>
                <div className="mt-1.5 flex min-w-0 items-center gap-1.5">
                  <div className="relative h-1.5 min-w-0 flex-1 overflow-hidden rounded-full bg-secondary">
                    <div className="h-full w-full rounded-full bg-state-expense" />
                    <span
                      className="absolute inset-y-0 w-0.5 bg-foreground/60"
                      style={{ left: '29%' }}
                    />
                  </div>
                  <span className="numeric inline-flex shrink-0 items-center gap-0.5 text-[10px] font-semibold text-state-expense">
                    <AlertOctagon className="h-3 w-3" aria-hidden="true" />
                    115%
                  </span>
                </div>
              </div>
            </div>
          </Fragment>
        ))}
      </div>
    )
  }

  return (
    <div className="min-w-0 rounded-2xl border border-border bg-card p-3 shadow-sm @lg:p-4">
      <div className="flex min-w-0 items-center justify-between gap-2">
        <span className="inline-flex min-w-0 items-center gap-1.5 text-xs font-semibold text-foreground @lg:gap-2 @lg:text-sm">
          <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-lg bg-primary/15 text-primary @lg:h-6 @lg:w-6">
            <EyeOff
              className="h-3 w-3 @lg:h-3.5 @lg:w-3.5"
              aria-hidden="true"
            />
          </span>
          <span className="truncate">Privacidade de valores</span>
        </span>
        <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-border bg-secondary px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground @lg:px-2">
          <MonitorSmartphone className="h-3 w-3" aria-hidden="true" />
          <span className="@lg:hidden">Neste dispositivo</span>
          <span className="hidden @lg:inline">Somente neste dispositivo</span>
        </span>
      </div>

      <div className="mt-2 flex items-center justify-between gap-3 rounded-xl border border-border bg-secondary/60 px-3 py-1.5 @lg:mt-2.5 @lg:py-2">
        <div className="min-w-0">
          <p className="truncate text-xs font-medium text-foreground">
            Ocultar valores monetários
          </p>
          <p className="hidden truncate text-[10px] text-muted-foreground @lg:block">
            Substitui valores em reais por R$ **** neste navegador.
          </p>
        </div>
        <span className="flex h-4 w-7 shrink-0 items-center justify-end rounded-full bg-primary p-0.5">
          <span className="h-3 w-3 rounded-full bg-primary-foreground shadow-sm" />
        </span>
      </div>

      <p className="mt-2.5 hidden text-[11px] font-medium text-foreground @lg:block">
        O que ocultar quando ativo
      </p>
      <div className="mt-2 grid grid-cols-2 gap-2 @lg:mt-1.5">
        {PRIVACY_LEVEL_OPTIONS.map((option) => (
          <div
            key={option.id}
            className={cn(
              'flex min-w-0 items-start gap-2 rounded-xl border px-2.5 py-1.5 @lg:py-2',
              option.isSelected
                ? 'border-primary/50 bg-primary/10'
                : 'border-border bg-secondary/60'
            )}
          >
            <span
              className={cn(
                'mt-0.5 flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded-full border',
                option.isSelected ? 'border-primary' : 'border-muted-foreground'
              )}
            >
              {option.isSelected ? (
                <span className="h-1.5 w-1.5 rounded-full bg-primary" />
              ) : null}
            </span>
            <span className="min-w-0">
              <span className="block text-[11px] font-medium leading-tight text-foreground @lg:leading-snug">
                {option.title}
              </span>
              <span className="hidden text-[10px] leading-4 text-muted-foreground @lg:block">
                {option.description}
              </span>
            </span>
          </div>
        ))}
      </div>

      <div className="mt-2 rounded-xl border border-border bg-secondary/60 p-2 @lg:mt-2.5 @lg:p-2.5">
        <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5">
          <span className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
            Pré-visualização
          </span>
          <span className="text-[10px] text-muted-foreground">
            Todos os valores ocultos
          </span>
        </div>
        <div className="mt-1.5 grid grid-cols-2 gap-2 @lg:mt-2">
          <div className="flex min-w-0 flex-col gap-0.5 rounded-lg border border-border bg-card px-2.5 py-1 @lg:flex-row @lg:items-center @lg:justify-between @lg:gap-2">
            <span className="truncate text-[10px] font-medium text-muted-foreground">
              Saldo em contas
            </span>
            <span className="numeric shrink-0 text-xs font-semibold text-foreground">
              R$ ****
            </span>
          </div>
          <div className="flex min-w-0 flex-col gap-0.5 rounded-lg border border-border bg-card px-2.5 py-1 @lg:flex-row @lg:items-center @lg:justify-between @lg:gap-2">
            <span className="truncate text-[10px] font-medium text-muted-foreground">
              Transação de exemplo
            </span>
            <span className="numeric shrink-0 text-xs font-semibold text-state-expense">
              - R$ ****
            </span>
          </div>
        </div>
      </div>
    </div>
  )
}
