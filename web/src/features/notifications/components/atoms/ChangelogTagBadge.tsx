import {
  ArrowUpRight,
  CheckCircle2,
  ShieldCheck,
  Sparkles,
} from 'lucide-react'
import { cn } from '@/shared/lib/utils'
import { CHANGELOG_TAG_LABELS } from '../../constants/notifications.constants'
import type { ChangelogTag } from '../../types/notifications.types'

interface ChangelogTagBadgeProps {
  tag: ChangelogTag
  className?: string
}

const TAG_STYLES: Record<ChangelogTag, string> = {
  new: 'border-primary/30 bg-primary/15 text-primary',
  improvement: 'border-state-info/30 bg-state-info/15 text-state-info',
  fix: 'border-state-income/30 bg-state-income/15 text-state-income',
  security: 'border-state-warning/30 bg-state-warning/15 text-state-warning',
}

const TAG_ICONS: Record<ChangelogTag, typeof Sparkles> = {
  new: Sparkles,
  improvement: ArrowUpRight,
  fix: CheckCircle2,
  security: ShieldCheck,
}

export const ChangelogTagBadge = ({
  tag,
  className,
}: ChangelogTagBadgeProps) => {
  const Icon = TAG_ICONS[tag]

  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium tracking-tight',
        TAG_STYLES[tag],
        className
      )}
    >
      <Icon className="h-3 w-3 shrink-0" aria-hidden="true" />
      <span>{CHANGELOG_TAG_LABELS[tag]}</span>
    </span>
  )
}
