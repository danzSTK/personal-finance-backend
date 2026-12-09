import { Sparkles } from 'lucide-react'
import type { ChangelogMediaPreviewKind } from '../../types/notifications.types'
import { AccountsChangelogScene } from '../atoms/AccountsChangelogScene'
import { BudgetsChangelogScene } from '../atoms/BudgetsChangelogScene'
import { CategoriesChangelogScene } from '../atoms/CategoriesChangelogScene'
import { ChangelogStageCanvas } from '../atoms/ChangelogStageCanvas'
import { EverydayChangelogScene } from '../atoms/EverydayChangelogScene'
import { FiscalNotesChangelogScene } from '../atoms/FiscalNotesChangelogScene'
import { MoneyPrivacyChangelogScene } from '../atoms/MoneyPrivacyChangelogScene'
import { NotificationsChangelogScene } from '../atoms/NotificationsChangelogScene'

interface ChangelogIllustrationFallbackProps {
  kind?: ChangelogMediaPreviewKind
  alt: string
  className?: string
}

const renderScene = (
  kind: ChangelogMediaPreviewKind | undefined,
  alt: string
) => {
  switch (kind) {
    case 'fiscal-notes-capture':
    case 'fiscal-notes-review':
    case 'fiscal-notes-shopping-list':
      return <FiscalNotesChangelogScene kind={kind} />
    case 'notifications-bell-popover':
    case 'notifications-timeline':
    case 'notifications-sync':
      return <NotificationsChangelogScene kind={kind} />
    case 'account-templates-catalog':
    case 'account-templates-overview':
    case 'account-templates-tables':
      return <AccountsChangelogScene kind={kind} />
    case 'budgets-safe-to-spend':
    case 'budgets-pacing':
    case 'budgets-subcategory-limits':
    case 'budgets-planning':
      return <BudgetsChangelogScene kind={kind} />
    case 'categories-subcategories-tree':
    case 'categories-hierarchy-search':
    case 'categories-transactions-filter':
      return <CategoriesChangelogScene kind={kind} />
    case 'money-privacy-toggle':
    case 'money-privacy-levels':
      return <MoneyPrivacyChangelogScene kind={kind} />
    case 'everyday-daily-total':
    case 'everyday-mobile-navigation':
      return <EverydayChangelogScene kind={kind} />
    default:
      return (
        <div className="flex flex-col items-center justify-center gap-2 text-center">
          <span className="flex h-11 w-11 items-center justify-center rounded-2xl border border-primary/30 bg-primary/15 text-primary">
            <Sparkles className="h-5 w-5" aria-hidden="true" />
          </span>
          <p className="max-w-xs text-xs text-muted-foreground">{alt}</p>
        </div>
      )
  }
}

/**
 * Ilustração nativa Danfy Dark de cada etapa dos fluxos do changelog. Os
 * valores exibidos nas cenas são fictícios e meramente demonstrativos.
 */
export const ChangelogIllustrationFallback = ({
  kind,
  alt,
  className,
}: ChangelogIllustrationFallbackProps) => (
  <ChangelogStageCanvas alt={alt} className={className}>
    {renderScene(kind, alt)}
  </ChangelogStageCanvas>
)
