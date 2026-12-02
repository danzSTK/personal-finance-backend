import { describe, expect, it } from 'vitest'
import { CHANGELOG_RELEASES } from '../data/changelog.entries'
import type { ChangelogRelease } from '../types/notifications.types'
import {
  filterChangelogReleases,
  formatUnreadBadgeCount,
  getChangelogNotificationState,
  getPendingModalRelease,
  getUnreadReleases,
  isReleaseUnread,
  isValidUtcIsoTimestamp,
  resolveChangelogCutoffMs,
} from './changelog.utils'

const sampleReleases: readonly ChangelogRelease[] = [
  {
    id: 'v0-3-0',
    version: '0.3.0',
    publishedAt: '2026-12-02T15:00:00.000Z',
    announcementMode: 'modal',
    headline: 'Release 0.3.0',
    summary: 'Leitor de NFC-e e Central de Notificações',
    highlights: [
      {
        id: 'h-1',
        tag: 'new',
        title: 'Leitor de NFC-e',
        description: 'Importe compras via QR Code',
      },
      {
        id: 'h-2',
        tag: 'improvement',
        title: 'Paginação padronizada',
        description: 'Tabelas mais estáveis',
      },
    ],
  },
  {
    id: 'v0-2-1',
    version: '0.2.1',
    publishedAt: '2026-11-28T10:00:00.000Z',
    announcementMode: 'feed',
    headline: 'Ajustes de desempenho',
    summary: 'Melhorias internas',
    highlights: [
      {
        id: 'h-3',
        tag: 'fix',
        title: 'Correção no filtro mobile',
        description: 'Corrige estado ao limpar busca',
      },
    ],
  },
  {
    id: 'v0-2-0',
    version: '0.2.0',
    publishedAt: '2026-11-20T10:00:00.000Z',
    announcementMode: 'modal',
    headline: 'Release 0.2.0',
    summary: 'Templates de contas',
    highlights: [
      {
        id: 'h-4',
        tag: 'new',
        title: 'Templates de contas',
        description: 'Identidade visual de bancos',
      },
    ],
  },
]

describe('changelog.utils', () => {
  describe('resolveChangelogCutoffMs', () => {
    it('usa createdAt quando lastChangelogSeenAt é null ou ausente', () => {
      const createdAt = '2026-11-25T00:00:00.000Z'
      expect(
        resolveChangelogCutoffMs({ createdAt, lastChangelogSeenAt: null })
      ).toBe(Date.parse(createdAt))
      expect(resolveChangelogCutoffMs({ createdAt })).toBe(
        Date.parse(createdAt)
      )
    })

    it('usa max(lastChangelogSeenAt, createdAt)', () => {
      expect(
        resolveChangelogCutoffMs({
          createdAt: '2026-11-25T00:00:00.000Z',
          lastChangelogSeenAt: '2026-11-20T00:00:00.000Z',
        })
      ).toBe(Date.parse('2026-11-25T00:00:00.000Z'))

      expect(
        resolveChangelogCutoffMs({
          createdAt: '2026-11-25T00:00:00.000Z',
          lastChangelogSeenAt: '2026-12-01T00:00:00.000Z',
        })
      ).toBe(Date.parse('2026-12-01T00:00:00.000Z'))
    })

    it('retorna null (fail-closed) quando usuário ou createdAt é inválido', () => {
      expect(resolveChangelogCutoffMs(null)).toBeNull()
      expect(
        resolveChangelogCutoffMs({
          createdAt: 'data-invalida',
          lastChangelogSeenAt: null,
        })
      ).toBeNull()
    })
  })

  describe('getChangelogNotificationState e elegibilidade de modal', () => {
    it('protege usuário recém-cadastrado (0 não lidas e sem modal)', () => {
      const state = getChangelogNotificationState(sampleReleases, {
        id: 'u-new',
        status: 'ACTIVE',
        createdAt: '2026-12-02T15:00:00.000Z',
        lastChangelogSeenAt: null,
      })

      expect(state.unreadCount).toBe(0)
      expect(state.unreadReleases).toHaveLength(0)
      expect(state.pendingModalRelease).toBeNull()
    })

    it('retorna a release modal mais recente quando há múltiplas não lidas acumuladas', () => {
      const state = getChangelogNotificationState(sampleReleases, {
        id: 'u-old',
        status: 'ACTIVE',
        createdAt: '2026-10-01T00:00:00.000Z',
        lastChangelogSeenAt: null,
      })

      expect(state.unreadCount).toBe(3)
      expect(state.pendingModalRelease?.id).toBe('v0-3-0')
    })

    it('não abre modal quando apenas releases do tipo feed estão não lidas', () => {
      const feedOnlyReleases = sampleReleases.filter(
        (release) => release.id === 'v0-2-1'
      )
      const state = getChangelogNotificationState(feedOnlyReleases, {
        id: 'u-old',
        status: 'ACTIVE',
        createdAt: '2026-10-01T00:00:00.000Z',
        lastChangelogSeenAt: '2026-11-27T00:00:00.000Z',
      })

      expect(state.unreadCount).toBe(1)
      expect(state.pendingModalRelease).toBeNull()
    })

    it('não libera modal automático para usuário com email pendente de verificação', () => {
      const state = getChangelogNotificationState(sampleReleases, {
        id: 'u-pending',
        status: 'PENDING_EMAIL_VERIFICATION',
        createdAt: '2026-10-01T00:00:00.000Z',
        lastChangelogSeenAt: null,
      })

      expect(state.pendingModalRelease).toBeNull()
    })

    it('zera não lidas após lastChangelogSeenAt igual ou posterior à última release', () => {
      const cutoff = resolveChangelogCutoffMs({
        createdAt: '2026-10-01T00:00:00.000Z',
        lastChangelogSeenAt: '2026-12-02T15:00:00.000Z',
      })

      expect(isReleaseUnread(sampleReleases[0], cutoff)).toBe(false)
      expect(getUnreadReleases(sampleReleases, cutoff)).toHaveLength(0)
      expect(getPendingModalRelease([])).toBeNull()
    })
  })

  describe('filterChangelogReleases e formatUnreadBadgeCount', () => {
    it('filtra por tag mantendo apenas highlights correspondentes', () => {
      const filtered = filterChangelogReleases(sampleReleases, 'fix', '')
      expect(filtered).toHaveLength(1)
      expect(filtered[0].id).toBe('v0-2-1')
      expect(filtered[0].highlights).toHaveLength(1)
    })

    it('filtra por texto no título/resumo da release ou destaque', () => {
      const filtered = filterChangelogReleases(sampleReleases, 'all', 'QR Code')
      expect(filtered).toHaveLength(1)
      expect(filtered[0].id).toBe('v0-3-0')
      expect(filtered[0].highlights).toHaveLength(1)
      expect(filtered[0].highlights[0].id).toBe('h-1')
    })

    it('limita o badge numérico em 9+', () => {
      expect(formatUnreadBadgeCount(0)).toBe('0')
      expect(formatUnreadBadgeCount(4)).toBe('4')
      expect(formatUnreadBadgeCount(9)).toBe('9')
      expect(formatUnreadBadgeCount(12)).toBe('9+')
    })
  })

  describe('integridade do catálogo estático CHANGELOG_RELEASES', () => {
    it('garante timestamps UTC válidos, sem datas futuras, ordenação decrescente e IDs únicos', () => {
      expect(CHANGELOG_RELEASES.length).toBeGreaterThanOrEqual(3)

      const nowMs = Date.now()
      const releaseIds = new Set<string>()
      const versions = new Set<string>()
      const highlightIds = new Set<string>()

      let previousPublishedMs = Number.POSITIVE_INFINITY

      for (const release of CHANGELOG_RELEASES) {
        expect(isValidUtcIsoTimestamp(release.publishedAt)).toBe(true)

        const publishedMs = Date.parse(release.publishedAt)
        expect(publishedMs).toBeLessThanOrEqual(nowMs)
        expect(publishedMs).toBeLessThanOrEqual(previousPublishedMs)
        previousPublishedMs = publishedMs

        expect(releaseIds.has(release.id)).toBe(false)
        releaseIds.add(release.id)

        expect(versions.has(release.version)).toBe(false)
        versions.add(release.version)

        expect(release.highlights.length).toBeGreaterThan(0)
        for (const highlight of release.highlights) {
          expect(highlightIds.has(highlight.id)).toBe(false)
          highlightIds.add(highlight.id)
        }
      }
    })
  })
})
