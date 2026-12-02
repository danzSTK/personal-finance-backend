import {
  ArrowDownLeft,
  ArrowUpRight,
  Bell,
  Camera,
  Check,
  CheckCheck,
  CheckCircle2,
  CreditCard,
  ImagePlus,
  Keyboard,
  Landmark,
  Laptop,
  LayoutDashboard,
  QrCode,
  ReceiptText,
  Search,
  ShoppingBasket,
  Smartphone,
  Sparkles,
  Store,
  Tags,
  Wallet,
  WalletCards,
} from 'lucide-react'
import { cn } from '@/shared/lib/utils'
import type { ChangelogMediaPreviewKind } from '../../types/notifications.types'

interface ChangelogIllustrationFallbackProps {
  kind?: ChangelogMediaPreviewKind
  alt: string
  className?: string
}

interface StageCanvasProps {
  alt: string
  className?: string
  children: React.ReactNode
}

const StageCanvas = ({ alt, className, children }: StageCanvasProps) => (
  <div
    role="img"
    aria-label={alt}
    className={cn(
      'relative flex h-full min-h-[248px] w-full min-w-0 max-w-full items-center justify-center overflow-hidden bg-app-surface p-3 sm:min-h-[276px] sm:p-6',
      className
    )}
  >
    <div
      aria-hidden="true"
      className="pointer-events-none absolute -top-16 right-8 h-40 w-40 rounded-full bg-primary/12 blur-3xl"
    />
    <div
      aria-hidden="true"
      className="pointer-events-none absolute -bottom-16 left-8 h-36 w-36 rounded-full bg-state-info/10 blur-3xl"
    />
    <div aria-hidden="true" className="relative z-10 w-full min-w-0 max-w-lg">
      {children}
    </div>
  </div>
)

export const ChangelogIllustrationFallback = ({
  kind,
  alt,
  className,
}: ChangelogIllustrationFallbackProps) => {
  if (kind === 'fiscal-notes-capture') {
    return (
      <StageCanvas alt={alt} className={className}>
        <div className="min-w-0 rounded-2xl border border-border bg-card p-3 shadow-sm sm:p-4">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-2.5">
            <span className="inline-flex items-center gap-2 text-xs font-semibold text-foreground">
              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-primary/15 text-primary">
                <QrCode className="h-3.5 w-3.5" aria-hidden="true" />
              </span>
              Leitor de NFC-e
            </span>
            <span className="rounded-full border border-primary/30 bg-primary/10 px-2 py-0.5 text-[10px] font-medium text-primary">
              SEFAZ • Multi-UF
            </span>
          </div>

          <div className="mt-3 grid grid-cols-3 gap-1 rounded-xl bg-secondary p-1 text-[10px] font-medium sm:gap-1.5 sm:text-[11px]">
            <span className="inline-flex min-w-0 items-center justify-center gap-1 rounded-lg bg-card px-1.5 py-1.5 text-foreground shadow-xs sm:px-2">
              <Camera className="h-3 w-3 shrink-0 text-primary" aria-hidden="true" />
              <span className="truncate">Câmera</span>
            </span>
            <span className="inline-flex min-w-0 items-center justify-center gap-1 rounded-lg px-1.5 py-1.5 text-muted-foreground sm:px-2">
              <ImagePlus className="h-3 w-3 shrink-0" aria-hidden="true" />
              <span className="truncate">Foto</span>
            </span>
            <span className="inline-flex min-w-0 items-center justify-center gap-1 rounded-lg px-1.5 py-1.5 text-muted-foreground sm:px-2">
              <Keyboard className="h-3 w-3 shrink-0" aria-hidden="true" />
              <span className="truncate">Chave</span>
            </span>
          </div>

          <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-[1fr_1.15fr] sm:items-center sm:gap-3">
            <div className="relative flex min-w-0 flex-col items-center justify-center rounded-xl border border-primary/30 bg-app-surface px-4 py-4">
              <span
                aria-hidden="true"
                className="absolute top-2.5 left-2.5 h-3 w-3 rounded-tl-md border-t-2 border-l-2 border-primary"
              />
              <span
                aria-hidden="true"
                className="absolute top-2.5 right-2.5 h-3 w-3 rounded-tr-md border-t-2 border-r-2 border-primary"
              />
              <span
                aria-hidden="true"
                className="absolute bottom-2.5 left-2.5 h-3 w-3 rounded-bl-md border-b-2 border-l-2 border-primary"
              />
              <span
                aria-hidden="true"
                className="absolute right-2.5 bottom-2.5 h-3 w-3 rounded-br-md border-r-2 border-b-2 border-primary"
              />
              <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-primary/15 text-primary">
                <QrCode className="h-7 w-7" aria-hidden="true" />
              </div>
              <div
                aria-hidden="true"
                className="mt-2.5 h-0.5 w-20 rounded-full bg-primary/60"
              />
              <span className="mt-2 text-[11px] font-medium text-foreground">
                QR Code detectado
              </span>
            </div>

            <div className="min-w-0 space-y-2 text-xs">
              <div className="flex min-w-0 items-center gap-2 rounded-xl border border-border bg-secondary/70 px-3 py-2">
                <CheckCircle2
                  className="h-3.5 w-3.5 shrink-0 text-state-income"
                  aria-hidden="true"
                />
                <span className="min-w-0 truncate text-foreground">
                  Leitura ao vivo no celular
                </span>
              </div>
              <div className="flex min-w-0 items-center gap-2 rounded-xl border border-border bg-secondary/70 px-3 py-2">
                <CheckCircle2
                  className="h-3.5 w-3.5 shrink-0 text-state-income"
                  aria-hidden="true"
                />
                <span className="min-w-0 truncate text-foreground">
                  Upload de foto da galeria
                </span>
              </div>
              <div className="flex min-w-0 items-center gap-2 rounded-xl border border-border bg-secondary/70 px-3 py-2">
                <CheckCircle2
                  className="h-3.5 w-3.5 shrink-0 text-state-income"
                  aria-hidden="true"
                />
                <span className="min-w-0 truncate text-foreground">
                  Chave de 44 dígitos ou URL
                </span>
              </div>
            </div>
          </div>
        </div>
      </StageCanvas>
    )
  }

  if (kind === 'fiscal-notes-review') {
    return (
      <StageCanvas alt={alt} className={className}>
        <div className="min-w-0 rounded-2xl border border-border bg-card p-3 shadow-sm sm:p-4">
          <div className="flex items-start justify-between gap-2 border-b border-border pb-3 sm:gap-3">
            <div className="flex min-w-0 items-center gap-2.5">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-primary/30 bg-primary/15 text-primary">
                <Store className="h-4 w-4" aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <p className="truncate text-xs font-semibold text-foreground sm:text-sm">
                  Supermercado Bom Preço
                </p>
                <p className="numeric truncate text-[11px] text-muted-foreground">
                  8 itens encontrados • Hoje, 14:22
                </p>
              </div>
            </div>
            <span className="numeric shrink-0 rounded-full bg-state-expense/15 px-2.5 py-1 text-xs font-semibold text-state-expense">
              - R$ 148,90
            </span>
          </div>

          <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
            <div className="min-w-0 rounded-xl border border-border bg-secondary/70 px-3 py-2">
              <span className="block text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
                Conta
              </span>
              <span className="mt-0.5 inline-flex max-w-full items-center gap-1.5 text-xs font-medium text-foreground">
                <Landmark
                  className="h-3.5 w-3.5 shrink-0 text-primary"
                  aria-hidden="true"
                />
                <span className="truncate">Conta Principal</span>
              </span>
            </div>
            <div className="min-w-0 rounded-xl border border-border bg-secondary/70 px-3 py-2">
              <span className="block text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
                Categoria
              </span>
              <span className="mt-0.5 inline-flex max-w-full items-center gap-1.5 text-xs font-medium text-foreground">
                <Tags
                  className="h-3.5 w-3.5 shrink-0 text-state-info"
                  aria-hidden="true"
                />
                <span className="truncate">Mercado</span>
              </span>
            </div>
          </div>

          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-primary/30 bg-primary/10 px-3 py-2">
            <span className="inline-flex min-w-0 items-center gap-1.5 text-xs font-medium text-foreground">
              <CheckCircle2
                className="h-3.5 w-3.5 shrink-0 text-primary"
                aria-hidden="true"
              />
              <span className="truncate">Despesa e lista vinculadas 1:1</span>
            </span>
            <span className="shrink-0 rounded-lg bg-primary px-2.5 py-1 text-[11px] font-semibold text-primary-foreground">
              Importar nota
            </span>
          </div>
        </div>
      </StageCanvas>
    )
  }

  if (kind === 'fiscal-notes-shopping-list') {
    return (
      <StageCanvas alt={alt} className={className}>
        <div className="min-w-0 rounded-2xl border border-border bg-card p-3 shadow-sm sm:p-4">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-2.5">
            <span className="inline-flex items-center gap-2 text-xs font-semibold text-foreground sm:text-sm">
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-primary/15 text-primary">
                <ShoppingBasket className="h-3.5 w-3.5" aria-hidden="true" />
              </span>
              Lista de compras
            </span>
            <span className="inline-flex items-center gap-1 rounded-full bg-state-income/15 px-2.5 py-0.5 text-[11px] font-medium text-state-income">
              <Check className="h-3 w-3 shrink-0" aria-hidden="true" />
              Vinculada à despesa
            </span>
          </div>

          <div className="mt-2.5 divide-y divide-border text-xs">
            <div className="flex items-center justify-between gap-2 py-2">
              <div className="min-w-0">
                <p className="truncate font-medium text-foreground">
                  Café torrado 500g
                </p>
                <p className="numeric text-[11px] text-muted-foreground">
                  2 un × R$ 29,90
                </p>
              </div>
              <span className="numeric shrink-0 font-semibold text-foreground">
                R$ 59,80
              </span>
            </div>

            <div className="flex items-center justify-between gap-2 py-2">
              <div className="min-w-0">
                <p className="truncate font-medium text-foreground">
                  Arroz integral 2kg
                </p>
                <p className="numeric text-[11px] text-muted-foreground">
                  1 un × R$ 18,50
                </p>
              </div>
              <span className="numeric shrink-0 font-semibold text-foreground">
                R$ 18,50
              </span>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
              <span className="text-[11px] text-muted-foreground">
                + 6 itens detalhados na nota
              </span>
              <span className="inline-flex items-center gap-1 text-[11px] font-medium text-primary">
                Ver em Notas fiscais
                <ArrowUpRight className="h-3 w-3 shrink-0" aria-hidden="true" />
              </span>
            </div>
          </div>
        </div>
      </StageCanvas>
    )
  }

  if (kind === 'notifications-bell-popover') {
    return (
      <StageCanvas alt={alt} className={className}>
        <div className="grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-[136px_minmax(0,1fr)] sm:items-stretch">
          <div className="hidden flex-col justify-between rounded-2xl border border-border bg-card p-2.5 sm:flex">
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

          <div className="min-w-0 rounded-2xl border border-border bg-card p-3 shadow-sm sm:p-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-2.5">
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-foreground">
                <Bell className="h-3.5 w-3.5 shrink-0 text-primary" aria-hidden="true" />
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
      </StageCanvas>
    )
  }

  if (kind === 'notifications-timeline') {
    return (
      <StageCanvas alt={alt} className={className}>
        <div className="min-w-0 rounded-2xl border border-border bg-card p-3 shadow-sm sm:p-4">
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
      </StageCanvas>
    )
  }

  if (kind === 'notifications-sync') {
    return (
      <StageCanvas alt={alt} className={className}>
        <div className="min-w-0 rounded-2xl border border-border bg-card p-3 shadow-sm sm:p-4">
          <div className="grid grid-cols-2 gap-2.5 sm:gap-3">
            <div className="flex min-w-0 flex-col items-center rounded-xl border border-border bg-secondary/60 p-2.5 text-center sm:p-3">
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

            <div className="flex min-w-0 flex-col items-center rounded-xl border border-border bg-secondary/60 p-2.5 text-center sm:p-3">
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

          <div className="mt-3 flex flex-wrap items-center justify-center gap-1.5 rounded-xl border border-state-income/30 bg-state-income/10 px-3 py-2 text-center text-[11px] font-medium text-state-income sm:text-xs">
            <CheckCheck className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>Status de leitura salvo na sua conta</span>
          </div>
        </div>
      </StageCanvas>
    )
  }

  if (kind === 'account-templates-catalog') {
    return (
      <StageCanvas alt={alt} className={className}>
        <div className="min-w-0 rounded-2xl border border-border bg-card p-3 shadow-sm sm:p-4">
          <div className="flex flex-wrap items-center justify-between gap-1.5 border-b border-border pb-2.5">
            <span className="text-xs font-semibold text-foreground">
              Templates de contas
            </span>
            <span className="text-[11px] text-muted-foreground">
              Identidade visual pronta
            </span>
          </div>

          <div className="mt-3 grid grid-cols-2 gap-2 sm:gap-2.5">
            <div className="flex min-w-0 items-center justify-between gap-1.5 rounded-xl border border-primary/40 bg-primary/10 px-2 py-2 sm:px-3 sm:py-2.5">
              <span className="inline-flex min-w-0 items-center gap-1.5 sm:gap-2">
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-primary/20 text-primary sm:h-7 sm:w-7">
                  <Landmark className="h-3.5 w-3.5" aria-hidden="true" />
                </span>
                <span className="truncate text-[11px] font-semibold text-foreground sm:text-xs">
                  Banco Digital
                </span>
              </span>
              <Check
                className="h-3.5 w-3.5 shrink-0 text-primary"
                aria-hidden="true"
              />
            </div>

            <div className="flex min-w-0 items-center gap-1.5 rounded-xl border border-border bg-secondary/60 px-2 py-2 sm:gap-2 sm:px-3 sm:py-2.5">
              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-state-info/15 text-state-info sm:h-7 sm:w-7">
                <CreditCard className="h-3.5 w-3.5" aria-hidden="true" />
              </span>
              <span className="truncate text-[11px] font-medium text-foreground sm:text-xs">
                Conta Corrente
              </span>
            </div>

            <div className="flex min-w-0 items-center gap-1.5 rounded-xl border border-border bg-secondary/60 px-2 py-2 sm:gap-2 sm:px-3 sm:py-2.5">
              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-state-income/15 text-state-income sm:h-7 sm:w-7">
                <Wallet className="h-3.5 w-3.5" aria-hidden="true" />
              </span>
              <span className="truncate text-[11px] font-medium text-foreground sm:text-xs">
                Carteira
              </span>
            </div>

            <div className="flex min-w-0 items-center gap-1.5 rounded-xl border border-border bg-secondary/60 px-2 py-2 sm:gap-2 sm:px-3 sm:py-2.5">
              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-state-warning/15 text-state-warning sm:h-7 sm:w-7">
                <WalletCards className="h-3.5 w-3.5" aria-hidden="true" />
              </span>
              <span className="truncate text-[11px] font-medium text-foreground sm:text-xs">
                Reserva
              </span>
            </div>
          </div>
        </div>
      </StageCanvas>
    )
  }

  if (kind === 'account-templates-overview') {
    return (
      <StageCanvas alt={alt} className={className}>
        <div className="grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-2">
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
      </StageCanvas>
    )
  }

  if (kind === 'account-templates-tables') {
    return (
      <StageCanvas alt={alt} className={className}>
        <div className="min-w-0 rounded-2xl border border-border bg-card p-3 shadow-sm sm:p-4">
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
      </StageCanvas>
    )
  }

  return (
    <StageCanvas alt={alt} className={className}>
      <div className="flex flex-col items-center justify-center gap-2 text-center">
        <span className="flex h-11 w-11 items-center justify-center rounded-2xl border border-primary/30 bg-primary/15 text-primary">
          <Sparkles className="h-5 w-5" aria-hidden="true" />
        </span>
        <p className="max-w-xs text-xs text-muted-foreground">{alt}</p>
      </div>
    </StageCanvas>
  )
}
