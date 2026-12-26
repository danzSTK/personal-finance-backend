import {
  ArrowUpRight,
  Camera,
  Check,
  CheckCircle2,
  ImagePlus,
  Keyboard,
  Landmark,
  QrCode,
  ShoppingBasket,
  Store,
  Tags,
} from 'lucide-react'
import type { FiscalNotesIllustrationKind } from '../../types/notifications.types'

interface FiscalNotesChangelogSceneProps {
  kind: FiscalNotesIllustrationKind
}

export const FiscalNotesChangelogScene = ({
  kind,
}: FiscalNotesChangelogSceneProps) => {
  if (kind === 'fiscal-notes-capture') {
    return (
      <div className="min-w-0 rounded-2xl border border-border bg-card p-3 shadow-sm @lg:p-4">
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

        <div className="mt-3 grid grid-cols-3 gap-1 rounded-xl bg-secondary p-1 text-[10px] font-medium @lg:gap-1.5 @lg:text-[11px]">
          <span className="inline-flex min-w-0 items-center justify-center gap-1 rounded-lg bg-card px-1.5 py-1.5 text-foreground shadow-xs @lg:px-2">
            <Camera
              className="h-3 w-3 shrink-0 text-primary"
              aria-hidden="true"
            />
            <span className="truncate">Câmera</span>
          </span>
          <span className="inline-flex min-w-0 items-center justify-center gap-1 rounded-lg px-1.5 py-1.5 text-muted-foreground @lg:px-2">
            <ImagePlus className="h-3 w-3 shrink-0" aria-hidden="true" />
            <span className="truncate">Foto</span>
          </span>
          <span className="inline-flex min-w-0 items-center justify-center gap-1 rounded-lg px-1.5 py-1.5 text-muted-foreground @lg:px-2">
            <Keyboard className="h-3 w-3 shrink-0" aria-hidden="true" />
            <span className="truncate">Chave</span>
          </span>
        </div>

        <div className="mt-3 grid grid-cols-1 gap-2.5 @lg:grid-cols-[1fr_1.15fr] @lg:items-center @lg:gap-3">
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
    )
  }

  if (kind === 'fiscal-notes-review') {
    return (
      <div className="min-w-0 rounded-2xl border border-border bg-card p-3 shadow-sm @lg:p-4">
        <div className="flex items-start justify-between gap-2 border-b border-border pb-3 @lg:gap-3">
          <div className="flex min-w-0 items-center gap-2.5">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-primary/30 bg-primary/15 text-primary">
              <Store className="h-4 w-4" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <p className="truncate text-xs font-semibold text-foreground @lg:text-sm">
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

        <div className="mt-3 grid grid-cols-1 gap-2 @lg:grid-cols-2">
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
    )
  }

  return (
    <div className="min-w-0 rounded-2xl border border-border bg-card p-3 shadow-sm @lg:p-4">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-2.5">
        <span className="inline-flex items-center gap-2 text-xs font-semibold text-foreground @lg:text-sm">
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
  )
}
