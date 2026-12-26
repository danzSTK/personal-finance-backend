import { describe, expect, it } from 'vitest'
import {
  buildNotificationsReleaseRoute,
  buildNotificationsSearchParams,
  parseNotificationsUrlState,
} from './notificationsUrl.utils'

describe('notificationsUrl.utils', () => {
  it('faz parse seguro com fallback para valores ausentes ou inválidos', () => {
    const emptyState = parseNotificationsUrlState(new URLSearchParams())
    expect(emptyState).toEqual({
      tag: 'all',
      search: '',
      releaseId: null,
    })

    const invalidState = parseNotificationsUrlState(
      new URLSearchParams('tag=invalida&q=  NFC-e  &release=  v0-3-0  ')
    )
    expect(invalidState).toEqual({
      tag: 'all',
      search: 'NFC-e',
      releaseId: 'v0-3-0',
    })
  })

  it('preserva tag válida e serializa apenas parâmetros ativos', () => {
    const parsed = parseNotificationsUrlState(
      new URLSearchParams('tag=new&q=nota&release=v0-3-0')
    )
    expect(parsed).toEqual({
      tag: 'new',
      search: 'nota',
      releaseId: 'v0-3-0',
    })

    expect(
      buildNotificationsSearchParams({
        tag: 'all',
        search: '   ',
        releaseId: null,
      }).toString()
    ).toBe('')

    expect(
      buildNotificationsSearchParams({
        tag: 'improvement',
        search: 'contas',
        releaseId: 'v0-3-0',
      }).toString()
    ).toBe('tag=improvement&q=contas&release=v0-3-0')
  })

  it('constrói deep link de release corretamente', () => {
    expect(buildNotificationsReleaseRoute()).toBe('/notifications')
    expect(buildNotificationsReleaseRoute('v0-3-0')).toBe(
      '/notifications?release=v0-3-0'
    )
  })
})
