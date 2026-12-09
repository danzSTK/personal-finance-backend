import {
  ArrowDownLeft,
  ArrowUpRight,
  Check,
  CreditCard,
  Landmark,
  Wallet,
  WalletCards,
} from 'lucide-react'
import type { AccountsIllustrationKind } from '../../types/notifications.types'

interface AccountsChangelogSceneProps {
  kind: AccountsIllustrationKind
}

export const AccountsChangelogScene = ({
  kind,
}: AccountsChangelogSceneProps) => {
  if (kind === 'account-templates-catalog') {
    return (
      <div className="min-w-0 rounded-2xl border border-border bg-card p-3 shadow-sm @lg:p-4">
        <div className="flex flex-wrap items-center justify-between gap-1.5 border-b border-border pb-2.5">
          <span className="text-xs font-semibold text-foreground">
            Templates de contas
          </span>
          <span className="text-[11px] text-muted-foreground">
            Identidade visual pronta
          </span>
        </div>

        <div className="mt-3 grid grid-cols-2 gap-2 @lg:gap-2.5">
          <div className="flex min-w-0 items-center justify-between gap-1.5 rounded-xl border border-primary/40 bg-primary/10 px-2 py-2 @lg:px-3 @lg:py-2.5">
            <span className="inline-flex min-w-0 items-center gap-1.5 @lg:gap-2">
              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-primary/20 text-primary @lg:h-7 @lg:w-7">
                <Landmark className="h-3.5 w-3.5" aria-hidden="true" />
              </span>
              <span className="truncate text-[11px] font-semibold text-foreground @lg:text-xs">
                Banco Digital
              </span>
            </span>
            <Check
              className="h-3.5 w-3.5 shrink-0 text-primary"
              aria-hidden="true"
            />
          </div>

          <div className="flex min-w-0 items-center gap-1.5 rounded-xl border border-border bg-secondary/60 px-2 py-2 @lg:gap-2 @lg:px-3 @lg:py-2.5">
            <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-state-info/15 text-state-info @lg:h-7 @lg:w-7">
              <CreditCard className="h-3.5 w-3.5" aria-hidden="true" />
            </span>
            <span className="truncate text-[11px] font-medium text-foreground @lg:text-xs">
              Conta Corrente
            </span>
          </div>

          <div className="flex min-w-0 items-center gap-1.5 rounded-xl border border-border bg-secondary/60 px-2 py-2 @lg:gap-2 @lg:px-3 @lg:py-2.5">
            <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-state-income/15 text-state-income @lg:h-7 @lg:w-7">
              <Wallet className="h-3.5 w-3.5" aria-hidden="true" />
            </span>
            <span className="truncate text-[11px] font-medium text-foreground @lg:text-xs">
              Carteira
            </span>
          </div>

          <div className="flex min-w-0 items-center gap-1.5 rounded-xl border border-border bg-secondary/60 px-2 py-2 @lg:gap-2 @lg:px-3 @lg:py-2.5">
            <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-state-warning/15 text-state-warning @lg:h-7 @lg:w-7">
              <WalletCards className="h-3.5 w-3.5" aria-hidden="true" />
            </span>
            <span className="truncate text-[11px] font-medium text-foreground @lg:text-xs">
              Reserva
            </span>
          </div>
        </div>
      </div>
    )
  }

  if (kind === 'account-templates-overview') {
    return (
      <div className="grid min-w-0 grid-cols-1 gap-3 @lg:grid-cols-2">
        <div className="min-w-0 rounded-2xl border border-primary/35 bg-card p-3.5 shadow-sm">
          <div className="flex items-center justify-between gap-2">
            <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-primary/15 text-primary">
              <Landmark className="h-4 w-4" aria-hidden="true" />
            </span>
            <span className="rounded-full bg-state-income/15 px-2 py-0.5 text-[10px] font-medium text-state-income">
              Ativa
            </span>
          </div>
          <p className="mt-3 truncate text-xs font-semibold text-foreground">
            Conta Principal
          </p>
          <p className="numeric mt-0.5 text-base font-semibold text-foreground">
            R$ 4.820,00
          </p>
          <div className="mt-2.5 flex items-center justify-between gap-2 border-t border-border pt-2 text-[11px]">
            <span className="numeric inline-flex items-center gap-0.5 text-state-income">
              <ArrowDownLeft className="h-3 w-3" aria-hidden="true" />
              +6.200
            </span>
            <span className="numeric inline-flex items-center gap-0.5 text-state-expense">
              <ArrowUpRight className="h-3 w-3" aria-hidden="true" />
              -1.380
            </span>
          </div>
        </div>

        <div className="min-w-0 rounded-2xl border border-border bg-card p-3.5 shadow-sm">
          <div className="flex items-center justify-between gap-2">
            <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-state-info/15 text-state-info">
              <WalletCards className="h-4 w-4" aria-hidden="true" />
            </span>
            <span className="numeric rounded-full bg-secondary px-2 py-0.5 text-[10px] font-medium text-muted-foreground">
              Dez 2026
            </span>
          </div>
          <p className="mt-3 truncate text-xs font-semibold text-foreground">
            Reserva Mensal
          </p>
          <p className="numeric mt-0.5 text-base font-semibold text-foreground">
            R$ 1.250,00
          </p>
          <div className="mt-2.5 flex items-center justify-between gap-2 border-t border-border pt-2 text-[11px] text-muted-foreground">
            <span className="truncate">Saldo do período</span>
            <span className="numeric shrink-0 font-medium text-state-income">
              +12%
            </span>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="min-w-0 rounded-2xl border border-border bg-card p-3 shadow-sm @lg:p-4">
      <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-2 border-b border-border pb-2 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
        <span>Lançamento</span>
        <span>Valor</span>
      </div>

      <div className="divide-y divide-border text-xs">
        <div className="flex items-center justify-between gap-3 py-2.5">
          <div className="min-w-0">
            <p className="truncate font-medium text-foreground">
              Salário mensal
            </p>
            <p className="truncate text-[11px] text-muted-foreground">
              Conta Principal • Confirmado
            </p>
          </div>
          <span className="numeric shrink-0 font-semibold text-state-income">
            + R$ 5.400,00
          </span>
        </div>

        <div className="flex items-center justify-between gap-3 py-2.5">
          <div className="min-w-0">
            <p className="truncate font-medium text-foreground">
              Supermercado Bom Preço
            </p>
            <p className="truncate text-[11px] text-muted-foreground">
              Conta Principal • NFC-e vinculada
            </p>
          </div>
          <span className="numeric shrink-0 font-semibold text-state-expense">
            - R$ 148,90
          </span>
        </div>
      </div>

      <div className="mt-2 flex items-center justify-between gap-2 border-t border-border pt-2.5 text-[11px] text-muted-foreground">
        <span className="numeric">1–10 de 42</span>
        <div className="flex items-center gap-1">
          <span className="numeric flex h-5 w-5 items-center justify-center rounded-md bg-primary text-[10px] font-semibold text-primary-foreground">
            1
          </span>
          <span className="numeric flex h-5 w-5 items-center justify-center rounded-md bg-secondary text-[10px] text-foreground">
            2
          </span>
          <span className="numeric flex h-5 w-5 items-center justify-center rounded-md bg-secondary text-[10px] text-foreground">
            3
          </span>
        </div>
      </div>
    </div>
  )
}
