export type ChangelogTag = 'new' | 'improvement' | 'fix' | 'security'

export type ChangelogCategoryFilter = 'all' | ChangelogTag

export type ChangelogAnnouncementMode = 'modal' | 'feed'

export type ChangelogMediaPreviewKind =
  | 'fiscal-notes-capture'
  | 'fiscal-notes-review'
  | 'fiscal-notes-shopping-list'
  | 'notifications-bell-popover'
  | 'notifications-timeline'
  | 'notifications-sync'
  | 'account-templates-catalog'
  | 'account-templates-overview'
  | 'account-templates-tables'

export interface ChangelogMediaSlide {
  id: string
  title: string
  caption?: string
  src?: string
  alt: string
  illustration?: ChangelogMediaPreviewKind
}

export interface ChangelogMedia {
  type: 'carousel' | 'video' | 'gif' | 'image'
  src?: string
  fallbackSrc?: string
  poster?: string
  alt: string
  caption?: string
  aspectRatio?: '16/9' | '4/3'
  fallbackIllustration?: ChangelogMediaPreviewKind
  slides?: readonly ChangelogMediaSlide[]
}

export interface ChangelogCta {
  label: string
  route: string
}

export interface ChangelogHighlight {
  id: string
  tag: ChangelogTag
  title: string
  description: string
  bullets?: readonly string[]
  media?: ChangelogMedia
  cta?: ChangelogCta
}

export interface ChangelogRelease {
  id: string
  version: string
  publishedAt: string
  announcementMode: ChangelogAnnouncementMode
  headline: string
  summary: string
  highlights: readonly ChangelogHighlight[]
}

export interface ChangelogUserSnapshot {
  id: string
  status: string
  createdAt: string
  lastChangelogSeenAt?: string | null
}

export interface ChangelogNotificationState {
  cutoffMs: number | null
  unreadReleases: readonly ChangelogRelease[]
  unreadCount: number
  pendingModalRelease: ChangelogRelease | null
}

export interface NotificationsUrlState {
  tag: ChangelogCategoryFilter
  search: string
  releaseId: string | null
}
