import {
  Bell,
  CheckCheck,
  Laptop,
  LayoutDashboard,
  ReceiptText,
  Search,
  Smartphone,
  Sparkles,
  WalletCards,
} from 'lucide-react'
import type { NotificationsIllustrationKind } from '../../types/notifications.types'

interface NotificationsChangelogSceneProps {
  kind: NotificationsIllustrationKind
}

export const NotificationsChangelogScene = ({
  kind,
}: NotificationsChangelogSceneProps) => {
  if (kind === 'notifications-bell-popover') {
    return (
      <div className="grid min-w-0 grid-cols-1 gap-3 @lg:grid-cols-[136px_minmax(0,1fr)] @lg:items-stretch">
        <div className="hidden flex-col justify-between rounded-2xl border border-border bg-card p-2.5 @lg:flex">
          <div className="space-y-1">
            <div className="flex items-center gap-2 rounded-lg px-2 py-1.5 text-[11px] text-muted-foreground">
              <LayoutDashboard className="h-3.5 w-3.5" aria-hidden="true" />
              Painel
            </div>
            <div className="flex items-center gap-2 rounded-lg px-2 py-1.5 text-[11px] text-muted-foreground">
              <WalletCards className="h-3.5 w-3.5" aria-hidden="true" />
              Contas
            </div>
            <div className="flex items-center gap-2 rounded-lg px-2 py-1.5 text-[11px] text-muted-foreground">
              <ReceiptText className="h-3.5 w-3.5" aria-hidden="true" />
              Transações
            </div>
          </div>

          <div className="flex items-center justify-between rounded-xl border border-primary/40 bg-primary/15 px-2.5 py-2 text-[11px] font-medium text-foreground">
            <span className="inline-flex items-center gap-1.5 truncate">
              <Bell className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
              Avisos
            </span>
            <span className="numeric flex h-4 min-w-4 items-center justify-center rounded-full bg-primary px-1 text-[10px] font-semibold text-primary-foreground">
              1
            </span>
          </div>
        </div>

        <div className="min-w-0 rounded-2xl border border-border bg-card p-3 shadow-sm @lg:p-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-2.5">
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-foreground">
              <Bell
                className="h-3.5 w-3.5 shrink-0 text-primary"
                aria-hidden="true"
              />
              Notificações
            </span>
            <span className="numeric rounded-full bg-primary/15 px-2 py-0.5 text-[10px] font-semibold text-primary">
              1 não lida
            </span>
          </div>

          <div className="mt-2.5 space-y-2">
            <div className="min-w-0 rounded-xl border border-primary/30 bg-primary/10 px-3 py-2">
              <div className="flex items-center justify-between gap-2">
                <span className="min-w-0 truncate text-xs font-semibold text-foreground">
                  v0.3.0 • Leitor de NFC-e
                </span>
                <span className="shrink-0 rounded-full bg-primary px-1.5 py-0.5 text-[10px] font-semibold text-primary-foreground">
                  Novo
                </span>
              </div>
              <p className="mt-0.5 truncate text-[11px] text-muted-foreground">
                Importe QR Code e lista de compras
              </p>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-secondary px-3 py-2 text-[11px]">
              <span className="text-muted-foreground">
                Ver histórico completo
              </span>
              <span className="shrink-0 font-medium text-foreground">
                Ver todas →
              </span>
            </div>
          </div>
        </div>
      </div>
    )
  }

  if (kind === 'notifications-timeline') {
    return (
      <div className="min-w-0 rounded-2xl border border-border bg-card p-3 shadow-sm @lg:p-4">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-2.5">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="rounded-full bg-primary px-2.5 py-0.5 text-[10px] font-semibold text-primary-foreground">
              Todas
            </span>
            <span className="rounded-full border border-border bg-secondary px-2 py-0.5 text-[10px] font-medium text-muted-foreground">
              Novidades
            </span>
            <span className="rounded-full border border-border bg-secondary px-2 py-0.5 text-[10px] font-medium text-muted-foreground">
              Melhorias
            </span>
          </div>
          <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-lg border border-border bg-secondary text-muted-foreground">
            <Search className="h-3 w-3" aria-hidden="true" />
          </span>
        </div>

        <div className="mt-3 space-y-2">
          <div className="min-w-0 rounded-xl border border-primary/30 bg-secondary/60 px-3 py-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="numeric inline-flex items-center gap-1 text-[11px] font-semibold text-primary">
                <Sparkles className="h-3 w-3" aria-hidden="true" />
                v0.3.0
              </span>
              <span className="rounded-full bg-primary/15 px-2 py-0.5 text-[10px] font-semibold text-primary">
                Novo
              </span>
            </div>
            <p className="mt-1 truncate text-xs font-semibold text-foreground">
              Leitor de Notas Fiscais e Central de Notificações
            </p>
          </div>

          <div className="min-w-0 rounded-xl border border-border bg-secondary/40 px-3 py-2">
            <div className="flex items-center justify-between gap-2">
              <span className="numeric text-[11px] font-medium text-muted-foreground">
                v0.2.0
              </span>
              <span className="text-[10px] text-muted-foreground">
                26 nov 2026
              </span>
            </div>
            <p className="mt-0.5 truncate text-xs text-muted-foreground">
              Templates visuais de contas e comprovantes
            </p>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="min-w-0 rounded-2xl border border-border bg-card p-3 shadow-sm @lg:p-4">
      <div className="grid grid-cols-2 gap-2.5 @lg:gap-3">
        <div className="flex min-w-0 flex-col items-center rounded-xl border border-border bg-secondary/60 p-2.5 text-center @lg:p-3">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-primary/15 text-primary">
            <Laptop className="h-4 w-4" aria-hidden="true" />
          </span>
          <span className="mt-2 text-xs font-semibold text-foreground">
            Desktop
          </span>
          <span className="mt-1 inline-flex items-center gap-1 text-[11px] text-state-income">
            <CheckCheck className="h-3 w-3 shrink-0" aria-hidden="true" />
            Lido agora
          </span>
        </div>

        <div className="flex min-w-0 flex-col items-center rounded-xl border border-border bg-secondary/60 p-2.5 text-center @lg:p-3">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-state-info/15 text-state-info">
            <Smartphone className="h-4 w-4" aria-hidden="true" />
          </span>
          <span className="mt-2 text-xs font-semibold text-foreground">
            Celular
          </span>
          <span className="mt-1 inline-flex items-center gap-1 text-[11px] text-state-income">
            <CheckCheck className="h-3 w-3 shrink-0" aria-hidden="true" />
            Tudo em dia
          </span>
        </div>
      </div>

      <div className="mt-3 flex flex-wrap items-center justify-center gap-1.5 rounded-xl border border-state-income/30 bg-state-income/10 px-3 py-2 text-center text-[11px] font-medium text-state-income @lg:text-xs">
        <CheckCheck className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        <span>Status de leitura salvo na sua conta</span>
      </div>
    </div>
  )
}
