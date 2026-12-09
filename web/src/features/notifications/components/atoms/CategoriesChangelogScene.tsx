import {
  Car,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  ChevronsUpDown,
  CornerDownLeft,
  Gamepad2,
  ListFilter,
  Plus,
  Search,
  ShoppingCart,
  Tags,
  Utensils,
} from 'lucide-react'
import type { CategoriesIllustrationKind } from '../../types/notifications.types'

interface CategoriesChangelogSceneProps {
  kind: CategoriesIllustrationKind
}

// Swatches mirror CategoryVisualBadge: solid category color + foreground icon.
export const CategoriesChangelogScene = ({
  kind,
}: CategoriesChangelogSceneProps) => {
  if (kind === 'categories-subcategories-tree') {
    return (
      <div className="min-w-0 rounded-2xl border border-border bg-card p-3 shadow-sm @lg:p-4">
        <div className="flex items-center justify-between gap-2 border-b border-border pb-2">
          <span className="inline-flex min-w-0 items-center gap-2 text-xs font-semibold text-foreground">
            <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-primary/15 text-primary">
              <Tags className="h-3.5 w-3.5" aria-hidden="true" />
            </span>
            <span className="truncate">Categorias</span>
          </span>
          <span className="shrink-0 rounded-full bg-secondary px-2 py-0.5 text-[10px] font-medium text-muted-foreground">
            Despesas
          </span>
        </div>

        <div className="mt-2 flex min-w-0 items-center gap-2">
          <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-secondary text-foreground">
            <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
          </span>
          <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-account-orange text-foreground">
            <Utensils className="h-4 w-4" aria-hidden="true" />
          </span>
          <div className="min-w-0 flex-1">
            <div className="flex min-w-0 items-center gap-1.5">
              <span className="truncate text-xs font-semibold text-foreground">
                Alimentação
              </span>
              <span className="numeric shrink-0 rounded-full bg-secondary px-2 py-0.5 text-[10px] font-medium text-muted-foreground">
                3 subcategorias
              </span>
            </div>
            <span className="hidden truncate text-[11px] text-muted-foreground @lg:block">
              Mercado, refeições fora e pedidos
            </span>
          </div>
          <span className="hidden shrink-0 rounded-full bg-state-expense/10 px-2 py-0.5 text-[10px] font-medium text-state-expense @lg:inline-flex">
            Despesa
          </span>
          <span className="hidden shrink-0 items-center gap-1 rounded-lg px-1.5 py-1 text-[11px] font-medium text-muted-foreground @lg:inline-flex">
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            Subcategoria
          </span>
        </div>

        <div className="mt-1.5 ml-3 space-y-0.5 border-l-2 border-border pl-3">
          <div className="flex min-w-0 items-center gap-2 rounded-lg bg-secondary/40 px-1.5 py-1">
            <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-account-lime text-foreground">
              <ShoppingCart className="h-3.5 w-3.5" aria-hidden="true" />
            </span>
            <span className="min-w-0 flex-1 truncate text-xs font-medium text-foreground">
              Mercado
            </span>
            <span className="shrink-0 rounded-full bg-primary/10 px-2 py-0.5 text-[10px] font-medium text-primary">
              Visual próprio
            </span>
          </div>

          <div className="flex min-w-0 items-center gap-2 rounded-lg bg-secondary/40 px-1.5 py-1">
            <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-account-orange text-foreground">
              <Utensils className="h-3.5 w-3.5" aria-hidden="true" />
            </span>
            <span className="min-w-0 flex-1 truncate text-xs font-medium text-foreground">
              Restaurantes
            </span>
            <span className="shrink-0 rounded-full bg-secondary px-2 py-0.5 text-[10px] font-medium text-muted-foreground">
              Herda cor e ícone
            </span>
          </div>

          <div className="flex min-w-0 items-center gap-2 rounded-lg bg-secondary/40 px-1.5 py-1">
            <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-account-orange text-foreground">
              <Utensils className="h-3.5 w-3.5" aria-hidden="true" />
            </span>
            <span className="min-w-0 flex-1 truncate text-xs font-medium text-foreground">
              Delivery
            </span>
            <span className="shrink-0 rounded-full bg-secondary px-2 py-0.5 text-[10px] font-medium text-muted-foreground">
              Herda cor e ícone
            </span>
          </div>

          <span className="hidden items-center gap-1 px-1.5 py-1 text-[11px] font-medium text-muted-foreground @lg:flex">
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            Nova subcategoria em Alimentação
          </span>
        </div>

        <div className="mt-1.5 flex min-w-0 items-center gap-2 border-t border-border pt-1.5">
          <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg text-muted-foreground">
            <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
          </span>
          <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-account-sky text-foreground">
            <Car className="h-4 w-4" aria-hidden="true" />
          </span>
          <div className="flex min-w-0 flex-1 items-center gap-1.5">
            <span className="truncate text-xs font-semibold text-foreground">
              Transporte
            </span>
            <span className="numeric shrink-0 rounded-full bg-secondary px-2 py-0.5 text-[10px] font-medium text-muted-foreground">
              2 subcategorias
            </span>
          </div>
          <span className="hidden shrink-0 rounded-full bg-state-expense/10 px-2 py-0.5 text-[10px] font-medium text-state-expense @lg:inline-flex">
            Despesa
          </span>
        </div>
      </div>
    )
  }

  if (kind === 'categories-hierarchy-search') {
    return (
      <div className="min-w-0 rounded-2xl border border-border bg-card p-3 shadow-sm @lg:p-4">
        <span className="mb-1.5 hidden text-[10px] font-medium uppercase tracking-wide text-muted-foreground @lg:block">
          Categoria
        </span>
        <div className="flex h-10 min-w-0 items-center gap-2 rounded-xl border border-primary/45 bg-secondary px-2.5">
          <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-account-orange text-foreground">
            <Utensils className="h-3.5 w-3.5" aria-hidden="true" />
          </span>
          <span className="min-w-0 flex-1 truncate text-xs text-foreground">
            Alimentação › Restaurantes
          </span>
          <ChevronsUpDown
            className="h-3.5 w-3.5 shrink-0 text-muted-foreground"
            aria-hidden="true"
          />
        </div>

        <div className="mt-2 min-w-0 rounded-2xl border border-border bg-app-elevated p-1 shadow-lg">
          <div className="flex h-8 min-w-0 items-center gap-2 rounded-xl border border-border bg-secondary/60 px-2.5">
            <Search
              className="h-3.5 w-3.5 shrink-0 text-muted-foreground"
              aria-hidden="true"
            />
            <span className="inline-flex min-w-0 items-center text-xs text-foreground">
              rest
              <span className="ml-px h-3.5 w-px bg-primary motion-safe:animate-pulse" />
            </span>
          </div>

          <div className="mt-1 space-y-0.5 p-1">
            <div className="ml-3 flex min-w-0 items-center gap-2.5 rounded-r-xl border-l border-primary bg-secondary py-1.5 pr-2.5 pl-4 @lg:pl-6">
              <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-account-orange text-foreground">
                <Utensils className="h-3.5 w-3.5" aria-hidden="true" />
              </span>
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="truncate text-xs font-medium text-foreground">
                  Restaurantes
                </span>
                <span className="truncate text-[11px] text-muted-foreground">
                  Alimentação
                </span>
              </span>
              <Check
                className="h-4 w-4 shrink-0 text-primary"
                aria-hidden="true"
              />
            </div>

            <div className="ml-3 flex min-w-0 items-center gap-2.5 rounded-r-xl border-l border-border py-1.5 pr-2.5 pl-4 @lg:pl-6">
              <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-account-violet text-foreground">
                <Gamepad2 className="h-3.5 w-3.5" aria-hidden="true" />
              </span>
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="truncate text-xs text-foreground">
                  Bares e restaurantes
                </span>
                <span className="truncate text-[11px] text-muted-foreground">
                  Lazer
                </span>
              </span>
            </div>
          </div>

          <div className="hidden items-center justify-between gap-2 border-t border-border px-2.5 pt-1.5 pb-1 text-[11px] text-muted-foreground @lg:flex">
            <span className="numeric truncate">2 resultados · sem acento</span>
            <span className="inline-flex shrink-0 items-center gap-1">
              <CornerDownLeft className="h-3 w-3" aria-hidden="true" />
              selecionar
            </span>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="min-w-0 rounded-2xl border border-border bg-card p-3 shadow-sm @lg:p-4">
      <div className="mb-2.5 hidden items-center justify-between gap-2 border-b border-border pb-2.5 @lg:flex">
        <div className="min-w-0">
          <span className="block truncate text-xs font-semibold text-foreground">
            Transações
          </span>
          <span className="numeric block truncate text-[11px] text-muted-foreground">
            Despesas · Dezembro 2026
          </span>
        </div>
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-primary bg-primary/15 text-primary">
          <ListFilter className="h-4 w-4" aria-hidden="true" />
        </span>
      </div>

      <div className="flex min-w-0 items-center gap-2.5 rounded-xl border border-state-info bg-state-info/10 px-2.5 py-2">
        <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-account-orange text-foreground">
          <Utensils className="h-3.5 w-3.5" aria-hidden="true" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-xs font-semibold text-foreground">
            Alimentação
          </span>
          <span className="block truncate text-[11px] text-muted-foreground">
            Incluir subcategorias
          </span>
        </span>
        <span className="relative inline-flex h-5 w-9 shrink-0 rounded-full border border-state-info bg-state-info">
          <span className="absolute top-0.5 right-0.5 h-3.5 w-3.5 rounded-full bg-foreground" />
        </span>
      </div>

      <div className="mt-2 flex min-w-0 items-center gap-2 text-[11px]">
        <span className="h-px flex-1 bg-border" />
        <span className="numeric shrink-0 font-medium text-muted-foreground">
          09/12/2026
        </span>
        <span className="shrink-0 text-muted-foreground/60">·</span>
        <span className="numeric shrink-0 font-semibold text-state-expense">
          - R$ 277,40
        </span>
        <span className="h-px flex-1 bg-border" />
      </div>

      <div className="mt-1">
        <div className="flex min-w-0 items-center gap-2.5 border-b border-border py-1.5">
          <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-account-lime text-foreground">
            <ShoppingCart className="h-4 w-4" aria-hidden="true" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-xs font-semibold text-foreground">
              Supermercado Bom Preço
            </span>
            <span className="block truncate text-[11px] text-muted-foreground">
              Alimentação › Mercado
              <span className="hidden @lg:inline"> | Conta Principal</span>
            </span>
          </span>
          <span className="numeric shrink-0 text-xs font-semibold text-state-expense">
            - R$ 148,90
          </span>
          <span className="hidden h-6 w-6 shrink-0 items-center justify-center rounded-full bg-state-income/10 text-state-income @lg:inline-flex">
            <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
          </span>
        </div>

        <div className="flex min-w-0 items-center gap-2.5 border-b border-border py-1.5">
          <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-account-orange text-foreground">
            <Utensils className="h-4 w-4" aria-hidden="true" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-xs font-semibold text-foreground">
              Cantina da Praça
            </span>
            <span className="block truncate text-[11px] text-muted-foreground">
              Alimentação › Restaurantes
              <span className="hidden @lg:inline"> | Conta Principal</span>
            </span>
          </span>
          <span className="numeric shrink-0 text-xs font-semibold text-state-expense">
            - R$ 86,00
          </span>
          <span className="hidden h-6 w-6 shrink-0 items-center justify-center rounded-full bg-state-income/10 text-state-income @lg:inline-flex">
            <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
          </span>
        </div>

        <div className="flex min-w-0 items-center gap-2.5 py-1.5">
          <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-account-orange text-foreground">
            <Utensils className="h-4 w-4" aria-hidden="true" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-xs font-semibold text-foreground">
              Pizza no app
            </span>
            <span className="block truncate text-[11px] text-muted-foreground">
              Alimentação › Delivery
              <span className="hidden @lg:inline"> | Cartão Platinum</span>
            </span>
          </span>
          <span className="numeric shrink-0 text-xs font-semibold text-state-expense">
            - R$ 42,50
          </span>
          <span className="hidden h-6 w-6 shrink-0 items-center justify-center rounded-full bg-state-income/10 text-state-income @lg:inline-flex">
            <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
          </span>
        </div>
      </div>
    </div>
  )
}
