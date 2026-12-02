import type {
  ChangelogCategoryFilter,
  ChangelogTag,
} from '../types/notifications.types'

export const NOTIFICATIONS_ROUTE = '/notifications'

export const NOTIFICATIONS_URL_PARAMS = {
  tag: 'tag',
  search: 'q',
  release: 'release',
} as const

export const NOTIFICATIONS_STORAGE_PREFIX = 'notifications:modal-dismissed'

export const NOTIFICATIONS_POPOVER_SUMMARY_LIMIT = 4

export const NOTIFICATIONS_MAX_BADGE_COUNT = 9

export const CHANGELOG_TAG_LABELS: Record<ChangelogTag, string> = {
  new: 'Novidade',
  improvement: 'Melhoria',
  fix: 'Correção',
  security: 'Segurança',
}

export const CHANGELOG_FILTER_OPTIONS: ReadonlyArray<{
  value: ChangelogCategoryFilter
  label: string
}> = [
  { value: 'all', label: 'Todas' },
  { value: 'new', label: 'Novidades' },
  { value: 'improvement', label: 'Melhorias' },
  { value: 'fix', label: 'Correções' },
  { value: 'security', label: 'Segurança' },
]

export const ALLOWED_CHANGELOG_TAGS = new Set<string>([
  'new',
  'improvement',
  'fix',
  'security',
])
